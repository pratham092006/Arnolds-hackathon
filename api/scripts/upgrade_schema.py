"""Additive development schema upgrade; production uses reviewed migrations."""

from sqlalchemy import inspect, text

from app.db import engine, init_db


def main():
    init_db()
    columns = {column["name"] for column in inspect(engine).get_columns("evidence")}
    if "uploaded_by_id" not in columns:
        with engine.begin() as connection:
            connection.execute(text("ALTER TABLE evidence ADD COLUMN uploaded_by_id INTEGER REFERENCES users(id)"))
    print("Development schema ready; existing ownerless evidence remains private")


if __name__ == "__main__":
    main()
