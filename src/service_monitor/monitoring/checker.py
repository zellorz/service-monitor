import time

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from service_monitor.models import Check, Service
from service_monitor.monitoring.alerts import notify_if_state_changed

TIMEOUT_SECONDS = 10

# The server answered but refuses automated requests (bot protection, login, rate limit).
# For "is my site working?" that still means the site is up.
BLOCKED_BUT_ALIVE = {401, 403, 429}


def is_up_status(status_code: int) -> bool:
    return status_code < 400 or status_code in BLOCKED_BUT_ALIVE


def run_check(db: Session, service: Service) -> Check:
    """Request the service URL and store the result as a Check."""
    previous_is_up = db.scalar(
        select(Check.is_up)
        .where(Check.service_id == service.id)
        .order_by(Check.checked_at.desc())
        .limit(1)
    )
    start = time.perf_counter()
    try:
        # Stream the response: we read the status code and never download the body,
        # so a link to a huge file can't eat the server's memory or bandwidth
        with httpx.stream(
            "GET", service.url, timeout=TIMEOUT_SECONDS, follow_redirects=True
        ) as response:
            check = Check(
                service_id=service.id,
                is_up=is_up_status(response.status_code),  # see is_up_status for what counts as up
                status_code=response.status_code,
                response_time_ms=int((time.perf_counter() - start) * 1000),
            )
    except httpx.HTTPError as exc:  # no response: DNS, timeout, connection refused...
        check = Check(
            service_id=service.id,
            is_up=False,
            error=f"{type(exc).__name__}: {exc}"[:500],
        )

    db.add(check)
    db.commit()
    db.refresh(check)
    notify_if_state_changed(service, previous_is_up, check)
    return check
