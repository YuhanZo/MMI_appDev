"""How people appear in the community: by their username, or as "Anonymous" when they
choose to post anonymously. The name is kept with each post and reply when written.

Anonymous hides the author from other members only: every post and reply keeps its
author's user_id, so the site's admins can still tell who wrote it.

Posts and replies written before usernames were shown keep the label they had then (the
author's Profile: target role and school), or "Anonymous" when that Profile was empty.
"""

from app.auth.models import User

ANONYMOUS = "Anonymous"


def author_label(user: User) -> str:
    """How `user` is shown on what they write now (unless they post anonymously)."""
    return user.username
