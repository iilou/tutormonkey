from collections.abc import Iterator
from typing import Annotated
from uuid import UUID

from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt.exceptions import InvalidTokenError, PyJWKClientConnectionError, PyJWKClientError
from sqlalchemy.orm import Session, sessionmaker

from app.core.security import SupabaseTokenVerifier

bearer = HTTPBearer(auto_error=False)


def database_session(request: Request) -> Iterator[Session]:
    sessions: sessionmaker[Session] | None = request.app.state.database_sessions
    if sessions is None:
        raise HTTPException(status_code=503, detail="Database unavailable")
    with sessions() as session:
        yield session


def require_user_id(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> UUID:
    if credentials is None:
        raise HTTPException(
            status_code=401,
            detail="Authentication required",
            headers={"WWW-Authenticate": "Bearer"},
        )

    verifier: SupabaseTokenVerifier | None = request.app.state.token_verifier
    if verifier is None:
        raise HTTPException(status_code=503, detail="Authentication unavailable")

    try:
        return verifier.verify(credentials.credentials)
    except PyJWKClientConnectionError as exc:
        raise HTTPException(status_code=503, detail="Authentication unavailable") from exc
    except (InvalidTokenError, PyJWKClientError) as exc:
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired access token",
            headers={"WWW-Authenticate": 'Bearer error="invalid_token"'},
        ) from exc
