from service_monitor.core.config import settings

USER = {"email": "new@example.com", "password": "password123"}


def test_register_returns_user_without_password(client):
    response = client.post("/auth/register", json=USER)

    assert response.status_code == 201
    body = response.json()
    assert body["email"] == USER["email"]
    assert body["role"] == "user"
    assert "password" not in body
    assert "hashed_password" not in body


def test_register_duplicate_email_returns_409(client):
    client.post("/auth/register", json=USER)

    assert client.post("/auth/register", json=USER).status_code == 409


def test_login_with_wrong_password_returns_401(client):
    client.post("/auth/register", json=USER)

    response = client.post(
        "/auth/login", data={"username": USER["email"], "password": "wrong-password"}
    )

    assert response.status_code == 401


def test_login_token_identifies_the_user(client):
    client.post("/auth/register", json=USER)
    login = client.post(
        "/auth/login", data={"username": USER["email"], "password": USER["password"]}
    )
    token = login.json()["access_token"]

    response = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 200
    assert response.json()["email"] == USER["email"]


def test_services_require_login(client):
    assert client.get("/services").status_code == 401


def test_invalid_token_is_rejected(client):
    response = client.get("/services", headers={"Authorization": "Bearer not-a-real-token"})
    assert response.status_code == 401


def test_regular_user_can_read_services(user_client):
    assert user_client.get("/services").status_code == 200


def test_regular_user_cannot_create_services(user_client):
    response = user_client.post("/services", json={"name": "Example", "url": "https://example.com"})
    assert response.status_code == 403


def test_register_rejects_too_long_password(client):
    response = client.post(
        "/auth/register",
        json={"email": "long@example.com", "password": "a" * 129},
    )
    assert response.status_code == 422


def test_register_returns_403_when_disabled(client, monkeypatch):
    monkeypatch.setattr(settings, "registration_enabled", False)
    response = client.post(
        "/auth/register",
        json={"email": "new@example.com", "password": "password123"},
    )
    assert response.status_code == 403
