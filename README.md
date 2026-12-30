# Bank Saathi AI — Phase 1 (Core Guidance)

A multilingual, mobile-first banking assistance website built for elderly users, people with limited literacy, students, first-time visitors, and general customers.

> **Independent Service Notice:** Bank Saathi AI is not connected to any bank's core systems, never performs transactions, and never asks for OTP, PIN, CVV, passwords, Aadhaar, or real account numbers.  
> **SAMPLE Data Notice:** All Phase 1 development seed content is marked `SAMPLE` (`is_sample = true`) and is strictly excluded when `APP_ENV=production`.

## Build Phases
- **Phase 1 (Current):** Common Account Opening & KYC guidance, document checklists with missing-document recovery, before-bank summary, offline-capable device-only progress tracker, Safety & Help, feedback reporting, and full Tamil (`ta`) & English (`en`) UI/content.
- **Phase 2 (Pending approval):** Remaining services, field-by-field form guide, inside-bank mode, show-to-staff card, staff-instruction explainer, and RBAC Admin Panel.
- **Phase 3 (Pending approval):** Voice (STT/TTS with slow playback & replay) and grounded AI chatbot (verified-only pgvector RAG).
- **Phase 4 (Pending approval):** Verified bank-specific details, additional Indian languages, and release hardening.

## Quick Setup (Phase 1)

### 1. Database (PostgreSQL 16 + pgvector)
```bash
docker compose up -d
```
*(Or point `DATABASE_URL` in `backend/.env` to a hosted PostgreSQL + pgvector instance. For quick local testing without Postgres, `DATABASE_URL=sqlite:///./banksaathi_dev.db` is supported via portable SQLAlchemy types.)*

### 2. Backend (Python FastAPI)
```bash
cd backend
python -m venv .venv
.venv\Scripts\activate      # Windows PowerShell
pip install -r requirements.txt
copy ..\.env.example .env   # Adjust DATABASE_URL if needed
alembic upgrade head
python -m app.seeds.seed_phase1
uvicorn app.main:app --reload --port 8000
```

Run backend tests:
```bash
cd backend
.venv\Scripts\pytest -v
```

### 3. Frontend (Next.js + TypeScript + Tailwind CSS)
Requires **Node.js 20 LTS+**:
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:3000`.
