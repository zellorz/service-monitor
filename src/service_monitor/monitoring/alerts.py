import logging

import httpx

from service_monitor.core.config import settings
from service_monitor.models import Check, Service

logger = logging.getLogger(__name__)


def send_telegram(text: str) -> None:
    """Envía un mensaje al chat configurado. Si Telegram no está configurado, solo lo registra."""
    if not settings.telegram_bot_token or not settings.telegram_chat_id:
        logger.info("Telegram not configured, alert skipped: %s", text)
        return

    url = f"https://api.telegram.org/bot{settings.telegram_bot_token}/sendMessage"
    try:
        response = httpx.post(
            url, json={"chat_id": settings.telegram_chat_id, "text": text}, timeout=10
        )
        response.raise_for_status()  # convierte un 4xx/5xx de Telegram en excepción
    except httpx.HTTPStatusError as exc:
        # Telegram respondió con error: mostramos su código y su explicación (no llevan el token)
        logger.error(
            "Telegram alert failed: %s %s", exc.response.status_code, exc.response.text[:200]
        )
    except httpx.HTTPError as exc:
        # No hubo respuesta (sin conexión, timeout...): solo el tipo de error
        logger.error("Telegram alert failed: %s", type(exc).__name__)


def notify_if_state_changed(service: Service, previous_is_up: bool | None, check: Check) -> None:
    """Avisa solo cuando el estado cambia (UP→DOWN o DOWN→UP)."""
    if previous_is_up == check.is_up:
        return  # mismo estado que antes: nada nuevo que contar
    if previous_is_up is None and check.is_up:
        return  # primera comprobación y funciona: tampoco es noticia

    if check.is_up:
        text = f"✅ {service.name} is back up ({check.response_time_ms} ms)"
    else:
        reason = check.error or f"HTTP {check.status_code}"
        text = f"🔴 {service.name} is DOWN\n{service.url}\n{reason}"
    send_telegram(text)