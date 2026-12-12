from app.auth.models import User

ANONYMOUS = "Anonymous"


def author_label(user: User) -> str:
    """How `user` is shown on what they write now (unless they post anonymously)."""
    return user.username
