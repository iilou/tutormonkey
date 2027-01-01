MAX_EVIDENCE_CHARACTERS = 6_000
CHARACTERS_PER_TOKEN = 3
TOKENS_PER_PICTURE = 1_500


def estimate_tokens(text: str) -> int:
    return len(text) // CHARACTERS_PER_TOKEN + 1
