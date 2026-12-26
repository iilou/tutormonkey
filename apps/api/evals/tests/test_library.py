from pathlib import Path

import pytest

from evals.generation import experiment as generation_experiment
from evals.generation import library as generation_library
from evals.retrieval import experiment as retrieval_experiment
from evals.retrieval import library as retrieval_library
from evals.tests.conftest import make_corpus

COPIES = [
    pytest.param((retrieval_library, retrieval_experiment.EvalError), id="retrieval"),
    pytest.param((generation_library, generation_experiment.EvalError), id="generation"),
]


@pytest.fixture(params=COPIES)
def library(request):
    return request.param


def test_a_library_that_matches_the_corpus_passes(library, session, create_user, upload_document, tmp_path):
    module, _ = library
    user_id, headers = create_user()
    upload_document(headers, title="biology.pdf")
    upload_document(headers, title="physics.pdf")
    corpus = make_corpus(tmp_path, ["biology.pdf", "physics.pdf", ".gitkeep"])

    module.check_library(session, user_id, corpus)


def test_lists_extra_missing_and_duplicated_documents(library, session, create_user, upload_document, tmp_path):
    module, eval_error = library
    user_id, headers = create_user()
    upload_document(headers, title="biology.pdf")
    upload_document(headers, title="biology.pdf")
    upload_document(headers, title="Algorithms_JErickson.pdf")
    corpus = make_corpus(tmp_path, ["biology.pdf", "physics.pdf"])

    with pytest.raises(eval_error) as error:
        module.check_library(session, user_id, corpus)

    message = str(error.value)
    assert "Not in the corpus: Algorithms_JErickson.pdf" in message
    assert "Missing from the library: physics.pdf" in message
    assert "Uploaded more than once: biology.pdf" in message


def test_another_users_documents_do_not_count(library, session, create_user, upload_document, tmp_path):
    module, _ = library
    user_id, headers = create_user()
    _, other_headers = create_user()
    upload_document(headers, title="biology.pdf")
    upload_document(other_headers, title="stray.pdf")
    corpus = make_corpus(tmp_path, ["biology.pdf"])

    module.check_library(session, user_id, corpus)


def test_a_missing_corpus_folder_is_an_error(library, session, create_user, tmp_path):
    module, eval_error = library
    user_id, _ = create_user()

    with pytest.raises(eval_error, match="doesn't exist"):
        module.check_library(session, user_id, tmp_path / "nowhere")


def test_the_corpus_follows_the_golden_file_version(library):
    module, _ = library

    assert module.choose_corpus(Path("golden/golden_v2.jsonl")) == module.CORPUS_DIRECTORY / "v2"
