import time

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from service_monitor.models import Check, Service
from service_monitor.monitoring.alerts import notify_if_state_changed

TIMEOUT_SECONDS = 10


def run_check(db: Session, service: Service) -> Check:
    """Visita la URL del servicio y guarda el resultado como un Check."""
    previous_is_up = db.scalar(
        select(Check.is_up)
        .where(Check.service_id == service.id)
        .order_by(Check.checked_at.desc())
        .limit(1)
    )
    start = time.perf_counter()
    try:
        response = httpx.get(service.url, timeout=TIMEOUT_SECONDS, follow_redirects=True)
        check = Check(
            service_id=service.id,
            is_up=response.is_success,  # True si el código es 2xx
            status_code=response.status_code,
            response_time_ms=int((time.perf_counter() - start) * 1000),
        )
    except httpx.HTTPError as exc:  # no respondió: DNS, timeout, conexión rechazada...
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