"""Password hashing with the standard library's scrypt (no extra dependency)."""

import base64
import hashlib
import hmac
import secrets

# scrypt cost: 2**14 rounds, 16 MiB of memory. Stored with each hash, so it can be
# raised later without breaking existing passwords.
_N, _R, _P = 2**14, 8, 1
_KEY_BYTES = 32


def _b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


def _scrypt(password: str, salt: bytes, n: int, r: int, p: int) -> bytes:
    return hashlib.scrypt(password.encode("utf-8"), salt=salt, n=n, r=r, p=p, maxmem=64 * 1024 * 1024, dklen=_KEY_BYTES)


def hash_password(password: str) -> str:
    """`scrypt$n$r$p$salt$key`, salt and key in base64."""
    salt = secrets.token_bytes(16)
    key = _scrypt(password, salt, _N, _R, _P)
    return f"scrypt${_N}${_R}${_P}${_b64(salt)}${_b64(key)}"


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, n, r, p, salt, key = stored.split("$")
        if scheme != "scrypt":
            return False
        expected = base64.b64decode(key)
        actual = _scrypt(password, base64.b64decode(salt), int(n), int(r), int(p))
    except ValueError:
        return False
    return hmac.compare_digest(actual, expected)


# Checked against when the username doesn't exist, so a wrong username takes as long
# as a wrong password and response times don't reveal which usernames are taken.
DUMMY_HASH = hash_password(secrets.token_urlsafe(16))
