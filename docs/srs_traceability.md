# Bank Saathi AI — SRS Traceability (Phase 1 + Phase 2)

| SRS ID | Requirement Summary | Implementation | Verification |
|---|---|---|---|
| `BR-1`–`BR-5` | Optional bank, verified override, fallback notice, no draft/expired, verified counter only | `services/resolution.py`, `content_service.py` | `test_resolution.py`, `test_api_phase1.py` |
| `BR-6`, `DR-1`–`DR-6` | Source & date, expiry, no PII, SAMPLE tag, deletable device progress | `models/entities.py`, `storage.ts`, `admin_service.py` | `test_api_phase1.py`, `test_phase2.py` |
| `BR-7`, `SEC-6`, `TC-9` | Never request secrets; mask EN + TA OTP/PIN/CVV/password/account numbers | `core/security.py`, `storage.ts` | `test_security.py`, `test_phase2.py` |
| `FR-1`–`FR-4`, `FR-6`, `FR-9` | Tamil & English launch, switch anytime, 6 home tiles, Continue my task | `i18n.tsx`, `/home`, `messages/*.json` | i18n parity check |
| `FR-16`–`FR-26` | All 6 services: overview, steps, glossary, checklists, missing recovery | `phase1_sample.json`, `phase2_sample.json`, `/services/[slug]` | `test_phase2.py` |
| `FR-27`–`FR-31` | Field-by-field Form Guide (`WF 06`), fictional examples, confirm-with-staff flag | `GET /api/v1/forms/{slug}`, `/services/[slug]/form` | `test_phase2.py` |
| `FR-32`–`FR-34` | Before-bank summary, offline copy, share | `/services/[slug]/summary`, `sw.js` | `storage.test.ts` |
| `FR-35`–`FR-40` | Inside-bank mode (`WF 08`), Show-to-Staff (`WF 09`), Staff Explainer (`WF 10`) | `/services/[slug]/inside`, `/staff-card`, `/staff-help` | `test_phase2.py` |
| `FR-41`–`FR-45` | Progress tracker, resume/restart/delete, version-change warning | `/progress`, `storage.ts` | `storage.test.ts` |
| `FR-60`–`FR-63` | Safety & Help, 1930 helpline, masked feedback report | `/help`, `POST /api/v1/feedback` | `test_security.py` |
| `FR-64`–`FR-70`, `SEC-2`, `SEC-3`, `SEC-5`, `TC-13` | Secure RBAC Admin Panel (Editor/Reviewer/Lang Reviewer/Admin), Argon2id, JWT, rate limit, audit logs, version restore | `core/auth.py`, `services/admin_service.py`, `api/v1/admin.py`, `/admin` | `test_phase2.py` |
| `FR-46`–`FR-59`, `BR-8`, `BR-10`, `SEC-7`, `PRV-2`, `TC-7`, `TC-8`, `TC-10` | Voice STT/TTS (replay, slow 0.75x, pause/resume, speech confirmation, no audio storage) & Grounded AI Chatbot (verified-only RAG, citations, action links, secret/transaction refusal, clarify, unavailable fallback) | `providers/embedding/local_hash.py`, `providers/llm/grounded_extractive.py`, `services/rag_service.py`, `api/v1/chat.py`, `lib/speech.ts`, `VoiceInputButton.tsx`, `/chat` | `test_phase3_chat.py` |
