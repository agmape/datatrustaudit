"""An already migrated database can start without schema-creation privileges."""
from sqlalchemy import event

from datatrust import db as dtdb


def test_current_database_needs_no_ddl_on_restart(fresh_db):
    def deny_ddl(_conn, _cursor, statement, _parameters, _context, _many):
        if statement.lstrip().upper().startswith(("CREATE ", "ALTER ", "DROP ")):
            raise AssertionError("Production runtime must not need schema-creation privileges")

    event.listen(fresh_db, "before_cursor_execute", deny_ddl)
    try:
        assert dtdb.run_migrations(fresh_db) == []
        with fresh_db.connect() as conn:
            assert conn.exec_driver_sql("SELECT COUNT(*) FROM schema_migrations").scalar_one() == len(list(dtdb.MIGRATIONS_DIR.glob("*.sql")))
    finally:
        event.remove(fresh_db, "before_cursor_execute", deny_ddl)
