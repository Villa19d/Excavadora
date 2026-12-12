# Práctica 5.4 · Gemelo digital de la excavadora

## Estado

Versión preparada para integrarse en la rama principal **`main`**, basada en su revisión del 8 de diciembre de 2026 (`31449c9`). El propietario confirmó un **largo total aproximado de 20 cm**. Las dimensiones de las piezas se definen en el código; no se pide llenar un formulario de medidas ni se modifica el esquema de RDS. La preparación local no implica que ya se haya subido o desplegado.

El largo procede del propietario. El 9 de diciembre se recibieron seis fotografías de la propia excavadora: perspectivas de ambos lados, vista superior, trasera y dos perfiles adicionales. Se adaptaron la carrocería naranja con parte trasera redondeada, cabina blanca adelantada con rejilla gris y baliza, cubierta de motor y barandillas grises, orugas oscuras con cubiertas laterales, brazos de dos placas, cucharón metálico cóncavo con seis dientes y rótulos 970/TOP, TRUCK y EXCAVATOR. Los textos se forman con geometría vectorial compacta, sin fuentes ni texturas externas. Las fotos no se publican en el repositorio.

Los dos perfiles permiten añadir bordes y paneles en relieve a las orugas, aros y tornillos de sus ruedas extremas, tacos de goma con resalte, franjas grises laterales, rejilla de rombos y ranuras de ventilación diferenciadas por lado, ventanilla trasera curva, bisagras y escalón de cabina. El cucharón añade nervaduras y placas laterales, pernos y dos bielas rígidas. La unión de estas bielas se calcula con una intersección de circunferencias para conservar longitudes y pasadores durante el giro visual. Sus dimensiones son estimadas, no una identificación exacta de la transmisión real.

Las proporciones se estiman a partir de las fotografías. Límites y velocidades todavía son supuestos de desarrollo pendientes de calibración. No se afirma un error dimensional menor al 5 %, una velocidad calibrada o una posición física medida. Las piezas ocultas y la mecánica interna se simplifican.

## Uso local

En una copia completa del repositorio, con Node.js y Python instalados:

```powershell
node control-iot/build.mjs
python -m http.server 8765 --bind 127.0.0.1 --directory control-iot/dist
```

Abre `http://127.0.0.1:8765/gemelo.html`. Para compilar contra AWS, define `IOT_API_URL` con el origen HTTPS vigente y conserva `IOT_COMERCIAL_HABILITADO` e `IOT_VEHICLE_ID` del despliegue existente. La página también se incorpora a la compilación de Vercel y de Pages.

El arranque predeterminado es **DEMO**, sin peticiones a la API ni órdenes al ESP8266. Three.js r182 y OrbitControls se distribuyen localmente con su licencia MIT. El visor no necesita un CDN. Cámara y reconocimiento de voz sí pueden requerir conexión y permisos del navegador; MediaPipe conserva el proveedor fijado del control existente.

Desde **Mis vehículos**, cada unidad incluye un enlace **Gemelo 3D** con `?unidad=ID`. Las páginas existentes mantienen sus controles y añaden acceso al visor.

## Subida a la rama principal

El destino de estos cambios es **`main`** en `https://github.com/Zreyter/api-vehiculo-iot.git`. Con la revisión ya confirmada en la rama local `main`, la subida es:

```powershell
git push origin main
```

El comando usa una actualización normal: si el servidor tiene cambios nuevos que no estén integrados, Git rechazará la subida. En ese caso hay que obtener e integrar `origin/main` antes de volver a subir. Esta guía no utiliza `--force`. El push y la compilación de Vercel no actualizan por sí mismos EC2 ni el firmware; el gemelo conserva sus contratos actuales.

## Controles

Selecciona una sola fuente y pulsa **Activar control**. Cambiar fuente, modalidad, pestaña o ventana detiene y desarma el control. No se rearma después de reconectar.

| Fuente | Uso |
| --- | --- |
| Manual | Joysticks, W/A/S/D y flechas. Mando estándar: stick izquierdo para vehículo, derecho para pala y botón de vista para STOP. |
| Gestos | Centra una mano. Palma abierta para vehículo, índice para pala. Mano ambigua, ausente o video congelado liberan la entrada. |
| Giroscopio | La primera lectura define la posición neutra. Inclina el teléfono para conducir. Si dejan de llegar lecturas se desarma. Requiere navegador compatible y permiso. |
| Voz | «Kiwi, avanza», «Kiwi, retrocede», «Kiwi, gira a la izquierda/derecha», «Kiwi, pala izquierda/derecha», «Kiwi, agarra/suelta». Cada movimiento de 0.5 segundos requiere confirmación. «Kiwi, para» detiene directamente. Es una gramática local, no una llamada a un modelo IA. El control anterior conserva su integración IA. |

STOP está siempre visible. Los deslizadores de plataforma, brazo, antebrazo y cucharón solo actúan sobre la simulación desarmada. Restablecer vista cambia la cámara; restablecer pose solo existe en DEMO. La demostración automática local se cancela con STOP y no inicia la demo integrada del juguete.

## Modelo y cinemática

La geometría original se construye con grupos Three.js equivalentes a una jerarquía glTF. Chasis, orugas, rodillos, plataforma, cabina, contrapeso, brazos, dientes y cucharón son independientes. Las ventanas y piezas metálicas usan materiales PBR. Tres pistones visuales se ajustan entre sus anclajes al mover las uniones. `bucket_bellcrank` y `bucket_link` son hijos del antebrazo; su extremo coincide con `bucket_link_eye`, hijo del cucharón. Los pequeños relieves se agrupan por material y los eslabones comparten geometría para reducir el coste de los detalles.

| Dato | Definición / procedencia |
| --- | --- |
| Largo total | 0.20 m en pose inicial; referencia aproximada proporcionada por el propietario. |
| Otras dimensiones | Proporciones estimadas de las seis fotos; no son medidas reales. |
| Ejes | +X frente, +Y arriba, Z transversal; suelo Y=0. |
| Plataforma | `turret_pivot`, eje Y. |
| Brazo, antebrazo, cucharón | `boom_pivot`, `stick_pivot`, `bucket_pivot`, ejes Z locales. |
| Jerarquía | `excavator → chassis → track_left/track_right/turret_pivot → boom_pivot → stick_pivot → bucket_pivot`. Cabina hija de plataforma. |
| Avance | `v=(vR+vL)/2`, giro `(vR-vL)/separación`. Velocidades provisionales. |
| Código 1 / 4 | Giro de plataforma/pala izquierda / derecha: asociación visual provisional. |
| Código 2 / 3 | Avanzar / retroceder. |
| Código 10 / 13 | Girar vehículo izquierda / derecha. |
| Código 11 / 12 | Agarrar / soltar inician el bucle articulado subiendo / bajando. Arriba se invierte hacia abajo y abajo hacia arriba mientras se mantenga la orden. |
| Otros códigos | Se conservan en el control existente; no se inventan órdenes para subir brazo o antebrazo. |

Los pivotes están en los extremos locales de las piezas, no en su centro geométrico. Se integra con delta de tiempo, limitado a 50 ms. Cada movimiento tiene vencimiento local de hasta un segundo y se renueva con nuevas entradas/eventos. Una pausa del navegador no acumula desplazamiento. La altura del suelo, posibles colisiones y la correspondencia mecánica con el juguete requieren revisión visual y calibración.

El modelo del apartado **Control** y el visor **Gemelo 3D** comparten este movimiento articulado. Cada unión se acerca gradualmente al extremo actual, con su velocidad y límites propios. Al completar la pose superior o inferior, la animación invierte su recorrido sin esperar otra entrada. Renovar la misma orden o recibir un latido conserva el sentido actual del bucle. Una orden distinta cambia el destino sin saltar de posición. Liberar el mando, pulsar STOP o vencer la orden detiene las tres articulaciones en su pose actual; una pulsación nueva comienza en el sentido de la orden elegida. Los deslizadores del gemelo conservan el ajuste individual. Estas poses son estimaciones visuales; los códigos enviados a la API y al vehículo físico se conservan.

## REAL y evidencia

REAL pide autorización en pantalla, identifica unidad y valida acceso con el catálogo HTTPS antes de abrir WSS de control y monitor. La ausencia de placa no impide recibir y representar eventos de la API. El visor cambia solo al recibir eventos WSS válidos, no por clic ni por una respuesta HTTP o `respuesta` del control.

`orden_recibida` informa solicitud; `orden_sin_envio` informa procesamiento sin placa; `trama_dispositivo` informa comunicación con placa; `movimiento_individual` informa registro de estado/historial. Ninguno mide la pose mecánica. El estado inicial y el historial no reactivan movimientos. Se rechazan duplicados, eventos antiguos, futuros, fuera de orden, de otra unidad o sin un código permitido.

El corte de cualquiera de los dos canales desarma y marca pose desconocida. Se requiere nueva conexión y activación. STOP detiene inmediatamente el visor y solicita liberación por WSS y por la ruta REST de parada global. Si no hay prueba de liberación, muestra **parada física sin confirmar**. Se preservan watchdog y permisos del servidor/firmware existente; no se han modificado ni desplegado.

La latencia visible mide recepción WSS → siguiente render del navegador, no viaje completo, escritura RDS ni respuesta mecánica. API y RDS aparecen **Sin verificar** hasta consultar sus fuentes. RDS solo se considera disponible tras la respuesta vigente de `/salud`.

## Verificación realizada

```powershell
node --test tests/test_twin.mjs tests/test_twin_geometry.mjs tests/test_twin_page.mjs tests/test_assist.mjs tests/test_joystick.mjs tests/test_practice_control.mjs
node control-iot/build.mjs
```

Se comprobaron longitud de 0.20 m, jerarquía y permanencia de los pivotes, límites angulares, integración por tiempo, STOP, caducidad sin STOP, reconexión sin reproducción, filtrado de eventos y renovación por latido. También se ejecutaron las pruebas existentes de joystick, gestos, voz y práctica REST.

La revisión visual no se completó: el navegador de revisión no alcanzó el servidor local y Edge de pruebas no pudo iniciar dentro del entorno restringido. No se han validado aún WebGL en navegador, FPS reales, diseño móvil, permisos de cámara/micrófono/giroscopio, comunicación con AWS real ni movimiento físico. Las pruebas automatizadas de lógica y geometría no sustituyen estas comprobaciones.

## Pendientes para la entrega final

1. Referencias recibidas: las seis fotos ya permitieron adaptar la apariencia y los relieves laterales. No se pide capturar todas las medidas. El largo aproximado de 20 cm ya está definido.
2. Revisar la adaptación con el propietario y comparar vistas del visor con las fotografías, especialmente partes ocultas y posiciones de pasadores. Una reconstrucción por fotos y tamaño aproximado no garantiza precisión dimensional del 5 %.
3. Probar el visor y los cuatro modos en móvil y escritorio; registrar FPS, latencia local y las limitaciones reales del dispositivo.
4. Verificar contratos con Swagger/Postman y WSS externo contra la API vigente, incluida operación sin placa y pérdida de conexión.
5. Calibrar velocidades y límites con pruebas físicas autorizadas y parada local. Documentar diferencias sin afirmar posición medida en ausencia de sensores.
6. Publicar la versión validada en Pages y verificar sus rutas bajo el subdirectorio del repositorio. La entrega académica final será únicamente URLs de repositorio y Pages, más conclusiones; no Word/PDF/capturas.

Referencias técnicas: [Three.js: instalación y dependencias](https://threejs.org/manual/pages/installation.html), [OrbitControls](https://threejs.org/docs/pages/OrbitControls.html). La dependencia local conserva su [licencia MIT](../control-iot/vendor/three/LICENSE).
