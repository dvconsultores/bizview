"""Argon2id password hashing and the password rules of FR-015."""
import os
import threading

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

MIN_LEN, MAX_LEN = 10, 128
_hasher = PasswordHasher()  # Argon2id, RFC 9106 low-memory profile

# Each verify costs ~64 MiB and a CPU burst. Unauthenticated sign-in requests run one even for an
# unknown email, so a burst of concurrent logins could exhaust the container's memory. Bound the
# number running at once per process; a request that waits too long is refused as busy (503).
_SLOTS = threading.BoundedSemaphore(max(1, int(os.environ.get("PASSWORD_HASH_CONCURRENCY", "4"))))
_SLOT_WAIT_SECONDS = 10.0


class HashingBusy(Exception):
    """Too many password hashes in flight; the caller answers 503."""


def _slot():
    if not _SLOTS.acquire(timeout=_SLOT_WAIT_SECONDS):
        raise HashingBusy()
    return _SLOTS


# Verified against when the email is unknown, so timing does not reveal whether it exists.
DUMMY_HASH = _hasher.hash("timing-equaliser-not-a-password")


def hash_password(password: str) -> str:
    slot = _slot()
    try:
        return _hasher.hash(password)
    finally:
        slot.release()


def verify_password(password_hash: str | None, password: str) -> bool:
    if not password_hash or not isinstance(password, str):
        # An account provisioned by Google/Telegram has no password: nothing can match it.
        # Still burn the same work so timing does not tell such accounts apart.
        password_hash = DUMMY_HASH
        password = password if isinstance(password, str) else ""
        _verify(password_hash, password)
        return False
    return _verify(password_hash, password)


def _verify(password_hash: str, password: str) -> bool:
    slot = _slot()
    try:
        return _hasher.verify(password_hash, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False
    finally:
        slot.release()


def needs_rehash(password_hash: str) -> bool:
    return _hasher.check_needs_rehash(password_hash)


def normalise_email(email: str) -> str:
    return email.strip().lower()


def password_problem(password: str, email: str, current: str | None = None) -> str | None:
    """Return the first broken rule as an error code, or None when the password is acceptable."""
    if len(password) < MIN_LEN:
        return "too_short"
    if len(password) > MAX_LEN:
        return "too_long"
    email = normalise_email(email)
    local = email.split("@", 1)[0]
    lowered = password.lower()
    if lowered == email or (len(local) >= 3 and local in lowered):
        return "contains_email"
    if current is not None and password == current:
        return "same_as_current"
    return None
