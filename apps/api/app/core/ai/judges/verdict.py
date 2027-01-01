import json

VERDICT_SCHEMA = {
    "type": "object",
    "properties": {
        "justification": {"type": "string"},
        "verdict": {"type": "boolean"},
    },
    "required": ["justification", "verdict"],
    "additionalProperties": False,
}


def read_verdict(content: str | None) -> dict | None:
    try:
        reply = json.loads(content or "")
    except json.JSONDecodeError:
        return None
    if not isinstance(reply, dict):
        return None
    has_verdict = isinstance(reply.get("verdict"), bool)
    has_justification = isinstance(reply.get("justification"), str)
    if has_verdict and has_justification:
        return reply
    return None
