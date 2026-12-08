from pathlib import Path

MAX_LINES = 200
API_ROOT = Path(__file__).resolve().parent.parent
CHECKED_FOLDERS = ["app", "evals"]
EXEMPT_FOLDERS = [API_ROOT / "evals" / "tests"]


def test_source_files_stay_under_the_line_limit():
    too_long = []
    for path in source_files():
        line_count = count_lines(path)
        if line_count > MAX_LINES:
            relative_path = path.relative_to(API_ROOT).as_posix()
            too_long.append(f"{relative_path}: {line_count}")

    assert too_long == [], f"Split these files to at most {MAX_LINES} non-blank lines: {too_long}"


def source_files() -> list[Path]:
    files = []
    for folder in CHECKED_FOLDERS:
        for path in (API_ROOT / folder).rglob("*.py"):
            is_exempt = any(path.is_relative_to(exempt) for exempt in EXEMPT_FOLDERS)
            if not is_exempt:
                files.append(path)
    return files


def count_lines(path: Path) -> int:
    lines = path.read_text(encoding="utf-8").splitlines()
    return sum(1 for line in lines if line.strip())
