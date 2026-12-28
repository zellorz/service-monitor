from service_monitor.core.config import settings


def test_demo_is_off_by_default(client):
    assert client.post("/auth/demo").status_code == 404


def test_demo_login_shows_sample_services(client, monkeypatch):
    monkeypatch.setattr(settings, "demo_enabled", True)

    token = client.post("/auth/demo").json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    services = client.get("/services", headers=headers).json()
    assert len(services) == 4
    assert client.get("/auth/me", headers=headers).json()["is_demo"] is True


def test_demo_is_read_only(client, monkeypatch):
    monkeypatch.setattr(settings, "demo_enabled", True)
    token = client.post("/auth/demo").json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    response = client.post("/services", json={"url": "https://example.com"}, headers=headers)

    assert response.status_code == 403


def test_demo_account_is_created_only_once(client, monkeypatch):
    monkeypatch.setattr(settings, "demo_enabled", True)

    client.post("/auth/demo")
    token = client.post("/auth/demo").json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    assert len(client.get("/services", headers=headers).json()) == 4  # not 8
