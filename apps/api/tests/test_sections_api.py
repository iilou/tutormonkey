from uuid import UUID, uuid4

from app.core.models import DocumentSection


def add_section(session, document_id: str, position: int, title: str, level: int = 1, parent_id: UUID | None = None):
    section = DocumentSection(
        document_id=UUID(document_id),
        parent_id=parent_id,
        level=level,
        title=title,
        start_page=position + 1,
        end_page=position + 1,
        position=position,
    )
    session.add(section)
    session.flush()
    return section


def test_sections_come_back_as_a_tree(client, session, create_user, upload_document):
    _, headers = create_user()
    document = upload_document(headers)
    vectors = add_section(session, document["id"], 0, "Vectors")
    add_section(session, document["id"], 1, "Dot product", level=2, parent_id=vectors.id)
    add_section(session, document["id"], 2, "Angles", level=2, parent_id=vectors.id)
    add_section(session, document["id"], 3, "Matrices")
    session.commit()

    response = client.get(f"/documents/{document['id']}/sections", headers=headers)

    assert response.status_code == 200
    tree = response.json()
    assert [section["title"] for section in tree] == ["Vectors", "Matrices"]
    assert [child["title"] for child in tree[0]["children"]] == ["Dot product", "Angles"]
    assert tree[0]["children"][0] == {
        "id": tree[0]["children"][0]["id"],
        "title": "Dot product",
        "level": 2,
        "start_page": 2,
        "end_page": 2,
        "children": [],
    }
    assert tree[1]["children"] == []


def test_document_without_sections_returns_empty_list(client, create_user, upload_document):
    _, headers = create_user()
    document = upload_document(headers)

    response = client.get(f"/documents/{document['id']}/sections", headers=headers)

    assert response.status_code == 200
    assert response.json() == []


def test_other_users_cannot_read_sections(client, session, create_user, upload_document):
    _, owner_headers = create_user()
    _, stranger_headers = create_user()
    document = upload_document(owner_headers)
    add_section(session, document["id"], 0, "Vectors")
    session.commit()

    response = client.get(f"/documents/{document['id']}/sections", headers=stranger_headers)

    assert response.status_code == 404


def test_missing_document_sections_is_404(client, create_user):
    _, headers = create_user()

    response = client.get(f"/documents/{uuid4()}/sections", headers=headers)

    assert response.status_code == 404
