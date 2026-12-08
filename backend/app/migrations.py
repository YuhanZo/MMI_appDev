"""Small schema changes `create_all` can't make: it creates missing tables, but never
adds a column to a table that already exists. Until the project moves to Alembic,
each added column is listed here and added at startup if it's missing.
"""

from sqlalchemy import Engine, inspect, text

# (table, column, SQL type and constraint). Only nullable columns, so existing rows stay valid.
ADDED_COLUMNS = [
    ("interview_sessions", "user_id", "INTEGER REFERENCES users(id)"),
    ("coding_sessions", "user_id", "INTEGER REFERENCES users(id)"),
    ("users", "name", "VARCHAR(100)"),
    ("community_comments", "reply_to_id", "INTEGER"),
]


def add_missing_columns(engine: Engine) -> None:
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    with engine.begin() as conn:
        for table, column, sql_type in ADDED_COLUMNS:
            if table in tables and column not in {c["name"] for c in inspector.get_columns(table)}:
                conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {sql_type}"))
                conn.execute(text(f"CREATE INDEX IF NOT EXISTS ix_{table}_{column} ON {table} ({column})"))
