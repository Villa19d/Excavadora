# Versión 2.0.7 · Brazo y pala en bucle

Publicación del 11 de diciembre de 2026.

El movimiento coordinado del modelo 3D ahora alterna entre sus posiciones superior e inferior mientras se mantiene una orden de pala:

- Al llegar arriba, el brazo, el antebrazo y el cucharón empiezan el recorrido de bajada. Al llegar abajo, vuelven a subir.
- **Agarrar** inicia el recorrido hacia arriba; **Soltar** lo inicia hacia abajo. Cambiar de orden conserva la pose actual.
- Las renovaciones de una misma orden y los latidos conservan el sentido del bucle; no lo reinician.
- Liberar el mando, pulsar STOP o vencer la orden detiene el conjunto inmediatamente, sin completar el ciclo.
- Se renueva la caché de la aplicación web para incorporar el cambio.

Se aplica a **Control** y **Gemelo 3D**. Las poses siguen siendo estimadas; el bucle invierte únicamente la animación, sin alternar los códigos enviados al vehículo físico. No se modifica el firmware ni se publica una nueva APK o un ejecutable de escritorio.

## Validación

Se aprobaron **53 pruebas JavaScript**, incluida la inversión automática en ambos extremos durante varios ciclos, independencia del tiempo entre cuadros, límites, renovaciones WSS, latidos, parada, vencimiento y reinicio mediante una nueva pulsación. La geometría del conjunto permanece sobre el suelo y las bielas conservan sus pasadores durante los ciclos de ambas órdenes. La compilación estática también se completó.

```bash
node --test tests/test_twin.mjs tests/test_twin_geometry.mjs tests/test_twin_page.mjs tests/test_assist.mjs tests/test_joystick.mjs tests/test_practice_control.mjs tests/test_control_tilt.mjs
node control-iot/build.mjs
```

Estas pruebas automatizadas no acreditan una revisión visual en navegador ni una calibración física. La publicación en GitHub conserva el despliegue de frontend de Vercel existente; no actualiza EC2 ni la placa. El número de versión de la API pasa a 2.0.7 en los fuentes y se reflejará en la instancia cuando se actualice allí.
