import logging

import httpx

from service_monitor.core.config import settings
from service_monitor.models import Check, Role, Service

logger = logging.getLogger(__name__)


def send_telegram(text: str) -> None:
    """Send a message to every configured chat.

    If Telegram is not configured, only log it.
    """
    chat_ids = settings.telegram_chat_id_list
    if not settings.telegram_bot_token or not chat_ids:
        logger.info("Telegram not configured, alert skipped: %s", text)
        return

    url = f"https://api.telegram.org/bot{settings.telegram_bot_token}/sendMessage"
    for chat_id in chat_ids:
        try:
            response = httpx.post(url, json={"chat_id": chat_id, "text": text}, timeout=10)
            response.raise_for_status()
        except httpx.HTTPStatusError as exc:
            logger.error(
                "Telegram alert to %s failed: %s %s",
                chat_id,
                exc.response.status_code,
                exc.response.text[:200],
            )
        except httpx.HTTPError as exc:
            logger.error("Telegram alert to %s failed: %s", chat_id, type(exc).__name__)


def notify_if_state_changed(service: Service, previous_is_up: bool | None, check: Check) -> None:
    """Send an alert only when the state changes (UP→DOWN or DOWN→UP)."""
    if service.owner.role != Role.ADMIN:
        return  # only the admin's services send alerts, for now
    if previous_is_up == check.is_up:
        return  # same state as before: nothing new to report
    if previous_is_up is None and check.is_up:
        return  # first check and it's up: not news either

    if check.is_up:
        text = f"✅ {service.name} is back up ({check.response_time_ms} ms)"
    else:
        reason = check.error or f"HTTP {check.status_code}"
        text = f"🔴 {service.name} is DOWN\n{service.url}\n{reason}"
    send_telegram(text)
