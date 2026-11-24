from uuid import UUID

import jwt
from jwt import InvalidTokenError, PyJWKClient

SUPPORTED_ALGORITHMS = ("ES256", "RS256")


class SupabaseTokenVerifier:
    def __init__(self, supabase_url: str) -> None:
        self.issuer = f"{supabase_url.rstrip('/')}/auth/v1"
        self.jwks = PyJWKClient(f"{self.issuer}/.well-known/jwks.json", timeout=3)

    def verify(self, token: str) -> UUID:
        header = jwt.get_unverified_header(token)
        algorithm = header.get("alg")
        key_id = header.get("kid")
        if algorithm not in SUPPORTED_ALGORITHMS or not isinstance(key_id, str) or not key_id:
            raise InvalidTokenError("Unsupported signing key")

        key = self.jwks.get_signing_key(key_id)
        if key.algorithm_name != algorithm:
            raise InvalidTokenError("Unexpected signing algorithm")

        claims = jwt.decode(
            token,
            key=key,
            algorithms=[algorithm],
            issuer=self.issuer,
            audience="authenticated",
            options={"require": ["sub", "iss", "aud", "exp", "iat"]},
        )
        if claims.get("role") != "authenticated":
            raise InvalidTokenError("Expected an authenticated user")
        try:
            return UUID(claims["sub"])
        except ValueError as exc:
            raise InvalidTokenError("Invalid user subject") from exc
