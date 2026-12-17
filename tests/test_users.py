from service_monitor.models import Service


def test_regular_user_cannot_list_users(user_client):
    assert user_client.get("/users").status_code == 403


def test_admin_lists_users_with_service_count(admin_client, db, owner):
    db.add(Service(name="Owned", url="https://example.com/", owner_id=owner.id))
    db.commit()

    response = admin_client.get("/users")

    assert response.status_code == 200
    users = {user["email"]: user for user in response.json()}
    assert users["owner@example.com"]["service_count"] == 1
    assert "hashed_password" not in users["owner@example.com"]


def test_admin_deletes_user_and_their_services(admin_client, db, owner):
    db.add(Service(name="Owned", url="https://example.com/", owner_id=owner.id))
    db.commit()

    response = admin_client.delete(f"/users/{owner.id}")

    assert response.status_code == 204
    names = [service["name"] for service in admin_client.get("/services").json()]
    assert "Owned" not in names


def test_admin_cannot_delete_themselves(admin_client):
    admin_id = admin_client.get("/auth/me").json()["id"]
    assert admin_client.delete(f"/users/{admin_id}").status_code == 400


def test_regular_user_cannot_delete_users(user_client, owner):
    assert user_client.delete(f"/users/{owner.id}").status_code == 403
