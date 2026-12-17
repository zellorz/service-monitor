import pytest

from service_monitor.core.config import settings


def test_user_cannot_check_more_often_than_minimum(user_client):
    response = user_client.post(
        "/services", json={"name": "Fast", "url": "https://example.com", "interval_minutes": 1}
    )
    assert response.status_code == 422


def test_admin_can_use_any_interval(admin_client):
    response = admin_client.post(
        "/services", json={"name": "Fast", "url": "https://example.com", "interval_minutes": 1}
    )
    assert response.status_code == 201


def test_user_cannot_lower_interval_when_editing(user_client):
    created = user_client.post("/services", json={"name": "Mine", "url": "https://example.com"})

    response = user_client.patch(f"/services/{created.json()['id']}", json={"interval_minutes": 1})

    assert response.status_code == 422


def test_user_service_limit(user_client, monkeypatch):
    monkeypatch.setattr(settings, "max_services_per_user", 2)
    for i in range(2):
        response = user_client.post(
            "/services", json={"name": f"Site {i}", "url": "https://example.com"}
        )
        assert response.status_code == 201

    response = user_client.post(
        "/services", json={"name": "One too many", "url": "https://example.com"}
    )

    assert response.status_code == 403


@pytest.mark.parametrize(
    "url",
    [
        "http://localhost:8000",
        "http://127.0.0.1",
        "http://10.0.0.5",
        "http://192.168.1.1",
        "http://169.254.169.254/latest/meta-data",
        "http://[::1]/",
        "http://db:5432",
        "http://api:8000/health",
    ],
)
def test_internal_urls_are_rejected(admin_client, url):
    response = admin_client.post("/services", json={"name": "Internal", "url": url})
    assert response.status_code == 422
