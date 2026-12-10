"""Small schema changes `create_all` can't make: it creates missing tables, but never
adds a column to a table that already exists. Until the project moves to Alembic,
each added column is listed here and added at startup if it's missing.
"""

from sqlalchemy import Engine, inspect, text

# (table, column, SQL type and constraint). Nullable or with a default, so existing rows stay valid.
ADDED_COLUMNS = [
    ("interview_sessions", "user_id", "INTEGER REFERENCES users(id)"),
    ("coding_sessions", "user_id", "INTEGER REFERENCES users(id)"),
    ("users", "name", "VARCHAR(100)"),
    ("community_comments", "reply_to_id", "INTEGER"),
    ("community_posts", "featured", "BOOLEAN NOT NULL DEFAULT FALSE"),
    ("applications", "pinned_at", "TIMESTAMP WITH TIME ZONE"),
    ("resume_versions", "typst_source", "TEXT"),
    ("applications", "position", "INTEGER"),
]


# Section ids that were renamed: (table, column, old value, new value). "experience" became
# "life" when the community grew from three sections to six.
RENAMED_VALUES = [
    ("community_posts", "section", "experience", "life"),
]


def rename_old_values(engine: Engine) -> None:
    tables = set(inspect(engine).get_table_names())
    with engine.begin() as conn:
        for table, column, old, new in RENAMED_VALUES:
            if table in tables:
                conn.execute(text(f"UPDATE {table} SET {column} = :new WHERE {column} = :old"), {"old": old, "new": new})


def add_missing_columns(engine: Engine) -> None:
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    with engine.begin() as conn:
        for table, column, sql_type in ADDED_COLUMNS:
            if table in tables and column not in {c["name"] for c in inspector.get_columns(table)}:
                conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {sql_type}"))
                conn.execute(text(f"CREATE INDEX IF NOT EXISTS ix_{table}_{column} ON {table} ({column})"))
