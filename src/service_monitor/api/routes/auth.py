from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select

from service_monitor.api.deps import CurrentUser, DbSession
from service_monitor.core.config import settings
from service_monitor.core.security import create_access_token, hash_password, verify_password
from service_monitor.demo import ensure_demo_account
from service_monitor.models import User
from service_monitor.schemas.user import Token, UserCreate, UserRead

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(payload: UserCreate, db: DbSession) -> UserRead:
    if not settings.registration_enabled:
        raise HTTPException(status_code=403, detail="Registration is disabled")
    if db.scalar(select(User).where(User.email == payload.email)) is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already registered")
    user = User(email=payload.email, hashed_password=hash_password(payload.password))
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@router.post("/login")
def login(form: Annotated[OAuth2PasswordRequestForm, Depends()], db: DbSession) -> Token:
    """Exchange email (as "username") and password for an access token."""
    user = db.scalar(select(User).where(User.email == form.username))
    if user is None or not verify_password(form.password, user.hashed_password):
        # Same message for both cases: don't reveal which emails exist
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Incorrect email or password"
        )
    return Token(access_token=create_access_token(user.id))


@router.get("/me")
def read_me(user: CurrentUser) -> UserRead:
    return user


@router.post("/demo")
def demo_login(db: DbSession) -> Token:
    """Log in to the shared, read-only demo account (no password needed)."""
    if not settings.demo_enabled:
        raise HTTPException(status_code=404, detail="The demo is not available")
    user = ensure_demo_account(db)
    return Token(access_token=create_access_token(user.id))
