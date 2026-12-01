import os

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

# Must run before the app is imported: env vars take priority over .env
os.environ["POSTGRES_DB"] = "monitor_test"
os.environ["SCHEDULER_ENABLED"] = "false"
os.environ["TELEGRAM_BOT_TOKEN"] = ""
os.environ["TELEGRAM_CHAT_IDS"] = ""
os.environ["JWT_SECRET_KEY"] = "test-secret"


@pytest.fixture(scope="session", autouse=True)
def create_tables():
    """Create all tables once per test run and drop them at the end."""
    import service_monitor.models  # noqa: F401
    from service_monitor.core.db import Base, engine

    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    yield
    Base.metadata.drop_all(engine)


@pytest.fixture
def db():
    """A session inside a transaction that is rolled back after each test."""
    from service_monitor.core.db import engine

    connection = engine.connect()
    transaction = connection.begin()
    session = Session(bind=connection, join_transaction_mode="create_savepoint")
    yield session
    session.close()
    transaction.rollback()
    connection.close()


@pytest.fixture
def client(db):
    """API client whose endpoints use the test session."""
    from service_monitor.core.db import get_db
    from service_monitor.main import app

    app.dependency_overrides[get_db] = lambda: db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
