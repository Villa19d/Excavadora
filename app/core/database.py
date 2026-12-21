from contextlib import contextmanager
from collections.abc import Iterator
from pathlib import Path

import mysql.connector
from mysql.connector.abstracts import MySQLConnectionAbstract
import psycopg
from psycopg.conninfo import conninfo_to_dict
from psycopg.rows import dict_row, tuple_row

from app.core.config import PROJECT_ROOT, Settings
from app.core.errors import DatabaseUnavailable, ServiceError


class PostgresCursor(psycopg.Cursor):
    is_postgres = True


class PostgresConnection:
    is_postgres = True

    def __init__(self, connection):
        self._connection = connection

    def cursor(self, *, dictionary=False):
        return self._connection.cursor(row_factory=dict_row if dictionary else tuple_row)


class Database:
    """Una conexión por unidad de trabajo; nunca se comparte entre hilos."""

    def __init__(self, settings: Settings):
        self.settings = settings

    @contextmanager
    def transaction(self, *, write: bool = False) -> Iterator[MySQLConnectionAbstract | PostgresConnection]:
        if self.settings.database_url.get_secret_value():
            with self._postgres_transaction(write=write) as connection:
                yield connection
            return
        if not self.settings.mysql_password.get_secret_value():
            raise ServiceConfigError()
        tls_options = {}
        if self.settings.mysql_ssl_ca.strip():
            ca_path = Path(self.settings.mysql_ssl_ca.strip()).expanduser()
            if not ca_path.is_absolute():
                ca_path = PROJECT_ROOT / ca_path
            if not ca_path.is_file():
                raise ServiceConfigError("Configura MYSQL_SSL_CA con un archivo de certificado CA existente.")
            tls_options = {
                "ssl_ca": str(ca_path),
                "ssl_verify_cert": True,
                "ssl_verify_identity": True,
            }
        connection = None
        try:
            connection = mysql.connector.connect(
                host=self.settings.mysql_host,
                port=self.settings.mysql_port,
                user=self.settings.mysql_user,
                password=self.settings.mysql_password.get_secret_value(),
                database=self.settings.mysql_database,
                autocommit=False,
                connection_timeout=5,
                read_timeout=5,
                write_timeout=5,
                use_pure=True,
                **tls_options,
            )
            # Las lecturas de conectado participan en la transacción de escritura.
            connection.start_transaction(
                isolation_level="SERIALIZABLE" if write else "REPEATABLE READ",
                readonly=not write,
            )
            yield connection
            connection.commit()
        except mysql.connector.Error as exc:
            if connection is not None:
                try:
                    connection.rollback()
                except mysql.connector.Error:
                    pass
            # No exponer mensajes del driver (servidor, usuario o SQL internos).
            if exc.errno == 1062:
                raise ServiceError(409, "Ya existe un registro con esos valores únicos.") from None
            if exc.errno == 1451:
                raise ServiceError(409, "No se puede eliminar o actualizar: existen registros relacionados.") from None
            if exc.errno in (1452, 1048, 1264, 1406):
                raise ServiceError(422, "Los datos no cumplen las restricciones de la base de datos.") from None
            if exc.errno in (1205, 1213):
                raise ServiceError(409, "Conflicto entre transacciones. Consulta el recurso antes de reintentar.") from None
            raise DatabaseUnavailable() from None
        except BaseException:
            if connection is not None:
                try:
                    connection.rollback()
                except mysql.connector.Error:
                    pass
            raise
        finally:
            if connection is not None:
                try:
                    connection.close()
                except mysql.connector.Error:
                    pass


    @contextmanager
    def _postgres_transaction(self, *, write: bool) -> Iterator[PostgresConnection]:
        dsn = self.settings.database_url.get_secret_value()
        if not dsn.startswith(("postgresql://", "postgres://")):
            raise ServiceConfigError("Configura DATABASE_URL como URL de PostgreSQL.")
        ca = self.settings.postgres_ssl_root_cert
        if not ca or (ca != "system" and not Path(ca).is_file()):
            raise ServiceConfigError("Configura POSTGRES_SSL_ROOT_CERT con una CA válida.")
        try:
            host = conninfo_to_dict(dsn).get("host", "")
            if not host or any(not part or part.startswith(("/", "@")) for part in host.split(",")):
                raise ServiceConfigError("DATABASE_URL requiere un host TCP para verificar TLS.")
            with psycopg.connect(
                dsn, sslmode="verify-full", sslrootcert=ca, gssencmode="disable",
                connect_timeout=5, cursor_factory=PostgresCursor,
                options="-c timezone=UTC -c statement_timeout=10000 -c lock_timeout=5000",
            ) as connection:
                connection.isolation_level = (
                    psycopg.IsolationLevel.SERIALIZABLE if write else psycopg.IsolationLevel.REPEATABLE_READ
                )
                connection.read_only = not write
                yield PostgresConnection(connection)
        except psycopg.Error as exc:
            code = exc.sqlstate
            if code == "23505":
                raise ServiceError(409, "Ya existe un registro con esos valores únicos.") from None
            if code in {"23503", "23502", "23514", "22001", "22003", "22P02"}:
                raise ServiceError(422, "Los datos no cumplen las restricciones de la base de datos.") from None
            if code in {"40001", "40P01", "55P03"}:
                raise ServiceError(409, "Conflicto entre transacciones. Consulta el recurso antes de reintentar.") from None
            raise DatabaseUnavailable() from None


class ServiceConfigError(DatabaseUnavailable):
    def __init__(self, detail: str = "Configura MYSQL_PASSWORD personalmente en .env y reinicia la API."):
        super().__init__()
        self.detail = detail
