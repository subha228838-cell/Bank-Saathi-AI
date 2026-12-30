from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.auth import rate_limiter
from app.core.database import Base, get_db
from app.main import app
from app.seeds.seed_phase4 import seed_phase4_data
from app.seeds.seed_phase2 import seed_dev_admin_users
from app.services.rag_service import rebuild_verified_chunks

TEST_PASSWORDS = {
    "editor": "TestEditor-Pass!1",
    "reviewer": "TestReviewer-Pass!2",
    "language_reviewer": "TestLangRev-Pass!3",
    "admin": "TestAdmin-Pass!4",
}


@pytest.fixture()
def db_session() -> Generator[Session, None, None]:
    rate_limiter.reset()
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        future=True,
    )

    @event.listens_for(engine, "connect")
    def _enable_fks(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(
        bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
    )
    session = TestingSession()
    seed_phase4_data(session)
    seed_dev_admin_users(session, passwords=TEST_PASSWORDS)
    rebuild_verified_chunks(session)
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


@pytest.fixture()
def client(db_session: Session) -> Generator[TestClient, None, None]:
    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
