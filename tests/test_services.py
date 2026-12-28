def create_service(client, **overrides):
    """Helper: create a service through the API and return its JSON."""
    payload = {"name": "Example", "url": "https://example.com"} | overrides
    response = client.post("/services", json=payload)
    assert response.status_code == 201
    return response.json()


def test_list_services_starts_empty(admin_client):
    assert admin_client.get("/services").json() == []


def test_create_service_applies_defaults(admin_client):
    body = create_service(admin_client)

    assert body["name"] == "Example"
    assert body["url"] == "https://example.com/"
    assert body["interval_minutes"] == 5
    assert body["is_active"] is True


def test_create_service_rejects_invalid_url(admin_client):
    response = admin_client.post("/services", json={"name": "Bad", "url": "not-a-url"})
    assert response.status_code == 422


def test_get_missing_service_returns_404(admin_client):
    assert admin_client.get("/services/999").status_code == 404


def test_update_changes_only_sent_fields(admin_client):
    service = create_service(admin_client)

    response = admin_client.patch(f"/services/{service['id']}", json={"interval_minutes": 10})

    assert response.status_code == 200
    body = response.json()
    assert body["interval_minutes"] == 10
    assert body["name"] == "Example"


def test_delete_service(admin_client):
    service = create_service(admin_client)

    assert admin_client.delete(f"/services/{service['id']}").status_code == 204
    assert admin_client.get(f"/services/{service['id']}").status_code == 404


def test_list_services_includes_last_check(admin_client):
    create_service(admin_client)

    body = admin_client.get("/services").json()

    assert body[0]["last_check"]["is_up"] is True  # the first check runs on creation


def test_url_without_scheme_defaults_to_https(admin_client):
    response = admin_client.post("/services", json={"name": "Short", "url": "example.com"})

    assert response.status_code == 201
    assert response.json()["url"] == "https://example.com/"


def test_name_defaults_to_domain(admin_client):
    response = admin_client.post("/services", json={"url": "https://www.example.com/blog"})

    assert response.status_code == 201
    assert response.json()["name"] == "example.com"


def test_new_service_comes_with_its_first_check(admin_client):
    response = admin_client.post("/services", json={"url": "https://example.com"})

    assert response.status_code == 201
    assert response.json()["last_check"]["is_up"] is True


def test_changing_url_runs_a_new_check(admin_client):
    service_id = admin_client.post("/services", json={"url": "https://example.com"}).json()["id"]

    admin_client.patch(f"/services/{service_id}", json={"url": "https://example.org"})

    checks = admin_client.get(f"/services/{service_id}/checks").json()
    assert len(checks) == 2  # one on creation, one after the URL change


def test_renaming_does_not_run_a_new_check(admin_client):
    service_id = admin_client.post("/services", json={"url": "https://example.com"}).json()["id"]

    admin_client.patch(f"/services/{service_id}", json={"name": "Renamed"})

    checks = admin_client.get(f"/services/{service_id}/checks").json()
    assert len(checks) == 1  # only the one on creation
