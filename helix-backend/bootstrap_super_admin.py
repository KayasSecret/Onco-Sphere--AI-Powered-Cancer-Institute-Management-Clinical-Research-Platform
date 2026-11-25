"""
Onco Sphere — Secure One-Time Production Super Admin Bootstrap Script
=====================================================================

Purpose:
  Manually provisions or updates the designated Super Admin account in the
  production Aiven Cloud MySQL database (`cancer_institute`) using environment
  variables only.

Security & Operational Safeguards:
  1. Manual execution only (`if __name__ == "__main__":`). Never imported or
     invoked by `main.py`, `seed.py`, or deployment startup hooks.
  2. Strict target verification:
     - Requires `EXPECTED_DB_HOST` and verifies an EXACT hostname match against
       the host parsed from `DATABASE_URL` (rejects localhost / 127.0.0.1).
     - Verifies that both the `DATABASE_URL` path database and live
       `SELECT DATABASE()` equal `cancer_institute` exactly.
  3. Zero schema modification:
     - Performs read-only schema checks (`SHOW TABLES`, `DESCRIBE users`).
     - Never runs `create_tables()`, `CREATE TABLE`, or `ALTER TABLE`.
     - Immediately aborts if the `users` table or any required column is missing.
  4. Duplicate / conflict protection:
     - Checks `COUNT(*)` of rows matching the normalized email (`LOWER(TRIM(email))`)
       and aborts if multiple conflicting records exist.
  5. Repeat-execution lock:
     - If the target account already exists as an active, approved `SUPER_ADMIN`,
       execution aborts by default to prevent accidental repeated runs or
       unintended password overwrites.
     - Updating an already-bootstrapped Super Admin's password requires explicit
       authorization via BOTH:
         • Environment variable: `ALLOW_SUPER_ADMIN_RESET=true`
         • CLI flag: `--allow-password-reset`
  6. Profile & relationship preservation:
     - When updating/promoting an existing user, preserves `full_name`,
       `photo_url`, `registration_reason`, `created_at`, `last_login_at`, and
       any linked `researcher_profile` record.
  7. Atomic single-commit transaction & full pre-commit verification:
     - Uses `db.flush()` to stage changes inside the transaction without committing.
     - Completes all account, `verify_password()`, `UserResponse` serialization,
       and full JWT (`access_token` + `refresh_token` claims: `type`, `sub`,
       `role`, `exp`) verifications BEFORE calling `db.commit()`.
     - Never calls `login_user()` in a way that prematurely commits or mutates
       `last_login_at`, and verifies `last_login_at` remains unchanged before
       and after commit.
     - Tracks commit state accurately so rollback is only reported when
       the transaction was actually uncommitted.
  8. Sanitized exception & SQL logging (zero secret leakage):
     - Forces SQLAlchemy SQL echo OFF (`engine.echo = False`).
     - Never logs raw `SQLAlchemyError` or unexpected exception strings (which
       can include bound SQL parameters such as `password_hash`).
     - Never prints or logs plaintext passwords, password hashes, `DATABASE_URL`,
       `JWT_SECRET`, or JWT token strings.
"""

from __future__ import annotations

import argparse
import logging
import os
import re
import sys
import urllib.parse
from typing import Set

# Ensure backend root is on sys.path when invoked as `python bootstrap_super_admin.py`
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

# Silence SQLAlchemy query/parameter echo before importing db engine
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logging.getLogger("sqlalchemy.engine").setLevel(logging.WARNING)
logging.getLogger("sqlalchemy.pool").setLevel(logging.WARNING)
logger = logging.getLogger("helix.bootstrap_super_admin")

from sqlalchemy import func, text  # noqa: E402
from sqlalchemy.exc import SQLAlchemyError  # noqa: E402

# Import all ORM models so SQLAlchemy relationship registries resolve cleanly
import app.models.patient  # noqa: E402, F401
import app.models.report_generator  # noqa: E402, F401
import app.models.researcher_draft  # noqa: E402, F401
import app.models.researcher_profile  # noqa: E402, F401
import app.models.visit  # noqa: E402, F401
from app.database.db import SANITIZED_DATABASE_URL, SessionLocal, engine  # noqa: E402
from app.models.user import User, UserRole  # noqa: E402
from app.schemas.auth import UserResponse  # noqa: E402
from app.utils.jwt import (  # noqa: E402
    create_access_token,
    create_refresh_token,
    decode_token,
)
from app.utils.password import hash_password, verify_password  # noqa: E402

# Force engine echo off regardless of ENVIRONMENT setting to prevent parameter logging
engine.echo = False

EXPECTED_DATABASE_NAME = "cancer_institute"

REQUIRED_USERS_COLUMNS: Set[str] = {
    "id",
    "full_name",
    "email",
    "password_hash",
    "role",
    "is_active",
    "is_approved",
    "registration_reason",
    "photo_url",
    "reset_otp",
    "reset_otp_expires_at",
    "created_at",
    "updated_at",
    "last_login_at",
}

EMAIL_REGEX = re.compile(
    r"^[A-Za-z0-9](?:[A-Za-z0-9._%+-]*[A-Za-z0-9])?@"
    r"[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z]{2,})+$"
)


class BootstrapValidationError(Exception):
    """
    Raised for controlled, secret-free validation or safeguard failures.
    Messages in this exception class are explicitly constructed without
    passwords, hashes, connection strings, or SQL parameter bindings.
    """


def _mask_email(address: str) -> str:
    """Mask an email address for safe console output: 'admin@domain.com' -> 'a***@domain.com'."""
    if not address or "@" not in address:
        return "***"
    local, domain = address.split("@", 1)
    return f"{local[:1]}***@{domain}"


def _parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="One-time production Super Admin bootstrap for Onco Sphere."
    )
    parser.add_argument(
        "--expected-host",
        dest="expected_host",
        default=os.getenv("EXPECTED_DB_HOST", "").strip(),
        help="Exact expected production database hostname (defaults to EXPECTED_DB_HOST env var).",
    )
    parser.add_argument(
        "--allow-password-reset",
        action="store_true",
        default=False,
        help=(
            "Explicitly authorize resetting the password of an already-bootstrapped "
            "Super Admin account (also requires ALLOW_SUPER_ADMIN_RESET=true in env)."
        ),
    )
    return parser.parse_args()


def _validate_inputs(args: argparse.Namespace) -> tuple[str, str, str, str]:
    """Validate required environment variables without logging sensitive values."""
    raw_email = os.getenv("SUPER_ADMIN_EMAIL", "").strip()
    raw_password = os.getenv("SUPER_ADMIN_PASSWORD", "")
    full_name = os.getenv("SUPER_ADMIN_NAME", "Super Admin").strip() or "Super Admin"
    expected_host = (args.expected_host or "").strip().lower()

    if not raw_email:
        raise BootstrapValidationError(
            "Missing required environment variable: SUPER_ADMIN_EMAIL."
        )
    clean_email = raw_email.lower()
    if not EMAIL_REGEX.match(clean_email):
        raise BootstrapValidationError(
            "SUPER_ADMIN_EMAIL is not a valid email address format."
        )

    if not raw_password:
        raise BootstrapValidationError(
            "Missing required environment variable: SUPER_ADMIN_PASSWORD."
        )
    if len(raw_password) < 8:
        raise BootstrapValidationError(
            "SUPER_ADMIN_PASSWORD must be at least 8 characters long."
        )
    if len(raw_password.encode("utf-8")) > 72:
        raise BootstrapValidationError(
            "SUPER_ADMIN_PASSWORD exceeds the 72-byte bcrypt limit; use a password <= 72 bytes."
        )

    if not expected_host:
        raise BootstrapValidationError(
            "Missing required production hostname verification target: set EXPECTED_DB_HOST "
            "(or pass --expected-host) to your exact Aiven MySQL hostname."
        )
    if expected_host in {"localhost", "127.0.0.1", "::1"}:
        raise BootstrapValidationError(
            "EXPECTED_DB_HOST cannot be localhost/127.0.0.1 for production bootstrap."
        )

    return clean_email, raw_password, full_name, expected_host


def _verify_target_database_and_schema(expected_host: str) -> None:
    """
    Safeguards 1 & 2:
      - Verify exact hostname match against EXPECTED_DB_HOST and database name == 'cancer_institute'.
      - Inspect schema read-only (zero DDL / ALTER TABLE).
    """
    if not SANITIZED_DATABASE_URL:
        raise BootstrapValidationError("DATABASE_URL is not configured.")

    parsed = urllib.parse.urlparse(SANITIZED_DATABASE_URL)
    url_host = (parsed.hostname or "").strip().lower()
    url_db_name = (parsed.path or "").lstrip("/").strip()

    if not url_host:
        raise BootstrapValidationError(
            "Could not parse database hostname from DATABASE_URL."
        )

    if url_host in {"localhost", "127.0.0.1", "::1"}:
        raise BootstrapValidationError(
            "ABORTED: DATABASE_URL points to a local database host. "
            "Production bootstrap only runs against the remote Aiven database."
        )

    if url_host != expected_host:
        raise BootstrapValidationError(
            f"ABORTED: DATABASE_URL hostname '{url_host}' does not match "
            f"EXPECTED_DB_HOST '{expected_host}'."
        )

    if url_db_name != EXPECTED_DATABASE_NAME:
        raise BootstrapValidationError(
            f"ABORTED: DATABASE_URL database name is '{url_db_name}', "
            f"expected exactly '{EXPECTED_DATABASE_NAME}'."
        )

    with engine.connect() as conn:
        live_db_name = conn.execute(text("SELECT DATABASE()")).scalar()
        mysql_version = conn.execute(text("SELECT VERSION()")).scalar()

        if live_db_name != EXPECTED_DATABASE_NAME:
            raise BootstrapValidationError(
                f"ABORTED: Connected database is '{live_db_name}', "
                f"expected '{EXPECTED_DATABASE_NAME}'."
            )

        logger.info(
            "Verified target database connection: host=%s db=%s mysql_version=%s",
            url_host,
            live_db_name,
            mysql_version,
        )

        # Read-only check for `users` table
        users_table = conn.execute(text("SHOW TABLES LIKE 'users'")).fetchone()
        if not users_table:
            raise BootstrapValidationError(
                "ABORTED: Table 'users' does not exist in 'cancer_institute'. "
                "No automatic DDL was executed."
            )

        # Read-only check for required columns in `users`
        existing_cols = {
            row[0] for row in conn.execute(text("DESCRIBE users")).fetchall()
        }
        missing_cols = sorted(REQUIRED_USERS_COLUMNS - existing_cols)
        if missing_cols:
            raise BootstrapValidationError(
                f"ABORTED: Table 'users' is missing required columns: {missing_cols}. "
                "No automatic ALTER TABLE was executed."
            )

        logger.info(
            "Schema check PASSED (read-only): 'users' table has all %d required columns.",
            len(REQUIRED_USERS_COLUMNS),
        )


def _is_reset_authorized(args: argparse.Namespace) -> bool:
    """
    Repeated execution on an already-bootstrapped Super Admin requires BOTH:
      - CLI flag: --allow-password-reset
      - Env var:  ALLOW_SUPER_ADMIN_RESET=true
    """
    env_flag = os.getenv("ALLOW_SUPER_ADMIN_RESET", "").strip().lower() == "true"
    return bool(args.allow_password_reset and env_flag)


def _verify_staged_account_and_jwt(
    user: User,
    clean_email: str,
    raw_password: str,
    original_last_login_at: object,
) -> None:
    """
    Pre-commit verification of the staged (flushed) Super Admin record:
      1. Account attributes (`id`, `email`, `role`, `is_active`, `is_approved`).
      2. Password verification via `verify_password()`.
      3. Login schema serialization via `UserResponse.model_validate()`.
      4. Full JWT access & refresh token generation and claim validation
         (`type`, `sub`, `role`, `exp`) without calling `db.commit()` or
         mutating `last_login_at`.
    """
    if user.id is None:
        raise BootstrapValidationError(
            "VERIFICATION FAILED: Staged user record did not receive a primary key ID."
        )
    if user.email != clean_email:
        raise BootstrapValidationError(
            "VERIFICATION FAILED: Stored email does not match normalized email."
        )
    if user.role != UserRole.SUPER_ADMIN:
        raise BootstrapValidationError(
            f"VERIFICATION FAILED: Role is {user.role}, expected SUPER_ADMIN."
        )
    if not user.is_active:
        raise BootstrapValidationError("VERIFICATION FAILED: is_active is False.")
    if user.is_approved != "APPROVED":
        raise BootstrapValidationError(
            f"VERIFICATION FAILED: is_approved is {user.is_approved!r}, expected 'APPROVED'."
        )
    if user.last_login_at != original_last_login_at:
        raise BootstrapValidationError(
            "VERIFICATION FAILED: last_login_at was unexpectedly modified prior to commit."
        )

    # Verify bcrypt password hash using the application's verify_password()
    if not verify_password(raw_password, user.password_hash):
        raise BootstrapValidationError(
            "VERIFICATION FAILED: verify_password() returned False."
        )

    # Verify Pydantic UserResponse serialization used by login_user()
    serialized_user = UserResponse.model_validate(user)
    if (
        serialized_user.id != user.id
        or serialized_user.role != UserRole.SUPER_ADMIN
        or not serialized_user.is_active
        or serialized_user.is_approved != "APPROVED"
    ):
        raise BootstrapValidationError(
            "VERIFICATION FAILED: UserResponse schema validation mismatch."
        )

    # Verify JWT access and refresh token generation and full claim decoding
    expected_sub = str(user.id)
    expected_role = UserRole.SUPER_ADMIN.value
    token_data = {"sub": expected_sub, "role": expected_role}

    access_token = create_access_token(token_data)
    refresh_token = create_refresh_token(token_data)

    access_payload = decode_token(access_token)
    if not access_payload:
        raise BootstrapValidationError(
            "VERIFICATION FAILED: Generated access_token could not be decoded."
        )
    if access_payload.get("type") != "access":
        raise BootstrapValidationError(
            "VERIFICATION FAILED: access_token 'type' claim is not 'access'."
        )
    if access_payload.get("sub") != expected_sub:
        raise BootstrapValidationError(
            "VERIFICATION FAILED: access_token 'sub' claim does not match Super Admin user ID."
        )
    if access_payload.get("role") != expected_role:
        raise BootstrapValidationError(
            "VERIFICATION FAILED: access_token 'role' claim is not 'SUPER_ADMIN'."
        )
    if not access_payload.get("exp"):
        raise BootstrapValidationError(
            "VERIFICATION FAILED: access_token is missing 'exp' claim."
        )

    refresh_payload = decode_token(refresh_token)
    if not refresh_payload:
        raise BootstrapValidationError(
            "VERIFICATION FAILED: Generated refresh_token could not be decoded."
        )
    if refresh_payload.get("type") != "refresh":
        raise BootstrapValidationError(
            "VERIFICATION FAILED: refresh_token 'type' claim is not 'refresh'."
        )
    if refresh_payload.get("sub") != expected_sub:
        raise BootstrapValidationError(
            "VERIFICATION FAILED: refresh_token 'sub' claim does not match Super Admin user ID."
        )
    if refresh_payload.get("role") != expected_role:
        raise BootstrapValidationError(
            "VERIFICATION FAILED: refresh_token 'role' claim is not 'SUPER_ADMIN'."
        )
    if not refresh_payload.get("exp"):
        raise BootstrapValidationError(
            "VERIFICATION FAILED: refresh_token is missing 'exp' claim."
        )


def run_bootstrap() -> int:
    committed = False
    db = None
    try:
        args = _parse_args()
        clean_email, raw_password, default_full_name, expected_host = _validate_inputs(
            args
        )
        masked_email = _mask_email(clean_email)

        logger.info(
            "Starting Super Admin bootstrap check for target email=%s", masked_email
        )

        # Phase A: Verify exact Aiven hostname, database == 'cancer_institute', and read-only schema
        _verify_target_database_and_schema(expected_host)

        db = SessionLocal()

        # Safeguard 5: Check for duplicate or conflicting email records before any modification
        matching_users = (
            db.query(User)
            .filter(func.lower(func.trim(User.email)) == clean_email)
            .all()
        )

        if len(matching_users) > 1:
            conflict_ids = [u.id for u in matching_users]
            raise BootstrapValidationError(
                f"ABORTED: Found {len(matching_users)} conflicting user rows for "
                f"{masked_email} (user IDs: {conflict_ids}). Resolve duplicates manually."
            )

        action_taken: str
        original_last_login_at = None

        if len(matching_users) == 1:
            user = matching_users[0]
            original_last_login_at = user.last_login_at
            already_bootstrapped = (
                user.role == UserRole.SUPER_ADMIN
                and bool(user.is_active) is True
                and user.is_approved == "APPROVED"
            )

            # Block accidental repeated execution on an already-active Super Admin
            if already_bootstrapped and not _is_reset_authorized(args):
                raise BootstrapValidationError(
                    f"ABORTED: Account id={user.id} ({masked_email}) is already an active, "
                    "approved SUPER_ADMIN. To prevent accidental repeated bootstrap execution, "
                    "password overwrite is blocked. To perform an authorized password reset, "
                    "set ALLOW_SUPER_ADMIN_RESET=true and pass --allow-password-reset."
                )

            # Safeguard 4: Update only auth/authorization fields; preserve profile & relationships
            user.email = clean_email
            user.password_hash = hash_password(raw_password)
            user.role = UserRole.SUPER_ADMIN
            user.is_active = True
            user.is_approved = "APPROVED"

            action_taken = (
                "PASSWORD_RESET_ON_EXISTING_SUPER_ADMIN"
                if already_bootstrapped
                else "PROMOTED_EXISTING_ACCOUNT_TO_SUPER_ADMIN"
            )
        else:
            # Stage new Super Admin account
            user = User(
                full_name=default_full_name,
                email=clean_email,
                password_hash=hash_password(raw_password),
                role=UserRole.SUPER_ADMIN,
                is_active=True,
                is_approved="APPROVED",
            )
            db.add(user)
            original_last_login_at = None
            action_taken = "CREATED_NEW_SUPER_ADMIN"

        # Stage changes in current transaction without committing so any verification
        # failure below rolls back the entire transaction cleanly.
        db.flush()

        staged_user = (
            db.query(User)
            .filter(func.lower(func.trim(User.email)) == clean_email)
            .first()
        )
        if not staged_user:
            raise BootstrapValidationError(
                "VERIFICATION FAILED: Staged user row not found in active transaction."
            )

        # Complete all pre-commit validations (attributes, password hash, schema, full JWT claims)
        _verify_staged_account_and_jwt(
            user=staged_user,
            clean_email=clean_email,
            raw_password=raw_password,
            original_last_login_at=original_last_login_at,
        )

        # Single atomic commit after all validations succeed
        db.commit()
        committed = True
        db.refresh(staged_user)

        # Post-commit durability assertion (read-only)
        if (
            staged_user.role != UserRole.SUPER_ADMIN
            or not staged_user.is_active
            or staged_user.is_approved != "APPROVED"
            or staged_user.last_login_at != original_last_login_at
        ):
            raise BootstrapValidationError(
                "POST-COMMIT CHECK FAILED: Committed user state did not match verified state."
            )

        logger.info(
            "Bootstrap & Verification PASSED (committed): action=%s user_id=%d "
            "email=%s role=%s is_active=%s is_approved=%s preserved_profile=%s "
            "password_verify=PASS access_jwt_verify=PASS refresh_jwt_verify=PASS "
            "last_login_at_preserved=PASS",
            action_taken,
            staged_user.id,
            masked_email,
            staged_user.role.value,
            staged_user.is_active,
            staged_user.is_approved,
            bool(staged_user.researcher_profile is not None),
        )
        return 0

    except BootstrapValidationError as exc:
        if db is not None and not committed:
            db.rollback()
            logger.error(
                "Super Admin bootstrap aborted (transaction rolled back): %s", exc
            )
        else:
            logger.error(
                "Super Admin bootstrap error (post-commit, changes were already committed): %s",
                exc,
            )
        return 1

    except SQLAlchemyError as exc:
        # Never log raw SQLAlchemyError string because it can include SQL parameter bindings
        if db is not None and not committed:
            db.rollback()
            logger.error(
                "Database error during Super Admin bootstrap (transaction rolled back): "
                "error_type=%s (raw SQL details suppressed to protect credentials).",
                type(exc).__name__,
            )
        else:
            logger.error(
                "Database error after commit (changes were already committed): "
                "error_type=%s (raw SQL details suppressed to protect credentials).",
                type(exc).__name__,
            )
        return 1

    except Exception as exc:  # noqa: BLE001
        # Never log raw unexpected exception text in case it contains sensitive values
        if db is not None and not committed:
            db.rollback()
            logger.error(
                "Unexpected error during Super Admin bootstrap (transaction rolled back): "
                "error_type=%s",
                type(exc).__name__,
            )
        else:
            logger.error(
                "Unexpected error after commit (changes were already committed): "
                "error_type=%s",
                type(exc).__name__,
            )
        return 1

    finally:
        if db is not None:
            db.close()


if __name__ == "__main__":
    sys.exit(run_bootstrap())
