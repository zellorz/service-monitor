from datetime import datetime
from typing import Annotated, Self

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    HttpUrl,
    model_validator,
)

from service_monitor.core.url_safety import is_public_host
from service_monitor.schemas.check import CheckRead


def add_default_scheme(value: object) -> object:
    """Accept "example.com" as shorthand for "https://example.com"."""
    if isinstance(value, str) and "://" not in value:
        return f"https://{value.strip()}"
    return value


def check_public_url(url: HttpUrl) -> HttpUrl:
    if not is_public_host(url.host or ""):
        raise ValueError("URL must point to a public address")
    return url


PublicHttpUrl = Annotated[
    HttpUrl, BeforeValidator(add_default_scheme), AfterValidator(check_public_url)
]


class ServiceBase(BaseModel):
    """Fields shared by create and read."""

    name: str = Field(min_length=1, max_length=100)
    url: PublicHttpUrl  # Pydantic validates it as an http(s) URL
    interval_minutes: int = Field(default=5, ge=1, le=1440)  # between 1 min and 1 day
    is_active: bool = True


class ServiceCreate(ServiceBase):
    """Payload sent by the client to create a service."""

    # Optional when creating: if missing, it is taken from the website's domain
    name: str | None = Field(default=None, max_length=100)

    @model_validator(mode="after")
    def default_name_from_domain(self) -> Self:
        if not self.name or not self.name.strip():
            self.name = (self.url.host or "").removeprefix("www.")
        return self


class ServiceUpdate(BaseModel):
    """Payload sent by the client to update a service; all fields optional."""

    name: str | None = Field(default=None, min_length=1, max_length=100)
    url: PublicHttpUrl | None = None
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
