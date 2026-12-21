-- Stored routine equivalents, retaining MySQL arguments and result shapes.

CREATE FUNCTION public.sp_actualizar_comando(p_id_comando integer, p_nombre text, p_codigo integer, p_descripcion text, p_activo integer)
RETURNS void
LANGUAGE sql VOLATILE
SET search_path = pg_catalog, public
AS $routine$
UPDATE comandos
    SET nombre=p_nombre,
        codigo=p_codigo,
        descripcion=p_descripcion,
        activo=p_activo
    WHERE id_comando=p_id_comando;
$routine$;

CREATE FUNCTION public.sp_actualizar_demo(p_id_demo integer, p_nombre text, p_descripcion text, p_activo integer)
RETURNS void
LANGUAGE sql VOLATILE
SET search_path = pg_catalog, public
AS $routine$
UPDATE demos
       SET nombre=p_nombre,
           descripcion=p_descripcion,
           activo=p_activo
     WHERE id_demo=p_id_demo;
$routine$;

CREATE FUNCTION public.sp_actualizar_estado(p_id_vehiculo integer, p_id_comando integer, p_conectado integer)
RETURNS void
LANGUAGE sql VOLATILE
SET search_path = pg_catalog, public
AS $routine$
INSERT INTO estado_vehiculo(id_vehiculo,id_comando,conectado)
    VALUES(p_id_vehiculo,p_id_comando,p_conectado)
    ON CONFLICT (id_vehiculo) DO UPDATE SET
      id_comando=EXCLUDED.id_comando,
      conectado=EXCLUDED.conectado,
      fecha_actualizacion=CURRENT_TIMESTAMP;
$routine$;

CREATE FUNCTION public.sp_actualizar_movimiento_demo(p_id_demo_movimiento integer, p_id_comando integer, p_orden integer, p_duracion_ms integer, p_pausa_ms integer)
RETURNS void
LANGUAGE sql VOLATILE
SET search_path = pg_catalog, public
AS $routine$
UPDATE demo_movimientos
       SET id_comando=p_id_comando,
           orden=p_orden,
           duracion_ms=p_duracion_ms,
           pausa_ms=p_pausa_ms
     WHERE id_demo_movimiento=p_id_demo_movimiento;
$routine$;

CREATE FUNCTION public.sp_actualizar_vehiculo(p_id_vehiculo integer, p_nombre text, p_modelo text, p_descripcion text, p_microcontrolador text, p_activo integer)
RETURNS void
LANGUAGE sql VOLATILE
SET search_path = pg_catalog, public
AS $routine$
UPDATE vehiculos
       SET nombre=p_nombre,
           modelo=p_modelo,
           descripcion=p_descripcion,
           microcontrolador=p_microcontrolador,
           activo=p_activo
     WHERE id_vehiculo=p_id_vehiculo;
$routine$;

CREATE FUNCTION public.sp_agregar_movimiento_demo(p_id_demo integer, p_id_comando integer, p_orden integer, p_duracion_ms integer, p_pausa_ms integer)
RETURNS TABLE (id_demo_movimiento int)
LANGUAGE sql VOLATILE
SET search_path = pg_catalog, public
AS $routine$
INSERT INTO demo_movimientos
      (id_demo,id_comando,orden,duracion_ms,pausa_ms)
    VALUES
      (p_id_demo,p_id_comando,p_orden,p_duracion_ms,p_pausa_ms)
RETURNING demo_movimientos.id_demo_movimiento;
$routine$;

CREATE FUNCTION public.sp_crear_comando(p_id_vehiculo integer, p_nombre text, p_codigo integer, p_descripcion text)
RETURNS TABLE (id_comando int)
LANGUAGE sql VOLATILE
SET search_path = pg_catalog, public
AS $routine$
INSERT INTO comandos(id_vehiculo,nombre,codigo,descripcion)
    VALUES(p_id_vehiculo,p_nombre,p_codigo,p_descripcion)
RETURNING comandos.id_comando;
$routine$;

CREATE FUNCTION public.sp_crear_demo(p_id_vehiculo integer, p_nombre text, p_descripcion text)
RETURNS TABLE (id_demo int)
LANGUAGE sql VOLATILE
SET search_path = pg_catalog, public
AS $routine$
INSERT INTO demos(id_vehiculo,nombre,descripcion)
    VALUES(p_id_vehiculo,p_nombre,p_descripcion)
RETURNING demos.id_demo;
$routine$;

CREATE FUNCTION public.sp_crear_vehiculo(p_nombre text, p_modelo text, p_descripcion text, p_microcontrolador text)
RETURNS TABLE (id_vehiculo int)
LANGUAGE sql VOLATILE
SET search_path = pg_catalog, public
AS $routine$
INSERT INTO vehiculos(nombre, modelo, descripcion, microcontrolador)
    VALUES(p_nombre, p_modelo, p_descripcion, p_microcontrolador)
RETURNING vehiculos.id_vehiculo;
$routine$;

CREATE FUNCTION public.sp_eliminar_comando(p_id_comando integer)
RETURNS void
LANGUAGE sql VOLATILE
SET search_path = pg_catalog, public
AS $routine$
DELETE FROM comandos WHERE id_comando=p_id_comando;
$routine$;

CREATE FUNCTION public.sp_eliminar_demo(p_id_demo integer)
RETURNS void
LANGUAGE sql VOLATILE
SET search_path = pg_catalog, public
AS $routine$
DELETE FROM demos WHERE id_demo=p_id_demo;
$routine$;

CREATE FUNCTION public.sp_eliminar_movimiento_demo(p_id_demo_movimiento integer)
RETURNS void
LANGUAGE sql VOLATILE
SET search_path = pg_catalog, public
AS $routine$
DELETE FROM demo_movimientos
     WHERE id_demo_movimiento=p_id_demo_movimiento;
$routine$;

CREATE FUNCTION public.sp_eliminar_vehiculo(p_id_vehiculo integer)
RETURNS void
LANGUAGE sql VOLATILE
SET search_path = pg_catalog, public
AS $routine$
DELETE FROM vehiculos WHERE id_vehiculo=p_id_vehiculo;
$routine$;

CREATE FUNCTION public.sp_obtener_comandos_vehiculo(p_id_vehiculo integer)
RETURNS SETOF comandos
LANGUAGE sql STABLE
SET search_path = pg_catalog, public
AS $routine$
SELECT * FROM comandos
    WHERE id_vehiculo=p_id_vehiculo
    ORDER BY codigo;
$routine$;

CREATE FUNCTION public.sp_obtener_demos(p_id_vehiculo integer)
RETURNS SETOF demos
LANGUAGE sql STABLE
SET search_path = pg_catalog, public
AS $routine$
SELECT * FROM demos
     WHERE id_vehiculo=p_id_vehiculo
     ORDER BY id_demo;
$routine$;

CREATE FUNCTION public.sp_obtener_estado(p_id_vehiculo integer)
RETURNS TABLE (id_vehiculo int, vehiculo varchar, id_comando int, comando varchar, codigo int, conectado smallint, fecha_actualizacion timestamp)
LANGUAGE sql STABLE
SET search_path = pg_catalog, public
AS $routine$
SELECT e.id_vehiculo, v.nombre AS vehiculo,
           e.id_comando, c.nombre AS comando, c.codigo,
           e.conectado, e.fecha_actualizacion
      FROM estado_vehiculo e
      JOIN vehiculos v ON v.id_vehiculo=e.id_vehiculo
 LEFT JOIN comandos c ON c.id_comando=e.id_comando
     WHERE e.id_vehiculo=p_id_vehiculo;
$routine$;

CREATE FUNCTION public.sp_obtener_historial(p_id_vehiculo integer)
RETURNS TABLE (id_historial bigint, id_vehiculo int, comando varchar, codigo int, fecha_hora timestamp, origen varchar)
LANGUAGE sql STABLE
SET search_path = pg_catalog, public
AS $routine$
SELECT h.id_historial, h.id_vehiculo,
           c.nombre AS comando, c.codigo,
           h.fecha_hora, h.origen
      FROM historial_comandos h
 LEFT JOIN comandos c ON c.id_comando=h.id_comando
     WHERE h.id_vehiculo=p_id_vehiculo
     ORDER BY h.fecha_hora DESC NULLS LAST, h.id_historial DESC;
$routine$;

CREATE FUNCTION public.sp_obtener_movimientos_demo(p_id_demo integer)
RETURNS TABLE (id_demo_movimiento int, orden int, id_comando int, comando varchar, codigo int, duracion_ms bigint, pausa_ms bigint)
LANGUAGE sql STABLE
SET search_path = pg_catalog, public
AS $routine$
SELECT dm.id_demo_movimiento, dm.orden,
           dm.id_comando, c.nombre AS comando, c.codigo,
           dm.duracion_ms, dm.pausa_ms
      FROM demo_movimientos dm
      JOIN comandos c ON c.id_comando=dm.id_comando
     WHERE dm.id_demo=p_id_demo
     ORDER BY dm.orden;
$routine$;

CREATE FUNCTION public.sp_obtener_vehiculo(p_id_vehiculo integer)
RETURNS SETOF vehiculos
LANGUAGE sql STABLE
SET search_path = pg_catalog, public
AS $routine$
SELECT * FROM vehiculos WHERE id_vehiculo = p_id_vehiculo;
$routine$;

CREATE FUNCTION public.sp_obtener_vehiculos()
RETURNS SETOF vehiculos
LANGUAGE sql STABLE
SET search_path = pg_catalog, public
AS $routine$
SELECT * FROM vehiculos ORDER BY id_vehiculo;
$routine$;

CREATE FUNCTION public.sp_registrar_historial(p_id_vehiculo integer, p_id_comando integer, p_origen text)
RETURNS void
LANGUAGE sql VOLATILE
SET search_path = pg_catalog, public
AS $routine$
INSERT INTO historial_comandos(id_vehiculo,id_comando,origen)
    VALUES(p_id_vehiculo,p_id_comando,p_origen);
$routine$;
