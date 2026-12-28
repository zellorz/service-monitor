from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from service_monitor.api.deps import CurrentUser, DbSession, WritableUser
from service_monitor.core.config import settings
from service_monitor.models import Check, Role, Service, User
from service_monitor.monitoring.checker import run_check
from service_monitor.schemas.check import CheckRead
from service_monitor.schemas.service import (
    ServiceCreate,
    ServiceRead,
    ServiceUpdate,
    ServiceWithStatus,
)

router = APIRouter(prefix="/services", tags=["services"])


def get_service_or_404(db: Session, service_id: int, user: User) -> Service:
    """Return the service if it exists and the user may access it.

    Services owned by someone else get a 404, not a 403, so users cannot
    discover which ids exist.
    """
    service = db.get(Service, service_id)  # lookup by primary key
    if service is None or (user.role != Role.ADMIN and service.owner_id != user.id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Service not found")
    return service


def get_last_check(db: Session, service_id: int) -> Check | None:
    return db.scalar(
        select(Check)
        .where(Check.service_id == service_id)
        .order_by(Check.checked_at.desc())
        .limit(1)
    )


def check_user_interval(interval_minutes: int | None, user: User) -> None:
    """Regular users cannot check more often than the configured minimum."""
    minimum = settings.min_user_interval_minutes
    if interval_minutes is not None and user.role != Role.ADMIN and interval_minutes < minimum:
        raise HTTPException(
            status_code=422,
            detail=f"Free accounts can't check more often than every {minimum} minutes",
        )


def run_immediate_check(db: Session, service: Service) -> Check:
    """Check a service right away (on creation or when its URL changes).

    A separate name so tests can replace it.
    """
    return run_check(db, service)


@router.get("")
def list_services(db: DbSession, user: CurrentUser) -> list[ServiceWithStatus]:
    """Admins see every service; other users see only their own."""
    stmt = select(Service).order_by(Service.id)
    if user.role != Role.ADMIN:
        stmt = stmt.where(Service.owner_id == user.id)
    services = db.scalars(stmt).all()
    result = []
    for service in services:
        item = ServiceWithStatus.model_validate(service)
        last_check = get_last_check(db, service.id)
        item.last_check = CheckRead.model_validate(last_check) if last_check else None
        result.append(item)
    return result


@router.post("", status_code=status.HTTP_201_CREATED)
def create_service(payload: ServiceCreate, db: DbSession, user: WritableUser) -> ServiceWithStatus:
    if user.role != Role.ADMIN:
        owned = db.scalar(
            select(func.count()).select_from(Service).where(Service.owner_id == user.id)
        )
        if owned >= settings.max_services_per_user:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Free accounts can have up to {settings.max_services_per_user} services",
            )
    check_user_interval(payload.interval_minutes, user)
    service = Service(**payload.model_dump(mode="json"), owner_id=user.id)  # schema -> model
    db.add(service)  # stage for insert
    db.commit()  # write to Postgres
    db.refresh(service)  # reload id and created_at
    # First check right away, so the user sees the status without waiting for the scheduler
    check = run_immediate_check(db, service)
    item = ServiceWithStatus.model_validate(service)
    item.last_check = CheckRead.model_validate(check)
    return item


@router.get("/{service_id}")
def get_service(service_id: int, db: DbSession, user: CurrentUser) -> ServiceRead:
    return get_service_or_404(db, service_id, user)


@router.patch("/{service_id}")
def update_service(
    service_id: int, payload: ServiceUpdate, db: DbSession, user: WritableUser
) -> ServiceWithStatus:
    service = get_service_or_404(db, service_id, user)
    check_user_interval(payload.interval_minutes, user)
    changes = payload.model_dump(mode="json", exclude_unset=True)  # only fields sent by the client
    url_changed = "url" in changes and changes["url"] != service.url
    for field, value in changes.items():
        setattr(service, field, value)
    db.commit()
    db.refresh(service)
    if url_changed:
        # The last status belonged to the old address: check the new one right away
        run_immediate_check(db, service)
    item = ServiceWithStatus.model_validate(service)
    last_check = get_last_check(db, service.id)
    item.last_check = CheckRead.model_validate(last_check) if last_check else None
    return item


@router.delete("/{service_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_service(service_id: int, db: DbSession, user: WritableUser) -> None:
    service = get_service_or_404(db, service_id, user)
    db.delete(service)
    db.commit()


@router.post("/{service_id}/check", status_code=status.HTTP_201_CREATED)
def check_service_now(service_id: int, db: DbSession, user: WritableUser) -> CheckRead:
    """Run an immediate check for a service."""
    service = get_service_or_404(db, service_id, user)
    return run_check(db, service)


@router.get("/{service_id}/checks")
def list_checks(
    service_id: int,
    db: DbSession,
    user: CurrentUser,
    limit: Annotated[int, Query(ge=1, le=500)] = 50,
) -> list[CheckRead]:
    """Check history, newest first."""
    get_service_or_404(db, service_id, user)
    stmt = (
        select(Check)
        .where(Check.service_id == service_id)
        .order_by(Check.checked_at.desc())
        .limit(limit)
    )
    return db.scalars(stmt).all()
