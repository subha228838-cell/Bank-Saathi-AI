"""Read services for languages, banks, services, procedures, forms, and staff phrases."""

from __future__ import annotations

from datetime import date

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.core.enums import ContentStatus
from app.models import (
    Bank,
    Branch,
    Form,
    GlossaryTerm,
    Language,
    Procedure,
    ProcedureDocument,
    Service,
    StaffPhrase,
    Translation,
)
from app.schemas.content import (
    BankOut,
    BranchOut,
    ChecklistDocumentOut,
    FormDetailOut,
    FormFieldOut,
    GlossaryTermOut,
    LanguageOut,
    ProcedureDetailOut,
    ServiceOut,
    SourceSummary,
    StaffCardOut,
    StaffPhraseOut,
    StepOut,
)
from app.services.resolution import public_validity_filters, resolve_procedure

DEFAULT_ENQUIRY_LABEL = {
    "en": "Ask at the enquiry desk",
    "ta": "விசாரணை மையத்தில் கேட்கவும்",
    "hi": "पूछताछ डेस्क पर पूछें",
}

DEFAULT_STAFF_CARD_REQUESTS = {
    "account-opening": (
        "Open Savings Account",
        "சேமிப்புக் கணக்கு தொடங்குதல்",
        "Hello, I want to open a new Savings Account. Please guide me to the right counter and give me the form.",
        "வணக்கம், நான் புதிய சேமிப்புக் கணக்கு தொடங்க வேண்டும். சரியான கவுண்டரையும் படிவத்தையும் காட்டவும்.",
    ),
    "kyc-update": (
        "Update KYC",
        "KYC புதுப்பிப்பு",
        "Hello, I want to update my KYC documents. Please guide me to the right counter.",
        "வணக்கம், நான் என் KYC ஆவணங்களைப் புதுப்பிக்க வேண்டும். சரியான கவுண்டரைக் காட்டவும்.",
    ),
    "deposit-withdraw": (
        "Deposit or Withdraw Cash",
        "பணம் செலுத்த / எடுக்க",
        "Hello, I want to deposit or withdraw money. Please tell me which slip and counter to use.",
        "வணக்கம், நான் பணம் செலுத்த அல்லது எடுக்க வேண்டும். எந்தச் சீட்டையும் கவுண்டரையும் பயன்படுத்த வேண்டும் எனக் கூறவும்.",
    ),
    "passbook": (
        "Passbook Update / Issue",
        "பாஸ்புக் புதுப்பிப்பு / பெறுதல்",
        "Hello, I need help updating or getting my passbook. Please guide me to the right desk.",
        "வணக்கம், என் பாஸ்புக்கை புதுப்பிக்க அல்லது பெற உதவி வேண்டும். சரியான மேசையைக் காட்டவும்.",
    ),
    "atm-card": (
        "ATM / Debit Card Help",
        "ATM / டெபிட் அட்டை உதவி",
        "Hello, I need help with my ATM / debit card request. Please guide me to the right counter.",
        "வணக்கம், என் ATM / டெபிட் அட்டை விண்ணப்பத்திற்கு உதவி வேண்டும். சரியான கவுண்டரைக் காட்டவும்.",
    ),
    "loans-other": (
        "Loan & Other Enquiry",
        "கடன் & பிற சேவை விசாரணை",
        "Hello, I would like information about loans or other banking services. Please direct me to the officer.",
        "வணக்கம், கடன் அல்லது பிற வங்கிச் சேவைகள் பற்றித் தகவல் வேண்டும். அதிகாரியைக் காட்டவும்.",
    ),
}


def _get_translations_map(
    db: Session,
    entity_type: str,
    entity_ids: list[str],
    lang: str,
) -> dict[tuple[str, str], str]:
    """Fetch verified translations for requested lang with English fallback."""
    if not entity_ids:
        return {}
    langs = [lang] if lang == "en" else ["en", lang]
    rows = db.execute(
        select(Translation).where(
            Translation.entity_type == entity_type,
            Translation.entity_id.in_(entity_ids),
            Translation.language_code.in_(langs),
            Translation.status == ContentStatus.VERIFIED.value,
        )
    ).scalars()
    result: dict[tuple[str, str], str] = {}
    en_rows: list[Translation] = []
    target_rows: list[Translation] = []
    for row in rows:
        if row.language_code == lang:
            target_rows.append(row)
        else:
            en_rows.append(row)
    for row in en_rows + target_rows:
        result[(row.entity_id, row.field_name)] = row.translated_text
    return result


def list_languages(db: Session) -> list[LanguageOut]:
    rows = db.execute(
        select(Language)
        .where(Language.is_active.is_(True))
        .order_by(Language.display_order.asc())
    ).scalars()
    return [
        LanguageOut(
            code=r.code,
            name_native=r.name_native,
            name_english=r.name_english,
            direction=r.direction,
            audio_label_url=r.audio_label_url,
            display_order=r.display_order,
        )
        for r in rows
    ]


def list_services(
    db: Session, *, lang: str = "en", is_production: bool = False
) -> list[ServiceOut]:
    services = list(
        db.execute(
            select(Service)
            .where(public_validity_filters(Service, is_production=is_production))
            .order_by(Service.display_order.asc())
        ).scalars()
    )
    if not services:
        return []
    tmap = _get_translations_map(db, "service", [s.id for s in services], lang)
    today = date.today()
    guided_service_ids = set(
        db.execute(
            select(Procedure.service_id).where(
                Procedure.service_id.in_([s.id for s in services]),
                public_validity_filters(Procedure, is_production=is_production, today=today),
            )
        ).scalars()
    )
    return [
        ServiceOut(
            id=s.id,
            slug=s.slug,
            icon_key=s.icon_key,
            display_order=s.display_order,
            is_primary_tile=s.is_primary_tile,
            is_available_phase1=s.is_available_phase1,
            has_guide=s.id in guided_service_ids,
            name=tmap.get((s.id, "name"), s.slug.replace("-", " ").title()),
            short_description=tmap.get((s.id, "short_description"), ""),
            is_sample=s.is_sample,
        )
        for s in services
    ]


def list_banks(
    db: Session, *, query: str | None = None, is_production: bool = False
) -> list[BankOut]:
    stmt = select(Bank).where(public_validity_filters(Bank, is_production=is_production))
    if query and query.strip():
        needle = f"%{query.strip().lower()}%"
        stmt = stmt.where(or_(func.lower(Bank.name).like(needle), func.lower(Bank.slug).like(needle)))
    banks = list(db.execute(stmt.order_by(Bank.name.asc())).scalars())
    if not banks:
        return []

    today = date.today()
    verified_bank_ids = set(
        db.execute(
            select(Procedure.bank_id).where(
                Procedure.bank_id.in_([b.id for b in banks]),
                public_validity_filters(Procedure, is_production=is_production, today=today),
            )
        ).scalars()
    )
    return [
        BankOut(
            id=b.id,
            slug=b.slug,
            name=b.name,
            official_website=b.official_website,
            status=b.status,
            has_verified_procedures=b.id in verified_bank_ids,
            last_checked_at=b.last_checked_at,
            is_sample=b.is_sample,
        )
        for b in banks
    ]


def list_branches(
    db: Session, *, bank_id: str, is_production: bool = False
) -> list[BranchOut]:
    from uuid import UUID

    try:
        UUID(str(bank_id))
    except (ValueError, TypeError):
        return []
    rows = list(
        db.execute(
            select(Branch)
            .where(
                Branch.bank_id == bank_id,
                public_validity_filters(Branch, is_production=is_production),
            )
            .order_by(Branch.name.asc())
        ).scalars()
    )
    return [
        BranchOut(
            id=r.id,
            bank_id=r.bank_id,
            name=r.name,
            city=r.city,
            address=r.address,
            ifsc_code=r.ifsc_code,
            counter_details=r.counter_details,
            last_checked_at=r.last_checked_at,
            is_sample=r.is_sample,
        )
        for r in rows
    ]


def get_procedure_detail(
    db: Session,
    *,
    service_slug: str,
    bank_id: str | None = None,
    branch_id: str | None = None,
    lang: str = "en",
    customer_type: str = "general",
    is_production: bool = False,
) -> ProcedureDetailOut | None:
    proc_ref, requested_bank, is_common, fallback_reason = resolve_procedure(
        db,
        service_slug=service_slug,
        bank_id=bank_id,
        customer_type=customer_type,
        is_production=is_production,
    )
    if proc_ref is None:
        return None

    proc = db.execute(
        select(Procedure)
        .options(
            joinedload(Procedure.service),
            joinedload(Procedure.bank),
            joinedload(Procedure.source),
            joinedload(Procedure.steps),
            joinedload(Procedure.document_links).joinedload(ProcedureDocument.document),
            joinedload(Procedure.document_links).joinedload(ProcedureDocument.alternative_document),
        )
        .where(Procedure.id == proc_ref.id)
    ).unique().scalar_one()

    verified_branch: Branch | None = None
    if proc.bank_id and branch_id:
        from uuid import UUID

        try:
            UUID(str(branch_id))
            verified_branch = db.execute(
                select(Branch).where(
                    Branch.id == branch_id,
                    Branch.bank_id == proc.bank_id,
                    public_validity_filters(Branch, is_production=is_production),
                )
            ).scalar_one_or_none()
        except (ValueError, TypeError):
            verified_branch = None

    has_form_guide = bool(
        db.execute(
            select(Form.id).where(
                Form.service_id == proc.service_id,
                public_validity_filters(Form, is_production=is_production),
            )
        ).first()
    )

    service_t = _get_translations_map(db, "service", [proc.service_id], lang)
    proc_t = _get_translations_map(db, "procedure", [proc.id], lang)
    step_t = _get_translations_map(db, "step", [s.id for s in proc.steps], lang)

    doc_ids: list[str] = []
    for link in proc.document_links:
        doc_ids.append(link.document_id)
        if link.alternative_document_id:
            doc_ids.append(link.alternative_document_id)
    doc_t = _get_translations_map(db, "document", list(set(doc_ids)), lang)

    glossary_rows = list(
        db.execute(
            select(GlossaryTerm).where(
                or_(GlossaryTerm.service_id == proc.service_id, GlossaryTerm.service_id.is_(None)),
                public_validity_filters(GlossaryTerm, is_production=is_production),
            )
        ).scalars()
    )
    gloss_t = _get_translations_map(db, "glossary_term", [g.id for g in glossary_rows], lang)

    default_counter = DEFAULT_ENQUIRY_LABEL.get(lang, DEFAULT_ENQUIRY_LABEL["en"])
    questions_raw = proc_t.get((proc.id, "questions_to_ask"), "")
    questions = [q.strip() for q in questions_raw.split("\n") if q.strip()]

    notice_text: str | None = None
    if is_common:
        if fallback_reason == "no_verified_bank_details" and requested_bank is not None:
            if lang == "ta":
                notice_text = (
                    f"{requested_bank.name} வங்கிக்கான சரிபார்க்கப்பட்ட விவரங்கள் இன்னும் இல்லை. "
                    "பொது வழிகாட்டல் காட்டப்படுகிறது — உங்கள் கிளையில் விதிகள் மாறுபடலாம்."
                )
            elif lang == "hi":
                notice_text = (
                    f"{requested_bank.name} के लिए सत्यापित विवरण अभी उपलब्ध नहीं हैं। "
                    "सामान्य मार्गदर्शन दिखाया जा रहा है — आपकी शाखा में नियम अलग हो सकते हैं।"
                )
            else:
                notice_text = (
                    f"Verified details for {requested_bank.name} are not available yet. "
                    "Showing common guidance — rules and counters may differ at your branch."
                )
        else:
            if lang == "ta":
                notice_text = "பொது வழிகாட்டல் · உங்கள் கிளையில் விதிகள் மாறுபடலாம்."
            elif lang == "hi":
                notice_text = "सामान्य मार्गदर्शन · आपकी शाखा में नियम अलग हो सकते हैं।"
            else:
                notice_text = "General Guidance · Rules may differ at your branch."

    def _counter_for_step(step_obj) -> str:
        if verified_branch and verified_branch.counter_details and step_obj.counter_type:
            val = verified_branch.counter_details.get(step_obj.counter_type)
            if val:
                return val
        return default_counter

    steps_out = [
        StepOut(
            id=s.id,
            step_order=s.step_order,
            stage=s.stage,
            title=step_t.get((s.id, "title"), f"Step {s.step_order}"),
            instruction=step_t.get((s.id, "instruction"), ""),
            recovery_advice=step_t.get((s.id, "recovery_advice")),
            counter_label=_counter_for_step(s),
        )
        for s in proc.steps
        if s.status == ContentStatus.VERIFIED.value
    ]

    docs_out = [
        ChecklistDocumentOut(
            id=link.document.id,
            slug=link.document.slug,
            icon_key=link.document.icon_key,
            image_url=link.document.image_url,
            name=doc_t.get((link.document.id, "name"), link.document.slug),
            explanation=doc_t.get((link.document.id, "explanation"), ""),
            is_required=link.is_required,
            copies_needed=link.copies_needed,
            missing_advice=doc_t.get(
                (link.document.id, "missing_advice"),
                (
                    "வரிசையில் நிற்கும் முன் விசாரணை மையத்தில் கேட்கவும்."
                    if lang == "ta"
                    else "Ask at the enquiry desk before waiting in line."
                ),
            ),
            alternative_name=(
                doc_t.get((link.alternative_document.id, "name"))
                if link.alternative_document
                else None
            ),
            alternative_explanation=(
                doc_t.get((link.alternative_document.id, "explanation"))
                if link.alternative_document
                else None
            ),
        )
        for link in proc.document_links
        if link.document.status == ContentStatus.VERIFIED.value
    ]

    glossary_out = [
        GlossaryTermOut(
            slug=g.slug,
            term=gloss_t.get((g.id, "term"), g.slug),
            plain_explanation=gloss_t.get((g.id, "plain_explanation"), ""),
        )
        for g in glossary_rows
    ]

    return ProcedureDetailOut(
        id=proc.id,
        service_slug=proc.service.slug,
        service_name=service_t.get((proc.service_id, "name"), proc.service.slug),
        service_purpose=service_t.get((proc.service_id, "short_description"), ""),
        bank_id=proc.bank_id if not is_common else (requested_bank.id if requested_bank else None),
        bank_name=(
            proc.bank.name
            if proc.bank is not None
            else (requested_bank.name if requested_bank else None)
        ),
        branch_id=verified_branch.id if verified_branch else None,
        branch_name=verified_branch.name if verified_branch else None,
        customer_type=proc.customer_type,
        version=proc.version,
        status=proc.status,
        is_common=is_common,
        fallback_reason=fallback_reason,  # type: ignore[arg-type]
        notice_text=notice_text,
        is_sample=proc.is_sample,
        title=proc_t.get((proc.id, "title"), service_t.get((proc.service_id, "name"), "")),
        summary=proc_t.get((proc.id, "summary"), ""),
        questions_to_ask=questions,
        total_steps=len(steps_out),
        total_documents=len(docs_out),
        has_form_guide=has_form_guide,
        last_checked_at=proc.last_checked_at,
        source=SourceSummary.model_validate(proc.source),
        steps=steps_out,
        documents=docs_out,
        glossary=glossary_out,
        conditions=proc.conditions,
    )


def get_form_detail(
    db: Session,
    *,
    service_slug: str,
    bank_id: str | None = None,
    lang: str = "en",
    is_production: bool = False,
) -> FormDetailOut | None:
    """Return verified field-by-field form guide (WF 06, FR-27..FR-31)."""
    service = db.execute(
        select(Service).where(
            Service.slug == service_slug,
            public_validity_filters(Service, is_production=is_production),
        )
    ).scalar_one_or_none()
    if service is None:
        return None

    form_obj: Form | None = None
    is_common = True
    if bank_id:
        from uuid import UUID

        valid_bank_id = True
        try:
            UUID(str(bank_id))
        except (ValueError, TypeError):
            valid_bank_id = False
        if valid_bank_id:
            form_obj = (
                db.execute(
                    select(Form)
                    .options(joinedload(Form.fields))
                    .where(
                        Form.service_id == service.id,
                        Form.bank_id == bank_id,
                        public_validity_filters(Form, is_production=is_production),
                    )
                    .order_by(Form.version.desc())
                )
                .unique()
                .scalars()
                .first()
            )
            if form_obj is not None:
                is_common = False

    if form_obj is None:
        form_obj = (
            db.execute(
                select(Form)
                .options(joinedload(Form.fields))
                .where(
                    Form.service_id == service.id,
                    Form.bank_id.is_(None),
                    public_validity_filters(Form, is_production=is_production),
                )
                .order_by(Form.version.desc())
            )
            .unique()
            .scalars()
            .first()
        )
    if form_obj is None:
        return None

    from app.models import Source

    source = db.get(Source, form_obj.source_id)
    if source is None:
        return None

    form_t = _get_translations_map(db, "form", [form_obj.id], lang)
    field_t = _get_translations_map(db, "form_field", [f.id for f in form_obj.fields], lang)

    notice = None
    if is_common:
        notice = (
            "பொதுப் படிவ வழிகாட்டி · உங்கள் கிளைப் படிவம் சற்று மாறுபடலாம்."
            if lang == "ta"
            else "General form guide · Your branch paper form layout may differ slightly."
        )

    return FormDetailOut(
        id=form_obj.id,
        slug=form_obj.slug,
        service_slug=service.slug,
        title=form_t.get((form_obj.id, "title"), form_obj.slug),
        subtitle=form_t.get((form_obj.id, "subtitle"), ""),
        bank_id=form_obj.bank_id,
        is_common=is_common,
        notice_text=notice,
        version=form_obj.version,
        status=form_obj.status,
        is_sample=form_obj.is_sample,
        last_checked_at=form_obj.last_checked_at,
        source=SourceSummary.model_validate(source),
        fields=[
            FormFieldOut(
                id=f.id,
                field_order=f.field_order,
                field_key=f.field_key,
                label=field_t.get((f.id, "label"), f.field_key),
                explanation=field_t.get((f.id, "explanation"), ""),
                example_value=f.example_value,
                paper_box_label=field_t.get((f.id, "paper_box_label"), f.field_key.upper()),
                confirm_with_staff=f.confirm_with_staff,
                box_position_json=f.box_position_json,
            )
            for f in sorted(form_obj.fields, key=lambda x: x.field_order)
        ],
    )


def list_staff_phrases(
    db: Session,
    *,
    query: str | None = None,
    lang: str = "en",
    is_production: bool = False,
) -> list[StaffPhraseOut]:
    """Return plain-language explanations of common bank staff phrases (WF 10, FR-39)."""
    filters = [StaffPhrase.status == ContentStatus.VERIFIED.value]
    if is_production:
        filters.append(StaffPhrase.is_sample.is_(False))
    rows = list(db.execute(select(StaffPhrase).where(*filters)).scalars())
    if not rows:
        return []
    tmap = _get_translations_map(db, "staff_phrase", [r.id for r in rows], lang)
    en_map = _get_translations_map(db, "staff_phrase", [r.id for r in rows], "en")

    out: list[StaffPhraseOut] = []
    needle = query.strip().lower() if query and query.strip() else None
    for r in rows:
        phrase = tmap.get((r.id, "phrase"), r.slug)
        meaning = tmap.get((r.id, "simple_meaning"), "")
        next_step = tmap.get((r.id, "next_step"), "")
        if needle:
            haystack = " ".join(
                [
                    phrase,
                    meaning,
                    en_map.get((r.id, "phrase"), ""),
                    en_map.get((r.id, "simple_meaning"), ""),
                    r.slug,
                ]
            ).lower()
            if needle not in haystack:
                continue
        out.append(
            StaffPhraseOut(
                id=r.id,
                slug=r.slug,
                phrase=phrase,
                simple_meaning=meaning,
                next_step=next_step,
                is_sample=r.is_sample,
            )
        )
    return out


def get_staff_card(
    db: Session,
    *,
    service_slug: str,
    bank_id: str | None = None,
    lang: str = "en",
    is_production: bool = False,
) -> StaffCardOut | None:
    """Return bilingual Show-to-Staff card data (WF 09, FR-38)."""
    proc_detail = get_procedure_detail(
        db,
        service_slug=service_slug,
        bank_id=bank_id,
        lang=lang,
        is_production=is_production,
    )
    if proc_detail is None:
        return None
    defaults = DEFAULT_STAFF_CARD_REQUESTS.get(
        service_slug,
        (
            proc_detail.service_name,
            proc_detail.service_name,
            f"Hello, I need help with {proc_detail.service_name}. Please guide me to the right counter.",
            f"வணக்கம், எனக்கு {proc_detail.service_name} சேவைக்கு உதவி வேண்டும். சரியான கவுண்டரைக் காட்டவும்.",
        ),
    )
    return StaffCardOut(
        service_slug=service_slug,
        bank_name=proc_detail.bank_name,
        short_label_en=defaults[0],
        short_label_ta=defaults[1],
        request_en=defaults[2],
        request_ta=defaults[3],
        counter_label=DEFAULT_ENQUIRY_LABEL.get(lang, DEFAULT_ENQUIRY_LABEL["en"]),
        is_sample=proc_detail.is_sample,
    )
