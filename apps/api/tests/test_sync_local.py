import pytest

from sync_local import check_target

LOCAL = {
    "DATABASE_URL": "postgresql://postgres:postgres@127.0.0.1:55432/tutormonkey",
    "R2_ENDPOINT_URL": "http://127.0.0.1:8333",
}


def test_sync_accepts_a_target_on_this_machine():
    check_target(LOCAL)


@pytest.mark.parametrize(
    "hosted",
    [
        {"DATABASE_URL": "postgresql://user:password@project.neon.tech/neondb"},
        {"R2_ENDPOINT_URL": "https://account.r2.cloudflarestorage.com"},
        {"DATABASE_URL": None},
        {"R2_ENDPOINT_URL": None},
    ],
)
def test_sync_refuses_a_target_that_is_not_local(hosted):
    with pytest.raises(SystemExit):
        check_target({**LOCAL, **hosted})
