from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, HttpUrl

from service_monitor.schemas.check import CheckRead


class ServiceBase(BaseModel):
    """Fields shared by create and read."""

    name: str = Field(min_length=1, max_length=100)
    url: HttpUrl  # Pydantic validates it as an http(s) URL
    interval_minutes: int = Field(default=5, ge=1, le=1440)  # between 1 min and 1 day
    is_active: bool = True


class ServiceCreate(ServiceBase):
    """Payload sent by the client to create a service."""


class ServiceUpdate(BaseModel):
    """Payload sent by the client to update a service; all fields optional."""

    name: str | None = Field(default=None, min_length=1, max_length=100)
    url: HttpUrl | None = None
    interval_minutes: int | None = Field(default=None, ge=1, le=1440)
    is_active: bool | None = None


class ServiceRead(ServiceBase):
    """Service as returned by the API."""

    model_config = ConfigDict(from_attributes=True)  # allows building it from a SQLAlchemy model

    id: int
    created_at: datetime
    owner_email: str


class ServiceWithStatus(ServiceRead):
    """Service plus its most recent check, for the dashboard."""

    last_check: CheckRead | None = None
