"""Idempotent Phase 4 seed loader: adds Hindi (hi), verified branches with counters,
and bank-specific counter types, then rebuilds verified RAG chunks (EN + TA + HI).

Run from backend/:
    python -m app.seeds.seed_phase4
"""

from __future__ import annotations

from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import Base, SessionLocal, engine
from app.core.enums import ContentStatus
from app.models import (
    Bank,
    Branch,
    GlossaryTerm,
    Language,
    Procedure,
    Service,
    Source,
    StaffPhrase,
    Step,
    Translation,
)
from app.seeds.seed_phase1 import _upsert_translation
from app.seeds.seed_phase2 import seed_dev_admin_users, seed_phase2_data
from app.services.rag_service import rebuild_verified_chunks

HI_SERVICE_TRANSLATIONS = {
    "account-opening": (
        "खाता खोलें",
        "बचत खाता आपके पैसे को बैंक में सुरक्षित रखता है और कभी भी जमा या निकासी की सुविधा देता है।",
    ),
    "deposit-withdraw": (
        "पैसे जमा / निकासी",
        "अपने खाते में पैसे जमा करने या सुरक्षित रूप से निकालने के आसान कदम।",
    ),
    "kyc-update": (
        "KYC अपडेट करें",
        "KYC का अर्थ है आधिकारिक दस्तावेज़ों से आपकी पहचान और पते की जांच करना।",
    ),
    "passbook": (
        "पासबुक",
        "अपनी पासबुक में नई प्रविष्टियाँ प्रिंट करने या नई पासबुक लेने के लिए गाइड।",
    ),
    "atm-card": (
        "ATM कार्ड",
        "डेबिट कार्ड के लिए आवेदन करने, बदलने या सुरक्षित रखने के कदम।",
    ),
    "loans-other": (
        "लोन और अन्य सेवाएँ",
        "लोन, नॉमिनेशन और अन्य बैंकिंग सेवाओं की पूछताछ के लिए सामान्य जांच सूची।",
    ),
}

HI_GLOSSARY_TRANSLATIONS = {
    "kyc": (
        "KYC (अपने ग्राहक को जानें)",
        "KYC का मतलब है कि बैंक आधिकारिक पहचान और पते के दस्तावेज़ों से आपकी जांच करता है।",
    ),
    "nomination": (
        "नॉमिनेशन (नामित व्यक्ति)",
        "किसी भरोसेमंद परिवार के सदस्य का नाम जोड़ना जो आवश्यकता पड़ने पर खाते की राशि प्राप्त कर सके।",
    ),
    "self-attested": (
        "स्व-सत्यापित प्रति (Self-Attested)",
        "फोटोकॉपी पर नीचे आपका हस्ताक्षर और तारीख लिखना ताकि प्रति की पुष्टि हो सके।",
    ),
    "form-60": (
        "फॉर्म 60",
        "यदि आपके पास PAN कार्ड नहीं है तो उपयोग किया जाने वाला एक सरल कागज़ी फॉर्म।",
    ),
}

HI_STAFF_PHRASES = {
    "take-a-token": (
        "टोकन लें",
        "टोकन मशीन या डेस्क से नंबर वाली पर्ची लें, बैठें और अपना नंबर आने का इंतज़ार करें।",
        "पूछताछ डेस्क पर पूछें कि टोकन मशीन कहाँ है।",
    ),
    "come-after-lunch": (
        "लंच के बाद आइए",
        "कर्मचारी अभी लंच ब्रेक पर हैं। पूछें कि ठीक किस समय वापस आना है।",
        "विनम्रता से पूछें: 'मुझे किस समय वापस आना चाहिए?'",
    ),
    "kyc-pending": (
        "KYC लंबित है",
        "बैंक को आपकी सेवा पूरी करने से पहले आधिकारिक दस्तावेज़ों से पहचान और पता दोबारा जांचना होगा।",
        "KYC अपडेट चेकलिस्ट खोलकर ज़रूरी दस्तावेज़ देखें।",
    ),
    "form-rejected": (
        "फॉर्म अस्वीकृत / दोबारा भरें",
        "आपके कागज़ी फॉर्म के किसी बॉक्स में गलती या अस्पष्ट लिखावट है।",
        "पूछें: 'कौन-सा बॉक्स ठीक करना है?' और फॉर्म गाइड देखें।",
    ),
    "bring-address-proof": (
        "पते का प्रमाण लाएँ",
        "कर्मचारी को आपके वर्तमान घर के पते वाला आधिकारिक दस्तावेज़ चाहिए।",
        "घर लौटने से पहले पूछें कि कौन-से दस्तावेज़ मान्य हैं।",
    ),
    "self-attest-copy": (
        "फोटोकॉपी पर हस्ताक्षर करें",
        "फोटोकॉपी के खाली हिस्से पर अपना हस्ताक्षर और आज की तारीख लिखें।",
        "केवल फोटोकॉपी पर हस्ताक्षर करें, कोरे कागज़ पर नहीं।",
    ),
}


def seed_phase4_data(db: Session) -> None:
    seed_phase2_data(db)

    # 1. Add Hindi (hi) as 3rd active language without code redesign (FR-5, NFR-15)
    if db.get(Language, "hi") is None:
        db.add(
            Language(
                code="hi",
                name_native="हिन्दी (Hindi)",
                name_english="Hindi",
                direction="ltr",
                display_order=3,
                is_active=True,
            )
        )
        db.flush()

    # 2. Hindi translations for services, glossary, staff phrases, and procedures
    for svc in db.execute(select(Service)).scalars():
        if svc.slug in HI_SERVICE_TRANSLATIONS:
            name_hi, desc_hi = HI_SERVICE_TRANSLATIONS[svc.slug]
            _upsert_translation(
                db, entity_type="service", entity_id=svc.id,
                field_name="name", language_code="hi", text=name_hi,
            )
            _upsert_translation(
                db, entity_type="service", entity_id=svc.id,
                field_name="short_description", language_code="hi", text=desc_hi,
            )

    for g in db.execute(select(GlossaryTerm)).scalars():
        if g.slug in HI_GLOSSARY_TRANSLATIONS:
            term_hi, exp_hi = HI_GLOSSARY_TRANSLATIONS[g.slug]
            _upsert_translation(
                db, entity_type="glossary_term", entity_id=g.id,
                field_name="term", language_code="hi", text=term_hi,
            )
            _upsert_translation(
                db, entity_type="glossary_term", entity_id=g.id,
                field_name="plain_explanation", language_code="hi", text=exp_hi,
            )

    for sp in db.execute(select(StaffPhrase)).scalars():
        if sp.slug in HI_STAFF_PHRASES:
            ph, mean, nxt = HI_STAFF_PHRASES[sp.slug]
            _upsert_translation(
                db, entity_type="staff_phrase", entity_id=sp.id,
                field_name="phrase", language_code="hi", text=ph,
            )
            _upsert_translation(
                db, entity_type="staff_phrase", entity_id=sp.id,
                field_name="simple_meaning", language_code="hi", text=mean,
            )
            _upsert_translation(
                db, entity_type="staff_phrase", entity_id=sp.id,
                field_name="next_step", language_code="hi", text=nxt,
            )

    # Hindi procedure titles & summaries for core guides
    hi_procs = {
        "account-opening": (
            "बचत खाता खोलें (SAMPLE)",
            "किसी भी बैंक में दस्तावेज़ तैयार करने और बचत खाता खोलने के सरल कदम।",
        ),
        "kyc-update": (
            "अपना KYC अपडेट करें (SAMPLE)",
            "बैंक खाते को सुरक्षित और सक्रिय रखने के लिए पहचान और पता अपडेट करने के कदम।",
        ),
        "deposit-withdraw": (
            "नकद जमा या निकासी (SAMPLE)",
            "बैंक काउंटर पर सुरक्षित रूप से पैसे जमा करने या निकालने के कदम।",
        ),
        "passbook": (
            "पासबुक अपडेट या नई पासबुक (SAMPLE)",
            "पासबुक में नई प्रविष्टियाँ प्रिंट करने या नई पासबुक लेने के सरल कदम।",
        ),
        "atm-card": (
            "ATM / डेबिट कार्ड सहायता (SAMPLE)",
            "नया या बदला हुआ डेबिट कार्ड लेने और PIN सुरक्षित रखने के कदम।",
        ),
        "loans-other": (
            "लोन और अन्य सेवाएँ पूछताछ (SAMPLE)",
            "पहली बार बैंक में लोन या अन्य सेवाओं की जानकारी लेने के कदम।",
        ),
    }
    for proc in db.execute(select(Procedure).where(Procedure.bank_id.is_(None))).scalars():
        svc = db.get(Service, proc.service_id)
        if svc and svc.slug in hi_procs:
            t_hi, s_hi = hi_procs[svc.slug]
            _upsert_translation(
                db, entity_type="procedure", entity_id=proc.id,
                field_name="title", language_code="hi", text=t_hi,
            )
            _upsert_translation(
                db, entity_type="procedure", entity_id=proc.id,
                field_name="summary", language_code="hi", text=s_hi,
            )

    # 3. Assign counter_type on Bank A & Bank B steps + add verified SAMPLE branches (BR-5, FR-13)
    bank_a = db.execute(select(Bank).where(Bank.slug == "sample-public-bank-a")).scalar_one_or_none()
    if bank_a:
        proc_a = db.execute(
            select(Procedure).where(Procedure.bank_id == bank_a.id)
        ).scalar_one_or_none()
        if proc_a:
            for st in db.execute(select(Step).where(Step.procedure_id == proc_a.id)).scalars():
                if st.stage == "inside_bank" and not st.counter_type:
                    st.counter_type = "new_accounts"
                elif st.stage == "follow_up" and not st.counter_type:
                    st.counter_type = "enquiry"

        existing_branch = db.execute(
            select(Branch).where(
                Branch.bank_id == bank_a.id,
                Branch.name == "Sample Public Bank A — Main Bazaar Branch (SAMPLE)",
            )
        ).scalar_one_or_none()
        if existing_branch is None:
            db.add(
                Branch(
                    bank_id=bank_a.id,
                    name="Sample Public Bank A — Main Bazaar Branch (SAMPLE)",
                    city="Chennai (SAMPLE)",
                    address="100 Sample High Road, Chennai",
                    ifsc_code="SAMP0000001",
                    counter_details={
                        "enquiry": "Counter 1 — Enquiry & Forms (SAMPLE)",
                        "new_accounts": "Counter 3 — New Accounts Desk (SAMPLE)",
                    },
                    status=ContentStatus.VERIFIED.value,
                    source_id=bank_a.source_id,
                    last_checked_at=date(2026, 12, 24),
                    review_due_at=date(2027, 6, 24),
                    is_sample=True,
                )
            )

    db.commit()


def main() -> None:
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        seed_phase4_data(db)
        seed_dev_admin_users(db)
        chunks = rebuild_verified_chunks(db)
    print(f"Phase 4 SAMPLE seed complete. Indexed {chunks} verified chunks (EN + TA + HI).")


if __name__ == "__main__":
    main()
