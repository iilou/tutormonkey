from sqlalchemy import text

from app.features.profile.service import AVATAR_MAX_BYTES

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
WEBP = b"RIFF\x00\x00\x00\x00WEBPVP8 " + b"\x00" * 32


def set_username_in_database(session, user_id, username):
    session.execute(
        text("update public.profiles set username = :username where user_id = :id"),
        {"username": username, "id": user_id},
    )
    session.commit()


def upload_avatar(client, headers, fake_storage, content=PNG):
    started = client.post("/profile/avatar/uploads", json={"file_size": len(content)}, headers=headers)
    assert started.status_code == 201, started.text
    upload_id = started.json()["upload_id"]
    storage_key = started.json()["upload_url"].removeprefix("https://upload.test/")
    fake_storage[storage_key] = content
    return upload_id, storage_key


def test_new_profile_has_no_username_or_avatar(client, create_user):
    _, headers = create_user()

    response = client.get("/profile", headers=headers)

    assert response.status_code == 200
    assert response.json() == {"username": None, "avatar_url": None}


def test_google_user_without_profile_gets_one(client, create_user, session):
    user_id, headers = create_user()
    session.execute(text("delete from profiles where user_id = :id"), {"id": user_id})
    session.commit()

    response = client.get("/profile", headers=headers)

    assert response.status_code == 200
    assert response.json() == {"username": None, "avatar_url": None}
    remaining = session.execute(text("select count(*) from profiles where user_id = :id"), {"id": user_id})
    assert remaining.scalar_one() == 1


def test_profile_needs_sign_in(client):
    assert client.get("/profile").status_code == 401
    assert client.put("/profile/username", json={"username": "ada"}).status_code == 401


def test_update_username_lowercases_and_trims(client, create_user):
    _, headers = create_user()

    response = client.put("/profile/username", json={"username": "  Ada_Lovelace "}, headers=headers)

    assert response.status_code == 200
    assert response.json()["username"] == "ada_lovelace"
    assert client.get("/profile", headers=headers).json()["username"] == "ada_lovelace"


def test_invalid_usernames_are_refused(client, create_user):
    _, headers = create_user()

    for bad_username in ["ab", "has space", "has-dash", "a" * 25, "émile", ""]:
        response = client.put("/profile/username", json={"username": bad_username}, headers=headers)
        assert response.status_code == 422, bad_username


def test_taken_username_is_refused(client, create_user, session):
    owner_id, _ = create_user()
    set_username_in_database(session, owner_id, "ada")
    _, headers = create_user()

    response = client.put("/profile/username", json={"username": "ADA"}, headers=headers)

    assert response.status_code == 409
    assert response.json()["detail"] == "That username is taken."
    assert client.get("/profile", headers=headers).json()["username"] is None


def test_keeping_your_own_username_is_allowed(client, create_user, session):
    user_id, headers = create_user()
    set_username_in_database(session, user_id, "ada")

    response = client.put("/profile/username", json={"username": "Ada"}, headers=headers)

    assert response.status_code == 200
    assert response.json()["username"] == "ada"


def test_username_change_affects_only_the_signed_in_user(client, create_user, session):
    other_id, _ = create_user()
    set_username_in_database(session, other_id, "grace")
    _, headers = create_user()

    client.put("/profile/username", json={"username": "ada"}, headers=headers)

    other_username = session.execute(
        text("select username from public.profiles where user_id = :id"),
        {"id": other_id},
    ).scalar_one()
    assert other_username == "grace"


def test_upload_avatar_sets_url(client, create_user, fake_storage):
    user_id, headers = create_user()
    upload_id, storage_key = upload_avatar(client, headers, fake_storage)

    response = client.put("/profile/avatar", json={"upload_id": upload_id}, headers=headers)

    assert response.status_code == 200
    assert storage_key == f"avatars/{user_id}/{upload_id}"
    assert response.json()["avatar_url"] == f"https://download.test/{storage_key}"


def test_webp_avatar_is_accepted(client, create_user, fake_storage):
    _, headers = create_user()
    upload_id, _ = upload_avatar(client, headers, fake_storage, WEBP)

    response = client.put("/profile/avatar", json={"upload_id": upload_id}, headers=headers)

    assert response.status_code == 200


def test_replacing_avatar_deletes_old_file(client, create_user, fake_storage):
    _, headers = create_user()
    first_id, first_key = upload_avatar(client, headers, fake_storage)
    client.put("/profile/avatar", json={"upload_id": first_id}, headers=headers)
    second_id, second_key = upload_avatar(client, headers, fake_storage)

    response = client.put("/profile/avatar", json={"upload_id": second_id}, headers=headers)

    assert response.json()["avatar_url"] == f"https://download.test/{second_key}"
    assert first_key not in fake_storage
    assert second_key in fake_storage


def test_too_large_avatar_is_refused_before_upload(client, create_user):
    _, headers = create_user()

    at_limit = client.post("/profile/avatar/uploads", json={"file_size": AVATAR_MAX_BYTES}, headers=headers)
    over_limit = client.post("/profile/avatar/uploads", json={"file_size": AVATAR_MAX_BYTES + 1}, headers=headers)

    assert at_limit.status_code == 201
    assert over_limit.status_code == 413


def test_non_image_avatar_is_refused_and_deleted(client, create_user, fake_storage):
    _, headers = create_user()
    upload_id, storage_key = upload_avatar(client, headers, fake_storage, b"%PDF-1.7 not a picture")

    response = client.put("/profile/avatar", json={"upload_id": upload_id}, headers=headers)

    assert response.status_code == 422
    assert storage_key not in fake_storage
    assert client.get("/profile", headers=headers).json()["avatar_url"] is None


def test_unfinished_avatar_upload_is_refused(client, create_user, fake_storage):
    _, headers = create_user()
    started = client.post("/profile/avatar/uploads", json={"file_size": 10}, headers=headers)

    response = client.put("/profile/avatar", json={"upload_id": started.json()["upload_id"]}, headers=headers)

    assert response.status_code == 409
    assert response.json()["detail"] == "The picture hasn't finished uploading. Try again."


def test_cannot_use_another_users_upload(client, create_user, fake_storage):
    _, owner_headers = create_user()
    _, other_headers = create_user()
    upload_id, storage_key = upload_avatar(client, owner_headers, fake_storage)

    response = client.put("/profile/avatar", json={"upload_id": upload_id}, headers=other_headers)

    assert response.status_code == 409
    assert storage_key in fake_storage
    assert client.get("/profile", headers=other_headers).json()["avatar_url"] is None


def test_remove_avatar_deletes_file(client, create_user, fake_storage):
    _, headers = create_user()
    upload_id, storage_key = upload_avatar(client, headers, fake_storage)
    client.put("/profile/avatar", json={"upload_id": upload_id}, headers=headers)

    response = client.delete("/profile/avatar", headers=headers)

    assert response.status_code == 200
    assert response.json()["avatar_url"] is None
    assert storage_key not in fake_storage


def test_removing_avatar_leaves_other_users_avatar(client, create_user, fake_storage):
    _, owner_headers = create_user()
    _, other_headers = create_user()
    upload_id, storage_key = upload_avatar(client, owner_headers, fake_storage)
    client.put("/profile/avatar", json={"upload_id": upload_id}, headers=owner_headers)

    client.delete("/profile/avatar", headers=other_headers)

    assert storage_key in fake_storage
    assert client.get("/profile", headers=owner_headers).json()["avatar_url"] is not None
