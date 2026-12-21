from psycopg import sql
from psycopg.errors import ForeignKeyViolation

from app.core.database import Database
from app.core.errors import DatabaseUnavailable, ServiceError


class ProcedureRepository:
    """Acceso común a SP con valores enlazados y resultados completos."""

    def __init__(self, database: Database):
        self.database = database

    @staticmethod
    def _call(connection, procedure: str, args: tuple) -> list[dict]:
        # Los nombres son constantes del código, nunca entradas del usuario.
        if getattr(connection, "is_postgres", False) is True:
            query = sql.SQL("SELECT * FROM {}.{}({})").format(
                sql.Identifier("public"), sql.Identifier(procedure),
                sql.SQL(", ").join(sql.Placeholder() for _ in args),
            )
            try:
                with connection.cursor(dictionary=True) as cursor:
                    cursor.execute(query, tuple(int(v) if isinstance(v, bool) else v for v in args))
                    return cursor.fetchall()
            except ForeignKeyViolation:
                if procedure.startswith("sp_eliminar_"):
                    raise ServiceError(409, "No se puede eliminar o actualizar: existen registros relacionados.") from None
                raise
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.callproc(procedure, args)
            rows = []
            for result in cursor.stored_results():
                try:
                    rows.extend(result.fetchall())
                finally:
                    result.close()
            return rows
        finally:
            cursor.close()

    @staticmethod
    def _created_id(connection, rows: list[dict], key: str) -> int:
        if rows and key in rows[0]:
            value = rows[0][key]
        elif getattr(connection, "is_postgres", False) is True:
            raise DatabaseUnavailable()
        else:
            # sp_agregar_movimiento_demo no devuelve ID. LAST_INSERT_ID pertenece
            # a ESTA conexión, por lo que no se cruza con inserciones de otros clientes.
            cursor = connection.cursor(dictionary=True)
            try:
                cursor.execute("SELECT LAST_INSERT_ID() AS nuevo_id")
                value = cursor.fetchone()["nuevo_id"]
            finally:
                cursor.close()
        if value is None or int(value) <= 0:
            raise DatabaseUnavailable()
        return int(value)
