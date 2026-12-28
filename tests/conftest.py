import os

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

# Must run before the app is imported: env vars take priority over .env
os.environ["POSTGRES_DB"] = "monitor_test"
os.environ["SCHEDULER_ENABLED"] = "false"
os.environ["TELEGRAM_BOT_TOKEN"] = ""
os.environ["TELEGRAM_CHAT_IDS"] = ""
os.environ["JWT_SECRET_KEY"] = "test-secret-key-only-for-tests-not-for-production"


@pytest.fixture(scope="session", autouse=True)
def create_tables():
    """Create all tables once per test run and drop them at the end."""
    import service_monitor.models  # noqa: F401
    from service_monitor.core.db import Base, engine

    # Safety net: never drop tables outside the test database
    if engine.url.database != "monitor_test":
        raise RuntimeError(f"Refusing to run tests against database {engine.url.database!r}")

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
def owner(db):
    from service_monitor.models import User

    user = User(email="owner@example.com", hashed_password="not-a-real-hash")
    db.add(user)
    db.commit()
    return user


@pytest.fixture
def client(db):
    """API client whose endpoints use the test session (not logged in)."""
    from service_monitor.core.db import get_db
    from service_monitor.main import app

    app.dependency_overrides[get_db] = lambda: db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def _login_as(client, db, email: str, role: str):
    """Create a user in the test database and attach its token to the client."""
    from service_monitor.core.security import create_access_token, hash_password
    from service_monitor.models import User

    user = User(email=email, hashed_password=hash_password("password123"), role=role)
    db.add(user)
    db.commit()
    client.headers["Authorization"] = f"Bearer {create_access_token(user.id)}"
    return client


@pytest.fixture
def admin_client(client, db):
    """API client logged in as an admin."""
    return _login_as(client, db, "admin@example.com", "admin")


@pytest.fixture
def user_client(client, db):
    """API client logged in as a regular user."""
    return _login_as(client, db, "user@example.com", "user")


@pytest.fixture(autouse=True)
def fake_first_check(monkeypatch):
    """Creating a service runs a real HTTP check; keep the tests off the network."""
    from service_monitor.api.routes import services
    from service_monitor.models import Check

    def fake(db, service):
        check = Check(service_id=service.id, is_up=True, status_code=200, response_time_ms=1)
        db.add(check)
        db.commit()
        db.refresh(check)
        return check

    monkeypatch.setattr(services, "run_immediate_check", fake)
