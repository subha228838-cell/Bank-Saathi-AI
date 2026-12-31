"""Initial schema covering all SRS Section 6.1 entities and pgvector index.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-28
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa

from app.core.config import get_settings
from app.core.database import Base
from app import models  # noqa: F401

revision: str = "0001_initial_schema"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    use_pgvector = get_settings().use_pgvector
    if bind.dialect.name == "postgresql" and use_pgvector:
        op.execute(sa.text("CREATE EXTENSION IF NOT EXISTS vector"))

    Base.metadata.create_all(bind=bind)

    if bind.dialect.name == "postgresql" and use_pgvector:
        op.execute(
            sa.text(
                "CREATE INDEX IF NOT EXISTS ix_content_chunks_embedding_hnsw "
                "ON content_chunks USING hnsw (embedding vector_cosine_ops)"
            )
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute(sa.text("DROP INDEX IF EXISTS ix_content_chunks_embedding_hnsw"))
    Base.metadata.drop_all(bind=bind)
