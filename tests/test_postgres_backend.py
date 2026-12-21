import unittest
from unittest.mock import MagicMock, patch

import psycopg
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.database import Database
from app.core.errors import DatabaseUnavailable, ServiceError
from app.main import create_app
from app.repositories import dialect
from app.repositories.procedures import ProcedureRepository


class PostgresBackendTests(unittest.TestCase):
    def settings(self, **kwargs):
        return Settings(_env_file=None, **kwargs)

    def test_tls_mode_is_explicit_and_read_transactions_are_read_only(self):
        dsn = "postgresql://app:test-only@db.example/db?sslmode=disable"
        with patch("app.core.database.psycopg.connect") as connect:
            with Database(self.settings(database_url=dsn)).transaction() as conn:
                self.assertTrue(conn.is_postgres)
            self.assertEqual(connect.call_args.kwargs["sslmode"], "verify-full")
            self.assertEqual(connect.call_args.kwargs["sslrootcert"], "system")
            raw = connect.return_value.__enter__.return_value
            self.assertTrue(raw.read_only)
            self.assertEqual(raw.isolation_level, psycopg.IsolationLevel.REPEATABLE_READ)

    def test_write_transaction_preserves_serializable_and_does_not_leak_driver_detail(self):
        with patch("app.core.database.psycopg.connect") as connect:
            with self.assertRaises(ServiceError) as err:
                with Database(self.settings(database_url="postgresql://u:test-only@db.example/db")).transaction(write=True):
                    raise psycopg.errors.UniqueViolation("driver details")
            raw = connect.return_value.__enter__.return_value
            self.assertFalse(raw.read_only)
            self.assertEqual(raw.isolation_level, psycopg.IsolationLevel.SERIALIZABLE)
            self.assertEqual(err.exception.status_code, 409)
            self.assertNotIn("driver details", err.exception.detail)
            self.assertIs(connect.return_value.__exit__.call_args.args[0], psycopg.errors.UniqueViolation)

    def test_dsn_does_not_allow_unix_socket_tls_bypass(self):
        with patch("app.core.database.psycopg.connect") as connect:
            with self.assertRaises(DatabaseUnavailable):
                with Database(self.settings(database_url="postgresql:///test?host=%2Ftmp")).transaction():
                    pass
            connect.assert_not_called()

    def test_pg_function_binds_arguments_and_returns_native_rows(self):
        conn = MagicMock(is_postgres=True)
        cursor = conn.cursor.return_value.__enter__.return_value
        cursor.fetchall.return_value = [{"id_demo_movimiento": 4}]
        rows = ProcedureRepository._call(conn, "sp_agregar_movimiento_demo", (1, 2, 3, True))
        query, params = cursor.execute.call_args.args
        self.assertEqual(query.as_string(), 'SELECT * FROM "public"."sp_agregar_movimiento_demo"(%s, %s, %s, %s)')
        self.assertEqual(params, (1, 2, 3, 1))
        self.assertIs(type(params[3]), int)
        self.assertEqual(ProcedureRepository._created_id(conn, rows, "id_demo_movimiento"), 4)

    def test_dialect_returning_and_optional_panel(self):
        cur = MagicMock(is_postgres=True)
        cur.fetchone.return_value = {"test_id": 13}
        self.assertEqual(dialect.insert_id(cur, "INSERT INTO test(val) VALUES (%s)", (1,), "test_id"), 13)
        self.assertIn("RETURNING test_id", cur.execute.call_args.args[0])
        for enabled in (False, True):
            app = create_app(self.settings(servir_panel=enabled))
            with TestClient(app) as client, patch.object(Database, "transaction", side_effect=AssertionError("DB not allowed")):
                self.assertEqual(client.get("/panel/").status_code, 200 if enabled else 404)
                self.assertEqual(client.get("/healthz").json(), {"status": "ok"})
                self.assertEqual(client.get("/openapi.json").status_code, 200)
