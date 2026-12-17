from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select

from service_monitor.api.deps import AdminUser, DbSession
from service_monitor.models import Service, User
from service_monitor.schemas.user import UserAdminRead, UserRead

router = APIRouter(prefix="/users", tags=["users"])


@router.get("")
def list_users(db: DbSession, _: AdminUser) -> list[UserAdminRead]:
    """Every user with the number of services they own."""
    stmt = (
        select(User, func.count(Service.id))
        .outerjoin(Service, Service.owner_id == User.id)  # keep users with no services
        .group_by(User.id)
        .order_by(User.id)
    )
    return [
        UserAdminRead(**UserRead.model_validate(user).model_dump(), service_count=count)
        for user, count in db.execute(stmt)
    ]


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(user_id: int, db: DbSession, admin: AdminUser) -> None:
    """Delete a user. Their services and checks go with them (ON DELETE CASCADE)."""
    if user_id == admin.id:
        raise HTTPException(status_code=400, detail="You cannot delete your own account")
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="User not found")
    db.delete(user)
    db.commit()
