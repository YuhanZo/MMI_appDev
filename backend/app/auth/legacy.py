"""Replaces the `users` table of the first prototype (an unused email-only table).

`create_all` never changes an existing table, so a dev.db made before accounts
existed would keep the old `users` table. It was never written to, so it is
dropped (with the equally unused `profiles` table) when empty, and recreated by
`create_all`. If it holds rows, startup stops rather than lose them.
"""

from sqlalchemy import Engine, inspect, text


class LegacyTableError(RuntimeError):
    pass


def drop_unused_legacy_tables(engine: Engine) -> None:
    inspector = inspect(engine)
    tables = inspector.get_table_names()
    if "users" not in tables or "username" in {c["name"] for c in inspector.get_columns("users")}:
        return

    old = [t for t in ("profiles", "users") if t in tables]  # profiles references users: drop it first
    cascade = " CASCADE" if engine.dialect.name == "postgresql" else ""  # search_logs references users
    with engine.begin() as conn:
        for table in old:
            if conn.execute(text(f"SELECT COUNT(*) FROM {table}")).scalar():
                raise LegacyTableError(
                    f"The database has an old `{table}` table with rows in it. Accounts need a new "
                    "`users` table; back up and remove the old one, then restart."
                )
        for table in old:
            conn.execute(text(f"DROP TABLE {table}{cascade}"))
