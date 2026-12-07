"""Password hashing with Argon2id (argon2-cffi's recommended settings).

Accounts made before Argon2 have scrypt hashes; they still sign in, and the router
replaces the hash with an Argon2 one at that sign-in (see needs_rehash). The same
happens to Argon2 hashes made with weaker settings than the library now recommends.
"""

import base64
import hashlib
import hmac
import secrets

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

_hasher = PasswordHasher()


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def _verify_scrypt(password: str, stored: str) -> bool:
    """`scrypt$n$r$p$salt$key`, salt and key in base64: the format used before Argon2."""
    try:
        _, n, r, p, salt, key = stored.split("$")
        expected = base64.b64decode(key)
        actual = hashlib.scrypt(
            password.encode("utf-8"),
            salt=base64.b64decode(salt),
            n=int(n),
            r=int(r),
            p=int(p),
            maxmem=64 * 1024 * 1024,
            dklen=len(expected),
        )
    except ValueError:
        return False
    return hmac.compare_digest(actual, expected)


def verify_password(password: str, stored: str) -> bool:
    if stored.startswith("scrypt$"):
        return _verify_scrypt(password, stored)
    try:
        return _hasher.verify(stored, password)
    except (VerificationError, InvalidHashError):
        return False


def needs_rehash(stored: str) -> bool:
    """True for an old scrypt hash, or an Argon2 one made with outdated settings."""
    return stored.startswith("scrypt$") or _hasher.check_needs_rehash(stored)


# Checked against when the username doesn't exist, so a wrong username takes as long
# as a wrong password and response times don't reveal which usernames are taken.
DUMMY_HASH = hash_password(secrets.token_urlsafe(16))
