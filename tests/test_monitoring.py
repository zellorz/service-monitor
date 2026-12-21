import httpx
import pytest
import respx

from service_monitor.models import Check, Role, Service, User
from service_monitor.monitoring import alerts
from service_monitor.monitoring.checker import is_up_status, run_check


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
    service = Service(
        name="Example",
        url="https://example.com/",
        owner=User(email="admin@example.com", hashed_password="x", role=Role.ADMIN),
    )
    check = Check(is_up=current, status_code=200 if current else 500, response_time_ms=100)

    alerts.notify_if_state_changed(service, previous, check)

    assert len(sent) == expected_alerts


def test_no_alert_for_non_admin_services(monkeypatch):
    sent = []
    monkeypatch.setattr(alerts, "send_telegram", sent.append)
    service = Service(
        name="Friend's site",
        url="https://example.com/",
        owner=User(email="friend@example.com", hashed_password="x", role=Role.USER),
    )
    check = Check(is_up=False, status_code=500)

    alerts.notify_if_state_changed(service, previous_is_up=True, check=check)

    assert sent == []


# --- Integration tests: run_check with a fake HTTP server and the test database ---


@pytest.fixture
def service(db):
    admin = User(email="admin-owner@example.com", hashed_password="x", role=Role.ADMIN)
    service = Service(name="Example", url="https://example.com/", owner=admin)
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


@pytest.mark.parametrize(
    ("status_code", "expected"),
    [
        (200, True),
        (301, True),
        (403, True),  # bot protection: the server is alive
        (429, True),  # rate limited: the server is alive
        (404, False),  # wrong address
        (500, False),
        (503, False),
    ],
)
def test_is_up_status(status_code, expected):
    assert is_up_status(status_code) is expected
