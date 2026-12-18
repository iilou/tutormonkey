from typing import Annotated
from uuid import UUID

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import settings

ISSUER = settings.neon_auth_origin
ALLOWED_ALGORITHMS = ["EdDSA"]
CLOCK_SKEW_SECONDS = 30

signing_keys = jwt.PyJWKClient(f"{settings.neon_auth_base_url}/.well-known/jwks.json", timeout=3)
bearer = HTTPBearer(auto_error=False)


def get_current_user_id(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> UUID:
    if credentials is None:
        raise HTTPException(status_code=401, detail="Sign in to continue.")

    try:
        return verify_token(credentials.credentials)
    except jwt.PyJWKClientConnectionError:
        raise HTTPException(status_code=503, detail="Sign-in is unavailable. Try again.") from None
    except (jwt.InvalidTokenError, jwt.PyJWKClientError, ValueError):
        raise HTTPException(status_code=401, detail="Your session has expired. Sign in again.") from None


def verify_token(token: str) -> UUID:
    key = signing_keys.get_signing_key_from_jwt(token)
    claims = jwt.decode(
        token,
        key=key,
        algorithms=ALLOWED_ALGORITHMS,
        issuer=ISSUER,
        audience=ISSUER,
        leeway=CLOCK_SKEW_SECONDS,
        options={"require": ["sub", "iss", "aud", "exp", "iat"]},
    )
    if claims.get("role") != "authenticated":
        raise jwt.InvalidTokenError("Not a signed-in user")
    return UUID(claims["sub"])


CurrentUserId = Annotated[UUID, Depends(get_current_user_id)]
