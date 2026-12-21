"""Explicit dialect differences for transactional repositories."""
PG_UTC = "(clock_timestamp() AT TIME ZONE 'UTC')"


def postgres(cursor):
    return getattr(cursor, "is_postgres", False) is True


def utc(cursor, *, micros=False):
    if postgres(cursor):
        return PG_UTC if micros else f"date_trunc('second', {PG_UTC})"
    return "UTC_TIMESTAMP(6)" if micros else "UTC_TIMESTAMP()"


def find_text(cursor, column):
    if postgres(cursor):
        return f'strpos(lower(unaccent({column})) COLLATE "C", lower(unaccent(%s)))>0'
    return f"LOCATE(%s,{column})>0"


def lock(cursor, tables):
    return f"FOR UPDATE OF {tables}" if postgres(cursor) else "FOR UPDATE"


def insert_id(cursor, query, params, id_column):
    if postgres(cursor):
        cursor.execute(f"{query} RETURNING {id_column}", params)
        return cursor.fetchone()[id_column]
    cursor.execute(query, params)
    return cursor.lastrowid
