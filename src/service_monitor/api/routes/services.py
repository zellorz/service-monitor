from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from service_monitor.api.deps import AdminUser, CurrentUser, DbSession
from service_monitor.models import Check, Service
from service_monitor.monitoring.checker import run_check
from service_monitor.schemas.check import CheckRead
from service_monitor.schemas.service import (
    ServiceCreate,
    ServiceRead,
    ServiceUpdate,
    ServiceWithStatus,
)

router = APIRouter(prefix="/services", tags=["services"])


def get_service_or_404(db: Session, service_id: int) -> Service:
    service = db.get(Service, service_id)  # lookup by primary key
    if service is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Service not found")
    return service


def get_last_check(db: Session, service_id: int) -> Check | None:
    return db.scalar(
        select(Check)
        .where(Check.service_id == service_id)
        .order_by(Check.checked_at.desc())
        .limit(1)
    )


@router.get("")
def list_services(db: DbSession, _: CurrentUser) -> list[ServiceWithStatus]:
    services = db.scalars(select(Service).order_by(Service.id)).all()
    result = []
    for service in services:
        item = ServiceWithStatus.model_validate(service)
        last_check = get_last_check(db, service.id)
        item.last_check = CheckRead.model_validate(last_check) if last_check else None
        result.append(item)
    return result


@router.post("", status_code=status.HTTP_201_CREATED)
def create_service(payload: ServiceCreate, db: DbSession, admin: AdminUser) -> ServiceRead:
    service = Service(**payload.model_dump(mode="json"), owner_id=admin.id)  # schema -> model
    db.add(service)  # stage for insert
    db.commit()  # write to Postgres
    db.refresh(service)  # reload id and created_at
    return service


@router.get("/{service_id}")
def get_service(service_id: int, db: DbSession, _: CurrentUser) -> ServiceRead:
    return get_service_or_404(db, service_id)


@router.patch("/{service_id}")
def update_service(
    service_id: int, payload: ServiceUpdate, db: DbSession, _: AdminUser
) -> ServiceRead:
    service = get_service_or_404(db, service_id)
    changes = payload.model_dump(mode="json", exclude_unset=True)  # only fields sent by the client
    for field, value in changes.items():
        setattr(service, field, value)
    db.commit()
    db.refresh(service)
    return service


@router.delete("/{service_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_service(service_id: int, db: DbSession, _: AdminUser) -> None:
    service = get_service_or_404(db, service_id)
    db.delete(service)
    db.commit()


@router.post("/{service_id}/check", status_code=status.HTTP_201_CREATED)
def check_service_now(service_id: int, db: DbSession, _: AdminUser) -> CheckRead:
    """Run an immediate check for a service."""
    service = get_service_or_404(db, service_id)
    return run_check(db, service)


@router.get("/{service_id}/checks")
def list_checks(
    service_id: int,
    db: DbSession,
    _: CurrentUser,
    limit: Annotated[int, Query(ge=1, le=500)] = 50,
) -> list[CheckRead]:
    """Check history, newest first."""
    get_service_or_404(db, service_id)
    stmt = (
        select(Check)
        .where(Check.service_id == service_id)
        .order_by(Check.checked_at.desc())
        .limit(limit)
    )
    return db.scalars(stmt).all()
