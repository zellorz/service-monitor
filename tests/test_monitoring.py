import httpx
import pytest
import respx

from service_monitor.models import Check, Service
from service_monitor.monitoring import alerts
from service_monitor.monitoring.checker import run_check


@pytest.fixture
def sent(monkeypatch):
    """Replace send_telegram with a fake that just records the messages."""
    messages = []
    monkeypatch.setattr(alerts, "send_telegram", messages.append)
    return messages


# --- Unit tests: alert logic, no database or network ---


@pytest.mark.parametrize(
    ("previous", "current", "expected_alerts"),
    [
        (None, True, 0),  # first check and up: not news
        (None, False, 1),  # first check and down: alert
        (True, True, 0),  # still up
        (False, False, 0),  # still down: no repeated alert
        (True, False, 1),  # went down
        (False, True, 1),  # recovered
    ],
)
def test_alerts_only_on_state_change(sent, previous, current, expected_alerts):
    service = Service(name="Example", url="https://example.com/")
    check = Check(is_up=current, status_code=200 if current else 500, response_time_ms=100)

    alerts.notify_if_state_changed(service, previous, check)

    assert len(sent) == expected_alerts


# --- Integration tests: run_check with a fake HTTP server and the test database ---


@pytest.fixture
def service(db, owner):
    service = Service(name="Example", url="https://example.com/", owner_id=owner.id)
    db.add(service)
    db.commit()
    return service


@respx.mock
def test_run_check_records_up(db, service, sent):
    respx.get("https://example.com/").mock(return_value=httpx.Response(200))

    check = run_check(db, service)

    assert check.is_up is True
    assert check.status_code == 200
    assert sent == []  # first check and up: no alert


@respx.mock
def test_run_check_records_server_error(db, service, sent):
    respx.get("https://example.com/").mock(return_value=httpx.Response(500))

    check = run_check(db, service)

    assert check.is_up is False
    assert check.status_code == 500
    assert len(sent) == 1


@respx.mock
def test_run_check_records_connection_error(db, service, sent):
    respx.get("https://example.com/").mock(side_effect=httpx.ConnectError("boom"))

    check = run_check(db, service)

    assert check.is_up is False
    assert check.status_code is None
    assert "ConnectError" in check.error
