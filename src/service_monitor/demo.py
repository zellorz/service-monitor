import secrets

from sqlalchemy import select
from sqlalchemy.orm import Session

from service_monitor.core.config import settings
from service_monitor.core.security import hash_password
from service_monitor.models import Service, User

DEMO_SERVICES = [
    ("Wikipedia", "https://www.wikipedia.org/"),
    ("GitHub", "https://github.com/"),
    ("Flaky example", "https://httpbin.org/status/200,200,200,503"),  # down 1 in 4 checks
    ("Broken example", "https://httpbin.org/status/500"),  # always down
]


def is_demo_user(user: User) -> bool:
    return settings.demo_enabled and user.email == settings.demo_email


def ensure_demo_account(db: Session) -> User:
    """Return the demo user, creating it with sample services the first time."""
    user = db.scalar(select(User).where(User.email == settings.demo_email))
    if user is not None:
        return user

    # A random password nobody knows: the demo is only reachable through /auth/demo
    user = User(email=settings.demo_email, hashed_password=hash_password(secrets.token_urlsafe(32)))
    db.add(user)
    db.flush()  # get the user's id before creating its services
    for name, url in DEMO_SERVICES:
        db.add(Service(name=name, url=url, owner_id=user.id))
    db.commit()
    db.refresh(user)
    return user
