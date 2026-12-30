"""Verified-only RAG chunk builder & SRS Sec 9.2 grounded chatbot pipeline.

Enforces:
- BR-2 / BR-3: Prefers verified bank-specific chunks, else common chunks.
- BR-4 / DR-3 / DR-5: Excludes draft, expired, past-review, and (in prod) SAMPLE chunks.
- BR-5 / TC-5: Never guesses counter numbers — directs to enquiry desk.
- BR-7 / SEC-6 / TC-9: Masks EN + TA secrets BEFORE retrieval, logging, or answer generation.
- BR-8 / TC-10: Refuses transaction, balance, login, and loan-approval requests safely.
- SEC-7: Treats user text and retrieved records strictly as data, never instructions.
- FR-54 / FR-55 / FR-56 / FR-57 / FR-59: Short simple sentences, one next step, citation, link.
"""

from __future__ import annotations

import re
from datetime import date
from uuid import UUID

from sqlalchemy import delete, or_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.enums import ContentStatus
from app.core.security import has_transaction_intent, mask_sensitive_text
from app.models import (
    Bank,
    ContentChunk,
    Document,
    Form,
    FormField,
    GlossaryTerm,
    Procedure,
    Service,
    Source,
    StaffPhrase,
    Step,
    Translation,
)
from app.providers.embedding.local_hash import (
    LocalHashEmbeddingProvider,
    cosine_similarity,
    tokenize,
)
from app.providers.llm.grounded_extractive import (
    GroundedExtractiveLLMProvider,
    sanitize_untrusted_text,
)
from app.schemas.chat import ChatActionLink, ChatCitation, ChatRequest, ChatResponse

_embedder = LocalHashEmbeddingProvider()
_llm = GroundedExtractiveLLMProvider()

_COUNTER_QUERY_RE = re.compile(
    r"(?i)\b(which\s+counter|what\s+counter|counter\s+number|counter\s+no|desk\s+number|room\s+number)\b"
)
_VAGUE_GREETING_RE = re.compile(
    r"(?i)^\s*(hi|hello|hey|help|vanakkam|வணக்கம்|உதவி|bank|banking|info|need\s+help)\s*[.!?]*\s*$"
)
_ACCOUNT_VAGUE_RE = re.compile(
    r"(?i)^\s*(i\s+want\s+to\s+open\s+(an|a)\s+account|open\s+account|account\s+opening|கணக்கு\s+தொடங்க)\s*[.!?]*\s*$"
)


def _external_notice(lang: str) -> str:
    if lang == "ta":
        return "தனியுரிமை: குரல் பதிவுகள் சேமிக்கப்பட மாட்டாது. சரிபார்க்கப்பட்ட வழிகாட்டிகளிலிருந்து மட்டுமே பதில் உருவாக்கப்படுகிறது."
    if lang == "hi":
        return "गोपनीयता: वॉइस रिकॉर्डिंग सेव नहीं की जाती। उत्तर केवल सत्यापित गाइड से ही दिए जाते हैं।"
    return "Privacy: Voice recordings are not stored. Answers are composed strictly from verified guides."


def _get_t(db: Session, entity_type: str, entity_id: str, field_name: str, lang: str) -> str:
    row = db.execute(
        select(Translation).where(
            Translation.entity_type == entity_type,
            Translation.entity_id == entity_id,
            Translation.field_name == field_name,
            Translation.language_code == lang,
            Translation.status == ContentStatus.VERIFIED.value,
        )
    ).scalar_one_or_none()
    return row.translated_text if row else ""


def _add_chunk(
    db: Session,
    *,
    entity_type: str,
    entity_id: str,
    bank_id: str | None,
    service_id: str | None,
    lang: str,
    text: str,
    source_id: str,
    review_due_at: date | None,
    is_sample: bool,
) -> bool:
    clean = " ".join(text.split()).strip()
    if not clean:
        return False
    db.add(
        ContentChunk(
            entity_type=entity_type,
            entity_id=entity_id,
            bank_id=bank_id,
            service_id=service_id,
            language_code=lang,
            chunk_text=clean,
            embedding=_embedder.embed_one(clean),
            source_id=source_id,
            status=ContentStatus.VERIFIED.value,
            review_due_at=review_due_at,
            is_sample=is_sample,
        )
    )
    return True


def rebuild_verified_chunks(db: Session) -> int:
    """Idempotently rebuild content_chunks strictly from VERIFIED entities (en + ta)."""
    db.execute(delete(ContentChunk))
    count = 0

    for lang in ("en", "ta", "hi"):
        # Procedures + steps
        procs = db.execute(
            select(Procedure).where(Procedure.status == ContentStatus.VERIFIED.value)
        ).scalars()
        for p in procs:
            title = _get_t(db, "procedure", p.id, "title", lang)
            summary = _get_t(db, "procedure", p.id, "summary", lang)
            if title and summary:
                if _add_chunk(
                    db, entity_type="procedure", entity_id=p.id, bank_id=p.bank_id,
                    service_id=p.service_id, lang=lang, text=f"{title}. {summary}",
                    source_id=p.source_id, review_due_at=p.review_due_at, is_sample=p.is_sample,
                ):
                    count += 1
            steps = db.execute(
                select(Step).where(
                    Step.procedure_id == p.id, Step.status == ContentStatus.VERIFIED.value
                )
            ).scalars()
            for st in steps:
                st_title = _get_t(db, "step", st.id, "title", lang)
                st_inst = _get_t(db, "step", st.id, "instruction", lang)
                if st_title and st_inst:
                    if _add_chunk(
                        db, entity_type="step", entity_id=st.id, bank_id=p.bank_id,
                        service_id=p.service_id, lang=lang, text=f"{st_title}. {st_inst}",
                        source_id=st.source_id, review_due_at=p.review_due_at, is_sample=p.is_sample,
                    ):
                        count += 1

        # Documents
        docs = db.execute(
            select(Document).where(Document.status == ContentStatus.VERIFIED.value)
        ).scalars()
        for d in docs:
            name = _get_t(db, "document", d.id, "name", lang)
            exp = _get_t(db, "document", d.id, "explanation", lang)
            miss = _get_t(db, "document", d.id, "missing_advice", lang)
            if name and exp:
                combined = f"{name}. {exp}" + (f" {miss}" if miss else "")
                if _add_chunk(
                    db, entity_type="document", entity_id=d.id, bank_id=None,
                    service_id=None, lang=lang, text=combined,
                    source_id=d.source_id, review_due_at=None, is_sample=d.is_sample,
                ):
                    count += 1

        # Glossary terms (e.g., "What is KYC?", "What is Nomination?")
        gloss = db.execute(
            select(GlossaryTerm).where(GlossaryTerm.status == ContentStatus.VERIFIED.value)
        ).scalars()
        for g in gloss:
            term = _get_t(db, "glossary_term", g.id, "term", lang)
            exp = _get_t(db, "glossary_term", g.id, "plain_explanation", lang)
            if term and exp:
                if _add_chunk(
                    db, entity_type="glossary_term", entity_id=g.id, bank_id=None,
                    service_id=g.service_id, lang=lang, text=f"{term}: {exp}",
                    source_id=g.source_id, review_due_at=None, is_sample=g.is_sample,
                ):
                    count += 1

        # Staff phrases (e.g., "What does take a token mean?")
        phrases = db.execute(
            select(StaffPhrase).where(StaffPhrase.status == ContentStatus.VERIFIED.value)
        ).scalars()
        for sp in phrases:
            ph = _get_t(db, "staff_phrase", sp.id, "phrase", lang)
            meaning = _get_t(db, "staff_phrase", sp.id, "simple_meaning", lang)
            nxt = _get_t(db, "staff_phrase", sp.id, "next_step", lang)
            if ph and meaning:
                if _add_chunk(
                    db, entity_type="staff_phrase", entity_id=sp.id, bank_id=None,
                    service_id=None, lang=lang, text=f"{ph}: {meaning} {nxt}",
                    source_id=sp.source_id, review_due_at=None, is_sample=sp.is_sample,
                ):
                    count += 1

        # Form guides
        forms = db.execute(select(Form).where(Form.status == ContentStatus.VERIFIED.value)).scalars()
        for f in forms:
            ftitle = _get_t(db, "form", f.id, "title", lang)
            fsub = _get_t(db, "form", f.id, "subtitle", lang)
            if ftitle:
                if _add_chunk(
                    db, entity_type="form", entity_id=f.id, bank_id=f.bank_id,
                    service_id=f.service_id, lang=lang, text=f"{ftitle}. {fsub}",
                    source_id=f.source_id, review_due_at=f.review_due_at, is_sample=f.is_sample,
                ):
                    count += 1
            for ff in db.execute(select(FormField).where(FormField.form_id == f.id)).scalars():
                fl = _get_t(db, "form_field", ff.id, "label", lang)
                fe = _get_t(db, "form_field", ff.id, "explanation", lang)
                if fl and fe:
                    if _add_chunk(
                        db, entity_type="form_field", entity_id=ff.id, bank_id=f.bank_id,
                        service_id=f.service_id, lang=lang, text=f"{fl}. {fe}",
                        source_id=f.source_id, review_due_at=f.review_due_at, is_sample=f.is_sample,
                    ):
                        count += 1

    db.commit()
    return count


def _retrieve_verified_chunks(
    db: Session,
    *,
    query: str,
    lang: str,
    bank_id: str | None,
    is_production: bool,
    top_k: int = 3,
) -> list[tuple[float, ContentChunk]]:
    """Hybrid pgvector/cosine + keyword overlap retriever strictly over verified chunks."""
    today = date.today()
    filters = [
        ContentChunk.status == ContentStatus.VERIFIED.value,
        ContentChunk.language_code == lang,
        or_(ContentChunk.review_due_at.is_(None), ContentChunk.review_due_at >= today),
    ]
    if is_production:
        filters.append(ContentChunk.is_sample.is_(False))

    valid_bank_id: str | None = None
    if bank_id:
        try:
            UUID(str(bank_id))
            valid_bank_id = bank_id
        except (ValueError, TypeError):
            valid_bank_id = None

    if valid_bank_id:
        filters.append(or_(ContentChunk.bank_id == valid_bank_id, ContentChunk.bank_id.is_(None)))
    else:
        filters.append(ContentChunk.bank_id.is_(None))

    candidates = list(db.execute(select(ContentChunk).where(*filters)).scalars())
    if not candidates:
        return []

    q_vec = _embedder.embed_one(query)
    q_tokens = set(tokenize(query))

    # Ignore generic filler words so random questions ("weather in Mars") do not match falsely
    stop = {
        "what", "is", "are", "the", "for", "and", "how", "can", "i", "my", "to", "do",
        "in", "of", "on", "at", "by", "from", "or", "as", "this", "that", "it", "they",
        "we", "you", "be", "will", "has", "was", "were", "which", "who", "why", "there",
        "their", "here", "a", "an", "please", "tell", "me", "about", "need", "want",
        "with", "where", "when", "does", "mean", "should", "bring", "have", "get",
        "your", "tomorrow", "today",
        "என்ன", "எப்படி", "என்", "வேண்டும்", "உள்ளது", "பற்றி", "சொல்லுங்கள்",
    }
    meaningful_q = q_tokens - stop

    scored: list[tuple[float, ContentChunk]] = []
    for chunk in candidates:
        c_tokens = set(tokenize(chunk.chunk_text))
        if meaningful_q:
            overlap_ratio = len(meaningful_q & c_tokens) / len(meaningful_q)
        else:
            overlap_ratio = 0.0
        cos = cosine_similarity(q_vec, chunk.embedding or [])
        # Prefer bank-specific verified chunks slightly when user selected that bank (BR-2)
        bank_boost = 0.08 if (valid_bank_id and chunk.bank_id == valid_bank_id) else 0.0
        # Require some meaningful term match or strong vector similarity
        score = (0.55 * max(cos, 0.0)) + (0.45 * overlap_ratio) + bank_boost
        if meaningful_q and overlap_ratio == 0.0 and cos < 0.45:
            continue
        scored.append((score, chunk))

    scored.sort(key=lambda pair: pair[0], reverse=True)
    return scored[:top_k]


def _resolve_action_link(db: Session, chunk: ContentChunk, lang: str) -> ChatActionLink:
    if chunk.entity_type == "staff_phrase":
        return ChatActionLink(
            label="ஊழியர் வாக்கிய விளக்கத்தைத் திற" if lang == "ta" else "Open Staff Phrase Help",
            href="/staff-help",
        )
    if chunk.service_id:
        svc = db.get(Service, chunk.service_id)
        if svc:
            if chunk.entity_type in {"form", "form_field"}:
                return ChatActionLink(
                    label="படிவ வழிகாட்டியைத் திற" if lang == "ta" else "Open Form Guide",
                    href=f"/services/{svc.slug}/form",
                )
            return ChatActionLink(
                label="சரிபார்ப்புப் பட்டியலைத் திற" if lang == "ta" else "Open Document Checklist",
                href=f"/services/{svc.slug}/checklist",
            )
    if chunk.entity_type == "document":
        return ChatActionLink(
            label="கணக்கு தொடங்கும் பட்டியலைத் திற" if lang == "ta" else "Open Account Checklist",
            href="/services/account-opening/checklist",
        )
    return ChatActionLink(
        label="சேவைகளைப் பார்" if lang == "ta" else "Browse Banking Guides",
        href="/home",
    )


def answer_question(db: Session, payload: ChatRequest) -> ChatResponse:
    """Execute the complete SRS Sec 9.2 grounded chatbot pipeline."""
    settings = get_settings()
    lang = payload.language_code
    notice = _external_notice(lang)
    provider_mode = f"{settings.llm_provider}/{settings.embedding_provider}"

    # 1 & 2. Mask secrets & account-like numbers FIRST (BR-7, SEC-6, TC-9)
    mask_res = mask_sensitive_text(payload.message)
    if mask_res.had_sensitive_data:
        warn = (
            "OTP, PIN, CVV, கடவுச்சொல் அல்லது கணக்கு எண்களை ஒருபோதும் பகிர வேண்டாம். அந்தத் தகவல் சேமிக்கப்படவில்லை."
            if lang == "ta"
            else "Never share your OTP, PIN, CVV, password, or account/ID numbers. It was masked and NOT stored."
        )
        return ChatResponse(
            answer=(
                "பாதுகாப்புக் காரணங்களால் ரகசியத் தகவல்களை நான் ஏற்க மாட்டேன்."
                if lang == "ta"
                else "For your safety, I cannot accept or read sensitive secrets."
            ),
            next_step=(
                "அடுத்த படி: உங்கள் OTP அல்லது PIN எண்ணை யாரிடமும் தெரிவிக்காமல் பாதுகாப்பு & உதவி பக்கத்தைப் பார்க்கவும்."
                if lang == "ta"
                else "Next step: Keep your OTP/PIN private and tap Safety & Help if you suspect fraud."
            ),
            status="refused_secret",
            language_code=lang,
            had_redacted_secrets=True,
            warning=warn,
            action_link=ChatActionLink(
                label="பாதுகாப்பு & உதவி" if lang == "ta" else "Open Safety & Help",
                href="/help",
            ),
            external_service_notice=notice,
            provider_mode=provider_mode,
        )

    clean_q = sanitize_untrusted_text(mask_res.masked_text)

    # 3. Refuse transaction requests safely (BR-8, TC-10)
    if has_transaction_intent(clean_q):
        return ChatResponse(
            answer=(
                "நான் வழிகாட்டல் மட்டுமே தருவேன். பணம் அனுப்ப, இருப்புப் பார்க்க, உள்நுழைய அல்லது கடனை அனுமதிக்க என்னால் முடியாது."
                if lang == "ta"
                else "I only give banking guidance. I cannot send money, check balances, log in, or approve loans."
            ),
            next_step=(
                "அடுத்த படி: பாதுகாப்பான வங்கி வழிமுறைகளுக்கு பணம் போட / எடுக்க வழிகாட்டியைத் திறக்கவும்."
                if lang == "ta"
                else "Next step: Open the Deposit / Withdraw guide to prepare safely for your branch visit."
            ),
            status="refused_transaction",
            language_code=lang,
            action_link=ChatActionLink(
                label="பணம் போட / எடுக்க வழிகாட்டி" if lang == "ta" else "Open Deposit / Withdraw Guide",
                href="/services/deposit-withdraw",
            ),
            external_service_notice=notice,
            provider_mode=provider_mode,
        )

    # 4. Unknown counter numbers — NEVER guess (BR-5, TC-5)
    if _COUNTER_QUERY_RE.search(clean_q) or "எந்த கவுண்டர்" in clean_q:
        return ChatResponse(
            answer=(
                "என்னிடம் சரிபார்க்கப்பட்ட கிளை கவுண்டர் எண்கள் இல்லை. நான் கவுண்டர் எண்களை யூகிக்க மாட்டேன்."
                if lang == "ta"
                else "I do not have verified counter numbers for your branch, so I will not guess."
            ),
            next_step=(
                "அடுத்த படி: விசாரணை மையத்தில் கேட்கவும் அல்லது ஊழியரிடம் காட்டும் அட்டையைப் பயன்படுத்தவும்."
                if lang == "ta"
                else "Next step: Ask at the enquiry desk or show the bilingual Show-to-Staff Card."
            ),
            status="counter_unknown",
            language_code=lang,
            action_link=ChatActionLink(
                label="ஊழியரிடம் காட்டும் அட்டை" if lang == "ta" else "Open Show-to-Staff Card",
                href="/services/account-opening/staff-card",
            ),
            external_service_notice=notice,
            provider_mode=provider_mode,
        )

    # 5. Ask ONE clarifying question when purpose is unclear (FR-56, Appendix A)
    if _VAGUE_GREETING_RE.match(clean_q):
        return ChatResponse(
            answer=(
                "வணக்கம்! இன்று எந்த வங்கிச் சேவைக்கு உதவி வேண்டும்?"
                if lang == "ta"
                else "Hello! Which banking task do you need help with today?"
            ),
            next_step=(
                "அடுத்த படி: கீழுள்ள ஒரு கேள்வியைத் தேர்ந்தெடுக்கவும் அல்லது சேவைப் பட்டியலைத் திறக்கவும்."
                if lang == "ta"
                else "Next step: Tap one quick topic below or pick a service tile."
            ),
            status="clarify",
            language_code=lang,
            clarifying_options=(
                ["கணக்கு தொடங்குதல்", "KYC என்றால் என்ன?", "பாஸ்புக் புதுப்பிப்பு"]
                if lang == "ta"
                else ["Open a savings account", "What is KYC?", "Passbook update"]
            ),
            action_link=ChatActionLink(
                label="சேவைகளைத் திற" if lang == "ta" else "Open Service Tiles",
                href="/home",
            ),
            external_service_notice=notice,
            provider_mode=provider_mode,
        )

    if _ACCOUNT_VAGUE_RE.match(clean_q):
        return ChatResponse(
            answer=(
                "சேமிப்புக் கணக்கு தொடங்க வேண்டுமா அல்லது வேறு கணக்கு வகையா?"
                if lang == "ta"
                else "Do you want to open a Savings Account, or ask about another account type?"
            ),
            next_step=(
                "அடுத்த படி: சேமிப்புக் கணக்கிற்குத் தயார் ஆக சரிபார்ப்புப் பட்டியலைத் திறக்கவும்."
                if lang == "ta"
                else "Next step: Open the Savings Account checklist to see the documents to carry."
            ),
            status="clarify",
            language_code=lang,
            clarifying_options=(
                ["சேமிப்புக் கணக்கு ஆவணங்கள்", "படிவ வழிகாட்டி"]
                if lang == "ta"
                else ["Savings account documents", "Account form guide"]
            ),
            action_link=ChatActionLink(
                label="சேமிப்புக் கணக்கு பட்டியல்" if lang == "ta" else "Open Savings Account Checklist",
                href="/services/account-opening/checklist",
            ),
            external_service_notice=notice,
            provider_mode=provider_mode,
        )

    # 6. Retrieve verified-only chunks (prefer matching language; fallback notice if none)
    hits = _retrieve_verified_chunks(
        db,
        query=clean_q,
        lang=lang,
        bank_id=payload.bank_id,
        is_production=settings.is_production,
        top_k=3,
    )

    if not hits or hits[0][0] < settings.chat_retrieval_min_score:
        return ChatResponse(
            answer=(
                "இந்தக் கேள்விக்கு சரிபார்க்கப்பட்ட தகவல் என்னிடம் இல்லை. தவறான தகவலை யூகிக்க மாட்டேன்."
                if lang == "ta"
                else "I do not have verified information for this question, so I will not guess."
            ),
            next_step=(
                "அடுத்த படி: உங்கள் வங்கியின் விசாரணை மையத்தில் கேட்கவும் அல்லது அதிகாரப்பூர்வ இணையதளத்தைப் பார்க்கவும்."
                if lang == "ta"
                else "Next step: Please ask at the enquiry desk or check your bank's official website."
            ),
            status="unavailable",
            language_code=lang,
            action_link=ChatActionLink(
                label="பாதுகாப்பு & உதவி" if lang == "ta" else "Open Safety & Help",
                href="/help",
            ),
            external_service_notice=notice,
            provider_mode=provider_mode,
        )

    top_chunk = hits[0][1]
    source = db.get(Source, top_chunk.source_id)
    if source is None:
        return ChatResponse(
            answer=(
                "சரிபார்க்கப்பட்ட மூலம் கிடைக்கவில்லை. விசாரணை மையத்தில் கேட்கவும்."
                if lang == "ta"
                else "Verified source details are unavailable right now. Please ask at the enquiry desk."
            ),
            next_step=(
                "அடுத்த படி: நேரடியாக வழிகாட்டிப் பக்கத்தைத் திறக்கவும்."
                if lang == "ta"
                else "Next step: Open the structured guides directly."
            ),
            status="unavailable",
            language_code=lang,
            external_service_notice=notice,
            provider_mode=provider_mode,
        )

    # 7. Compose short grounded answer strictly from retrieved verified chunks
    composed = _llm.generate_grounded_answer(
        question=clean_q,
        context_chunks=[c.chunk_text for _score, c in hits],
        language_code=lang,
    )
    # Defence-in-depth output masking (SEC-6)
    safe_answer = mask_sensitive_text(composed).masked_text

    action_link = _resolve_action_link(db, top_chunk, lang)
    next_step = (
        f"அடுத்த படி: {action_link.label}."
        if lang == "ta"
        else f"Next step: {action_link.label}."
    )

    is_common = top_chunk.bank_id is None
    bank_label = None
    if top_chunk.bank_id:
        bank_obj = db.get(Bank, top_chunk.bank_id)
        bank_label = bank_obj.name if bank_obj else None

    if bank_label:
        prefix = f"{bank_label}: "
        if not safe_answer.startswith(prefix):
            safe_answer = prefix + safe_answer

    return ChatResponse(
        answer=safe_answer,
        next_step=next_step,
        status="answered",
        language_code=lang,
        is_common=is_common,
        is_sample=top_chunk.is_sample,
        citation=ChatCitation(
            source_id=source.id,
            title=source.title,
            publisher=source.publisher,
            url=source.url,
            last_checked_at=source.last_checked_at,
            is_sample=source.is_sample,
        ),
        action_link=action_link,
        external_service_notice=notice,
        provider_mode=provider_mode,
    )
