import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from service_monitor.api.routes import auth, health, services, users
from service_monitor.core.config import settings
from service_monitor.core.db import SessionLocal
from service_monitor.demo import ensure_demo_account
from service_monitor.monitoring.scheduler import scheduler

logging.basicConfig(level=logging.INFO, format="%(levelname)s:     %(name)s - %(message)s")
logging.getLogger("httpx").setLevel(logging.WARNING)  # its INFO logs include URLs with the token


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    if settings.scheduler_enabled:
        scheduler.start()  # on API startup
    if settings.demo_enabled:
        with SessionLocal() as db:
            ensure_demo_account(db)
    yield  # the API serves requests here
    if scheduler.running:
        scheduler.shutdown()  # on API shutdown


app = FastAPI(title=settings.app_name, version="0.1.0", lifespan=lifespan)
app.include_router(health.router)
app.include_router(services.router)
app.include_router(auth.router)
app.include_router(users.router)
