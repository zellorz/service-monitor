from typing import Annotated

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from service_monitor.core.db import get_db
from service_monitor.core.security import decode_access_token
from service_monitor.demo import is_demo_user
from service_monitor.models import Role, User

DbSession = Annotated[Session, Depends(get_db)]

# Reads the "Authorization: Bearer <token>" header; tokenUrl tells Swagger where to log in
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth/login")


def get_current_user(token: Annotated[str, Depends(oauth2_scheme)], db: DbSession) -> User:
    user_id = decode_access_token(token)
    user = db.get(User, user_id) if user_id is not None else None
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


def require_admin(user: Annotated[User, Depends(get_current_user)]) -> User:
    if user.role != Role.ADMIN:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin only")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]
AdminUser = Annotated[User, Depends(require_admin)]


def require_writable_user(user: CurrentUser) -> User:
    """Any logged-in user except the shared demo account."""
    if is_demo_user(user):
        raise HTTPException(
            status_code=403, detail="The demo is read-only. Register to monitor your own sites."
        )
    return user


WritableUser = Annotated[User, Depends(require_writable_user)]
