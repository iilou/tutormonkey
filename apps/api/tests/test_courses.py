from uuid import uuid4

from app.features.courses.schemas import MAX_COURSE_DOCUMENTS


def create_course(client, headers, name="Linear Algebra"):
    response = client.post("/courses", json={"name": name}, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


def test_create_list_rename_delete(client, create_user):
    _, headers = create_user()

    created = client.post("/courses", json={"name": "Linear Algebra"}, headers=headers)
    assert created.status_code == 201
    assert created.json()["name"] == "Linear Algebra"
    assert created.json()["documents"] == []
    course_id = created.json()["id"]

    listed = client.get("/courses", headers=headers).json()
    assert [course["id"] for course in listed] == [course_id]

    renamed = client.patch(f"/courses/{course_id}", json={"name": "Linear Algebra II"}, headers=headers)
    assert renamed.status_code == 200
    assert renamed.json()["name"] == "Linear Algebra II"

    assert client.delete(f"/courses/{course_id}", headers=headers).status_code == 204
    assert client.get("/courses", headers=headers).json() == []


def test_name_is_trimmed_and_validated(client, create_user):
    _, headers = create_user()

    assert create_course(client, headers, "  OS  ")["name"] == "OS"
    for bad_name in ["   ", "", "x" * 101, "a\tb"]:
        response = client.post("/courses", json={"name": bad_name}, headers=headers)
        assert response.status_code == 422, bad_name


def test_duplicate_names_are_refused_ignoring_case(client, create_user):
    _, headers = create_user()
    create_course(client, headers, "Linear Algebra")
    other = create_course(client, headers, "Operating Systems")

    duplicate = client.post("/courses", json={"name": "linear algebra"}, headers=headers)
    assert duplicate.status_code == 409
    assert duplicate.json()["detail"] == "You already have a course called linear algebra."

    renamed = client.patch(f"/courses/{other['id']}", json={"name": "LINEAR ALGEBRA"}, headers=headers)
    assert renamed.status_code == 409
    assert len(client.get("/courses", headers=headers).json()) == 2


def test_renaming_a_course_to_new_capitalisation_is_allowed(client, create_user):
    _, headers = create_user()
    course = create_course(client, headers, "linear algebra")

    response = client.patch(f"/courses/{course['id']}", json={"name": "Linear Algebra"}, headers=headers)

    assert response.status_code == 200
    assert response.json()["name"] == "Linear Algebra"


def test_two_users_can_use_the_same_name(client, create_user):
    _, first_headers = create_user()
    _, second_headers = create_user()

    create_course(client, first_headers, "Linear Algebra")
    create_course(client, second_headers, "Linear Algebra")


def test_courses_are_private(client, create_user):
    _, owner_headers = create_user()
    _, other_headers = create_user()
    course = create_course(client, owner_headers)

    assert client.get("/courses", headers=other_headers).json() == []
    renamed = client.patch(f"/courses/{course['id']}", json={"name": "Mine"}, headers=other_headers)
    deleted = client.delete(f"/courses/{course['id']}", headers=other_headers)

    assert renamed.status_code == 404
    assert renamed.json()["detail"] == "Course not found."
    assert deleted.status_code == 404
    assert client.get("/courses", headers=owner_headers).json()[0]["name"] == "Linear Algebra"


def test_deleting_a_course_keeps_its_documents(client, create_user, upload_document):
    _, headers = create_user()
    document = upload_document(headers)
    course = create_course(client, headers)
    client.put(f"/courses/{course['id']}/documents", json={"document_ids": [document["id"]]}, headers=headers)

    client.delete(f"/courses/{course['id']}", headers=headers)

    assert client.get(f"/documents/{document['id']}", headers=headers).status_code == 200


def set_documents(client, headers, course_id, document_ids):
    return client.put(f"/courses/{course_id}/documents", json={"document_ids": document_ids}, headers=headers)


def document_names(response):
    return [document["display_name"] for document in response.json()["documents"]]


def test_set_documents_adds_removes_and_replaces(client, create_user, upload_document):
    _, headers = create_user()
    second = upload_document(headers, title="b.txt")
    first = upload_document(headers, title="a.txt")
    course = create_course(client, headers)

    both = set_documents(client, headers, course["id"], [second["id"], first["id"]])
    assert both.status_code == 200
    assert document_names(both) == ["a.txt", "b.txt"]

    assert document_names(set_documents(client, headers, course["id"], [first["id"]])) == ["a.txt"]
    assert document_names(set_documents(client, headers, course["id"], [])) == []


def test_duplicate_ids_are_collapsed(client, create_user, upload_document):
    _, headers = create_user()
    document = upload_document(headers)
    course = create_course(client, headers)

    response = set_documents(client, headers, course["id"], [document["id"], document["id"]])

    assert response.status_code == 200
    assert len(response.json()["documents"]) == 1


def test_adding_a_document_moves_it_from_its_old_course(client, create_user, upload_document):
    _, headers = create_user()
    document = upload_document(headers)
    first = create_course(client, headers, "Linear Algebra")
    second = create_course(client, headers, "Operating Systems")

    set_documents(client, headers, first["id"], [document["id"]])
    set_documents(client, headers, second["id"], [document["id"]])

    courses = client.get("/courses", headers=headers).json()
    assert [len(course["documents"]) for course in courses] == [0, 1]
    assert course_of(client, headers, document["id"]) == second["id"]


def test_pending_uploads_cannot_be_added(client, create_user):
    _, headers = create_user()
    started = client.post("/documents/uploads", json={"title": "draft.txt", "file_size": 5}, headers=headers)
    course = create_course(client, headers)

    response = set_documents(client, headers, course["id"], [started.json()["document_id"]])

    assert response.status_code == 404
    assert response.json()["detail"] == "Document not found."


def test_set_documents_is_all_or_nothing(client, create_user, upload_document):
    _, headers = create_user()
    kept = upload_document(headers, title="a.txt")
    other = upload_document(headers, title="b.txt")
    deleted = upload_document(headers, title="c.txt")
    client.delete(f"/documents/{deleted['id']}", headers=headers)
    course = create_course(client, headers)
    set_documents(client, headers, course["id"], [kept["id"]])

    response = set_documents(client, headers, course["id"], [other["id"], deleted["id"]])

    assert response.status_code == 404
    assert document_names_of_first_course(client, headers) == ["a.txt"]


def document_names_of_first_course(client, headers):
    course = client.get("/courses", headers=headers).json()[0]
    return [document["display_name"] for document in course["documents"]]


def test_deleting_a_document_removes_it_from_courses(client, create_user, upload_document):
    _, headers = create_user()
    document = upload_document(headers)
    course = create_course(client, headers)
    set_documents(client, headers, course["id"], [document["id"]])

    client.delete(f"/documents/{document['id']}", headers=headers)

    assert document_names_of_first_course(client, headers) == []


def test_renamed_documents_show_their_new_name(client, create_user, upload_document):
    _, headers = create_user()
    document = upload_document(headers)
    course = create_course(client, headers)
    set_documents(client, headers, course["id"], [document["id"]])

    client.patch(f"/documents/{document['id']}", json={"display_name": "Week 1"}, headers=headers)

    assert document_names_of_first_course(client, headers) == ["Week 1"]


def test_other_users_documents_and_courses_are_refused(client, create_user, upload_document):
    _, owner_headers = create_user()
    _, other_headers = create_user()
    owner_document = upload_document(owner_headers)
    owner_course = create_course(client, owner_headers)
    other_document = upload_document(other_headers)
    other_course = create_course(client, other_headers)

    stolen_document = set_documents(client, other_headers, other_course["id"], [owner_document["id"]])
    foreign_course = set_documents(client, other_headers, owner_course["id"], [other_document["id"]])

    assert stolen_document.status_code == 404
    assert stolen_document.json()["detail"] == "Document not found."
    assert foreign_course.status_code == 404
    assert foreign_course.json()["detail"] == "Course not found."
    assert document_names_of_first_course(client, owner_headers) == []


def test_too_many_ids_are_refused(client, create_user):
    _, headers = create_user()
    course = create_course(client, headers)

    at_limit = set_documents(client, headers, course["id"], [str(uuid4()) for _ in range(MAX_COURSE_DOCUMENTS)])
    over_limit = set_documents(client, headers, course["id"], [str(uuid4()) for _ in range(MAX_COURSE_DOCUMENTS + 1)])

    assert at_limit.status_code != 422
    assert over_limit.status_code == 422


def course_of(client, headers, document_id):
    return client.get(f"/documents/{document_id}", headers=headers).json()["course_id"]


def test_document_course_follows_set_documents(client, create_user, upload_document):
    _, headers = create_user()
    removed = upload_document(headers, title="a.txt")
    kept = upload_document(headers, title="b.txt")
    course = create_course(client, headers)

    assert course_of(client, headers, kept["id"]) is None

    set_documents(client, headers, course["id"], [removed["id"], kept["id"]])
    set_documents(client, headers, course["id"], [kept["id"]])

    assert course_of(client, headers, removed["id"]) is None
    assert course_of(client, headers, kept["id"]) == course["id"]


def test_deleting_a_course_clears_its_documents_course(client, create_user, upload_document):
    _, headers = create_user()
    document = upload_document(headers)
    course = create_course(client, headers)
    set_documents(client, headers, course["id"], [document["id"]])

    client.delete(f"/courses/{course['id']}", headers=headers)

    assert course_of(client, headers, document["id"]) is None
