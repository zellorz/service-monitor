from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, computed_field

from service_monitor.demo import is_demo_user


class UserCreate(BaseModel):
    email: EmailStr  # validated as a real email format
    password: str = Field(min_length=8, max_length=128)


class UserRead(BaseModel):
    """User as returned by the API: never includes the password hash."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    email: EmailStr
    role: str
    created_at: datetime

    @computed_field
    @property
    def is_demo(self) -> bool:
        return is_demo_user(self)


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class UserAdminRead(UserRead):
    """What the admin panel shows for each user."""

    service_count: int
