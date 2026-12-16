import pytest

from service_monitor.models import Service


@pytest.fixture
def other_service(db, owner):
    """A service that belongs to someone other than the logged-in test users."""
    service = Service(name="Not yours", url="https://example.org/", owner_id=owner.id)
    db.add(service)
    db.commit()
    db.refresh(service)
    return service


def test_regular_user_can_create_services(user_client):
    response = user_client.post("/services", json={"name": "Mine", "url": "https://example.com"})
    assert response.status_code == 201


def test_user_only_sees_own_services(user_client, other_service):
    user_client.post("/services", json={"name": "Mine", "url": "https://example.com"})

    response = user_client.get("/services")

    names = [service["name"] for service in response.json()]
    assert names == ["Mine"]


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", ""),
        ("PATCH", ""),
        ("DELETE", ""),
        ("POST", "/check"),
        ("GET", "/checks"),
    ],
)
def test_user_gets_404_for_other_users_service(user_client, other_service, method, path):
    kwargs = {"json": {"name": "Hacked"}} if method == "PATCH" else {}

    response = user_client.request(method, f"/services/{other_service.id}{path}", **kwargs)

    assert response.status_code == 404


def test_admin_sees_all_services(admin_client, other_service):
    response = admin_client.get("/services")

    names = [service["name"] for service in response.json()]
    assert "Not yours" in names
    assert admin_client.get(f"/services/{other_service.id}").status_code == 200
    other = next(service for service in response.json() if service["name"] == "Not yours")
    assert other["owner_email"] == "owner@example.com"
