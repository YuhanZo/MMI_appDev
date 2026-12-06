"""Accounts and sign-in.

Other features depend only on `app.auth.deps` (`current_user`, `optional_user`) and on
`app.auth.models.User` for type hints; how passwords and sessions work stays in here,
so adding email sign-up or SSO later changes this package only.
"""
