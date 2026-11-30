def create_service(client, **overrides):
    """Helper: create a service through the API and return its JSON."""
    payload = {"name": "Example", "url": "https://example.com"} | overrides
    response = client.post("/services", json=payload)
    assert response.status_code == 201
    return response.json()


def test_list_services_starts_empty(client):
    assert client.get("/services").json() == []


def test_create_service_applies_defaults(client):
    body = create_service(client)

    assert body["name"] == "Example"
    assert body["url"] == "https://example.com/"
    assert body["interval_minutes"] == 5
    assert body["is_active"] is True


def test_create_service_rejects_invalid_url(client):
    response = client.post("/services", json={"name": "Bad", "url": "not-a-url"})
    assert response.status_code == 422


def test_get_missing_service_returns_404(client):
    assert client.get("/services/999").status_code == 404


def test_update_changes_only_sent_fields(client):
    service = create_service(client)

    response = client.patch(f"/services/{service['id']}", json={"interval_minutes": 10})

    assert response.status_code == 200
    body = response.json()
    assert body["interval_minutes"] == 10
    assert body["name"] == "Example"


def test_delete_service(client):
    service = create_service(client)

    assert client.delete(f"/services/{service['id']}").status_code == 204
    assert client.get(f"/services/{service['id']}").status_code == 404
