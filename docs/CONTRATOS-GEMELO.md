# Contratos utilizados por el gemelo

Se inspeccionaron las fuentes de `main` (`31449c9`), no una respuesta en vivo de AWS. No se agregan rutas, tablas ni procedimientos almacenados. La referencia completa de administración y las 21 operaciones de procedimientos sigue en la documentación existente; 21 procedimientos no implica que haya exactamente 21 rutas HTTP.

| Canal / método | Ruta / acción | JSON utilizado | Autenticación y sentido |
| --- | --- | --- | --- |
| GET HTTPS | `/admin/vehiculos/{id}/comandos` | Respuesta: filas con `id_comando`, `codigo`, `activo`. | Bearer del usuario autorizado o código de control. Se excluyen códigos inactivos/ambiguos. |
| GET HTTPS | `/vehiculos/{id}/dispositivo` | Respuesta: `conectado`, `listo` y estado del canal. | Bearer. Informativo; no exige placa conectada para abrir el visor. |
| GET HTTPS | `/salud` | `{"api":"disponible","rds":"disponible"}` o estado RDS no disponible. | Consulta de salud existente; el resultado se usa como evidencia, no se inventa a partir de WSS. |
| WSS | `/ws/vehiculos/{id}` | Subprotocolos: `iot-control` y `token.<base64url(token)>`. | Reutiliza `VehicleApi`, permisos por unidad y configuración existente. No se incluye el secreto en URL. |
| WSS | Misma ruta, segundo socket | Subprotocolos: `iot-monitor` y `token.<base64url(token)>`. | Observa eventos y trazas; su pérdida también desarma REAL. |
| WSS control | `entrada` | `{"id":N,"accion":"entrada","datos":{"codigo":2,"intencion":N,"duracion_ms":450}}` | Orden de movimiento acotada. No espera una placa para que la API acepte el comando. No confirma por sí misma ejecución física. |
| WSS control | `entrada` con cero | `{"id":N,"accion":"entrada","datos":{"codigo":0,"intencion":N}}` | Liberación al soltar entrada. El cero no se inventa como fila en RDS. |
| WSS control | `liberar` | `{"id":N,"accion":"liberar","datos":{}}` | Parada prioritaria de la sesión. |
| DELETE HTTPS | `/vehiculos/{id}/control` | Sin cuerpo, parada global autenticada documentada. | Bearer. Se intenta junto con la liberación WSS en STOP. |

La ruta existente `POST /vehiculos/{id}/movimientos` registra en RDS y emite `movimiento_individual`; no envía órdenes físicas. El mando actual envía `entrada` por WSS. Se conserva ese contrato para no confundir registro REST con control mecánico ni introducir una ruta ficticia. La práctica REST del control original sigue disponible sin alteraciones.

## Eventos de observación

| Tipo | Datos relevantes | Tratamiento |
| --- | --- | --- |
| `estado`, `historial` | Snapshot y últimas filas. | No animar ni reproducir. La pose sigue desconocida sin sensores. |
| `orden_recibida` | `codigo`, `intencion`, `marca_temporal`. | Mostrar solicitado; todavía no animar. |
| `orden_sin_envio` | `codigo`, `duracion_ms`, `marca_temporal`. | Animación estimada y acotada con indicación sin envío a placa. |
| `trama_dispositivo` API → ESP8266 | `trama.tipo`, `codigo`, `seq`, `ttl_ms`, `demo_ms`. | Animar órdenes y parar ante `parar`; renovar plazo con `latido`. |
| `trama_dispositivo` ESP8266 → API | Salida reportada y datos del protocolo. | Informar; no inferir ángulo o desplazamiento físico medido. |
| `movimiento_individual`, `demo_movimiento` | `codigo`, fecha, duración y estado reportado. | Estimar si no se acaba de procesar una trama equivalente. |
| `error`, `demo_cancelada`, `demo_finalizada` | Tipo y fecha. | Detener animación. |

Las trazas del servidor actual no incluyen `id_vehiculo`. El adaptador les añade exclusivamente el identificador de la sala autenticada a la que se suscribió este socket. Un evento con identificador explícito diferente se rechaza. El sincronizador recibe siempre un identificador y también rechaza eventos anónimos fuera de ese adaptador.

Los eventos se deduplican por tipo, fecha, secuencia, intención y datos de comando. La ventana temporal de dos segundos evita reproducir mensajes históricos; requiere relojes razonablemente sincronizados. No hay telemetría angular que permita recuperar una pose absoluta al reconectar.
