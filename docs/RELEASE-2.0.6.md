# Versión 2.0.6 · Brazo y pala coordinados

Publicación del 11 de diciembre de 2026.

Antes, las órdenes **Agarrar** y **Soltar** del modelo 3D solo giraban el cucharón. Ahora animan también el brazo y el antebrazo, tanto en **Control** como en **Gemelo 3D**:

- **Agarrar:** eleva el brazo, recoge el antebrazo y cierra el cucharón.
- **Soltar:** devuelve el brazo y el antebrazo a su pose inicial y abre el cucharón.
- Las tres articulaciones avanzan gradualmente con sus límites y velocidades. Cambiar de orden conserva la posición actual; liberar el mando, pulsar STOP o vencer la orden detiene el movimiento.
- Los deslizadores del gemelo mantienen el ajuste individual de cada articulación.
- Se renueva la versión de la caché de la aplicación web para incorporar los recursos actualizados.

Las poses son estimaciones visuales. Se conservan los códigos de control, el contrato de la API y el firmware del vehículo físico. Esta publicación no incluye una nueva APK ni un nuevo ejecutable de escritorio.

## Validación

Se aprobaron **51 pruebas JavaScript** de cinemática, geometría, sincronización, controles del gemelo, joystick, gestos, voz, giroscopio y práctica REST. Las comprobaciones nuevas cubren el movimiento de las tres articulaciones, inversión sin saltos, límites, independencia del tiempo entre cuadros, parada y vencimiento. Durante un ciclo completo de agarrar y soltar, el modelo permanece sobre el suelo y los pasadores de las bielas conservan su unión.

```bash
node --test tests/test_twin.mjs tests/test_twin_geometry.mjs tests/test_twin_page.mjs tests/test_assist.mjs tests/test_joystick.mjs tests/test_practice_control.mjs tests/test_control_tilt.mjs
node control-iot/build.mjs
```

La compilación estática también se completó. Estas comprobaciones automatizadas no acreditan una prueba visual en navegador ni una calibración del vehículo físico.

## Actualización

La etiqueta `v2.0.6` identifica los fuentes de esta versión en GitHub. El sitio se construye desde `control-iot` con el flujo de Vercel existente. Para compilar localmente, conserva la configuración habitual de `IOT_API_URL`, `IOT_VEHICLE_ID` e `IOT_COMERCIAL_HABILITADO` y ejecuta `node control-iot/build.mjs`.

La publicación en GitHub no actualiza EC2 ni la placa. El cambio de animación se aplica al frontend web; el número de versión de la API pasa a 2.0.6 en los fuentes y se reflejará en la instancia cuando se actualice allí.
