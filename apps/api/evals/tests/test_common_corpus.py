from pathlib import Path

import pytest

from evals.common.corpus import CORPUS_DIRECTORY, check_library, choose_corpus
from evals.common.experiment import EvalError
from evals.tests.conftest import make_corpus


def test_a_library_that_matches_the_corpus_passes(session, create_user, upload_document, tmp_path):
    user_id, headers = create_user()
    upload_document(headers, title="biology.txt", content=b"Biology.")
    upload_document(headers, title="physics.txt", content=b"Physics.")
    corpus = make_corpus(tmp_path, ["biology.txt", "physics.txt", ".gitkeep"])

    check_library(session, user_id, corpus)


def test_lists_extra_missing_and_duplicated_documents(session, create_user, upload_document, tmp_path):
    user_id, headers = create_user()
    upload_document(headers, title="biology.txt", content=b"Biology.")
    upload_document(headers, title="biology.txt", content=b"Biology again.")
    upload_document(headers, title="Algorithms_JErickson.txt", content=b"Stray.")
    corpus = make_corpus(tmp_path, ["biology.txt", "physics.txt"])

    with pytest.raises(EvalError) as error:
        check_library(session, user_id, corpus)

    message = str(error.value)
    assert "Not in the corpus: Algorithms_JErickson.txt" in message
    assert "Missing from the library: physics.txt" in message
    assert "Uploaded more than once: biology.txt" in message


def test_another_users_documents_do_not_count(session, create_user, upload_document, tmp_path):
    user_id, headers = create_user()
    _, other_headers = create_user()
    upload_document(headers, title="biology.txt", content=b"Biology.")
    upload_document(other_headers, title="stray.txt", content=b"Not mine.")
    corpus = make_corpus(tmp_path, ["biology.txt"])

    check_library(session, user_id, corpus)


def test_a_missing_corpus_folder_is_an_error(session, create_user, tmp_path):
    user_id, _ = create_user()

    with pytest.raises(EvalError, match="doesn't exist"):
        check_library(session, user_id, tmp_path / "nowhere")


def test_the_corpus_follows_the_golden_file_version():
    assert choose_corpus(Path("golden/golden_v2.jsonl"), None) == CORPUS_DIRECTORY / "v2"
    assert choose_corpus(Path("golden/golden_v2.jsonl"), Path("custom")) == Path("custom")
