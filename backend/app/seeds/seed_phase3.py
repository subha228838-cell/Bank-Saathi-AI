"""Idempotent Phase 3 seed loader: extends Phase 1 & 2 and builds verified RAG chunks.

Run from backend/:
    python -m app.seeds.seed_phase3
"""

from __future__ import annotations

from app.core.database import Base, SessionLocal, engine
from app.seeds.seed_phase2 import seed_dev_admin_users, seed_phase2_data
from app.services.rag_service import rebuild_verified_chunks


def main() -> None:
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        seed_phase2_data(db)
        seed_dev_admin_users(db)
        chunk_count = rebuild_verified_chunks(db)
    print(f"Phase 3 seed complete. Indexed {chunk_count} verified content_chunks (EN + TA).")


if __name__ == "__main__":
    main()
