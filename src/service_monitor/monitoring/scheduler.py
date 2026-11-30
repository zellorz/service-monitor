import logging
from datetime import UTC, datetime, timedelta

from apscheduler.schedulers.background import BackgroundScheduler
from sqlalchemy import func, select

from service_monitor.core.db import SessionLocal
from service_monitor.models import Check, Service
from service_monitor.monitoring.checker import run_check

logger = logging.getLogger(__name__)

TICK_SECONDS = 60
MARGIN = timedelta(seconds=10)  # slack so a tick isn't skipped by a few seconds


def check_due_services() -> None:
    """Check active services whose interval has elapsed since their last check."""
    now = datetime.now(UTC)
    with SessionLocal() as db:  # no HTTP request here, so open the session manually
        services = db.scalars(select(Service).where(Service.is_active)).all()
        for service in services:
            last_check = db.scalar(
                select(func.max(Check.checked_at)).where(Check.service_id == service.id)
            )
            interval = timedelta(minutes=service.interval_minutes)
            if last_check is None or now - last_check >= interval - MARGIN:
                check = run_check(db, service)
                logger.info("%s: %s", service.name, "UP" if check.is_up else "DOWN")


scheduler = BackgroundScheduler(timezone="UTC")
scheduler.add_job(
    check_due_services,
    "interval",
    seconds=TICK_SECONDS,
    next_run_time=datetime.now(UTC),  # first tick on startup, without waiting a minute
    misfire_grace_time=30,  # allow up to 30 s of delay instead of skipping the tick
    max_instances=1,  # a slow tick never overlaps the next one
    coalesce=True,  # if missed ticks pile up, run only one
)
