from typing import List
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session

from app.database.db import get_db
from app.models.user import User, UserRole
from app.utils.jwt import decode_token

bearer_scheme = HTTPBearer(auto_error=True)


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """
    FastAPI dependency — extracts the Bearer token from the Authorization
    header, decodes it, and returns the authenticated User object.

    Raises HTTP 401 if the token is missing, expired, or invalid.
    Raises HTTP 401 if the user no longer exists or has been deactivated.
    """
    token = credentials.credentials
    payload = decode_token(token)

    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials.",
        headers={"WWW-Authenticate": "Bearer"},
    )

    if payload is None or payload.get("type") != "access":
        raise credentials_exception

    user_id: int = payload.get("sub")
    if user_id is None:
        raise credentials_exception

    user = db.query(User).filter(User.id == int(user_id)).first()
    if user is None or not user.is_active:
        raise credentials_exception

    return user


def require_roles(allowed_roles: List[UserRole]):
    """
    Dependency factory — returns a FastAPI dependency that enforces
    role-based access control server-side.

    Usage:
        @router.post("/patients", dependencies=[Depends(require_roles([UserRole.ADMIN, UserRole.SUPER_ADMIN]))])

    Raises HTTP 403 if the authenticated user's role is not in allowed_roles.
    """
    def role_checker(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied. Required roles: {[r.value for r in allowed_roles]}",
            )
        return current_user

    return role_checker


# Explicit role-to-permission matrix (deny by default)
ROLE_PERMISSIONS = {
    UserRole.SUPER_ADMIN: {"patient:read", "patient:write", "assistant:use"},
    UserRole.ADMIN: {"patient:read", "patient:write", "assistant:use"},
    UserRole.STUDENT: set(),  # Students/interns do not automatically obtain patient-record or assistant access
}


def require_permission(permission: str):
    """
    Dependency factory — enforces explicit permission + approved/active account status.
    """
    def permission_checker(current_user: User = Depends(get_current_user)) -> User:
        if getattr(current_user, "is_approved", "APPROVED") != "APPROVED":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Account approval is required to access clinical records.",
            )
        perms = ROLE_PERMISSIONS.get(current_user.role, set())
        if permission not in perms:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied. You do not have permission to access patient records via Onco Assistant.",
            )
        return current_user

    return permission_checker


def require_permissions(permissions: List[str]):
    """
    Dependency factory — enforces ALL specified permissions + approved/active account status.
    """
    def permissions_checker(current_user: User = Depends(get_current_user)) -> User:
        if getattr(current_user, "is_approved", "APPROVED") != "APPROVED":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Account approval is required to access clinical records.",
            )
        perms = ROLE_PERMISSIONS.get(current_user.role, set())
        missing = [p for p in permissions if p not in perms]
        if missing:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied. You do not have permission to access patient records via Onco Assistant.",
            )
        return current_user

    return permissions_checker
