# Bank Saathi AI — Phase 1 API Contract (`/api/v1`)

All endpoints return JSON. Public content endpoints automatically enforce:
- `status == 'verified'` (`BR-4`)
- `review_due_at IS NULL OR review_due_at >= CURRENT_DATE` (`DR-3`)
- `is_sample == false` when `APP_ENV == 'production'` (`DR-5`)

## Endpoints

| Method | Path | Query Params / Body | Description |
|---|---|---|---|
| `GET` | `/api/v1/health` | — | Service & database health check |
| `GET` | `/api/v1/languages` | — | List active languages (English, Tamil, future additions) |
| `GET` | `/api/v1/services` | `lang=en` | List active services (up to 6 primary home tiles + grouped services) |
| `GET` | `/api/v1/banks` | `q=`, `lang=en` | Search/list banks with `has_verified_procedures` flag (no logos) |
| `GET` | `/api/v1/procedures/{service_slug}` | `bank_id=`, `lang=en`, `customer_type=general` | Resolve verified bank-specific procedure or fall back to verified common guidance with badge & fallback notice |
| `POST` | `/api/v1/feedback` | `{ entity_type?, entity_id?, language_code, feedback_type, message }` | Report wrong/outdated info. Secret/account-like inputs are masked before storage (`SEC-6`) |
| `POST` | `/api/v1/chat` | — | *Reserved for Phase 3* (returns 501 notice guiding user to structured guides) |
| `POST/PUT` | `/api/v1/admin/content` | — | *Reserved for Phase 2* (RBAC protected) |
