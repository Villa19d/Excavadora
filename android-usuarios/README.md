# Mando IoT Usuarios 1.11

Aplicación Android nativa (`io.vehiculoiot.usuarios`, versión 1.11, código 12).
Usa vistas Android y Canvas para las palancas; no incorpora WebView ni abre
el sitio para controlar. Conserva el acceso comercial, Mis vehículos y el
control del vehículo asignado mediante los contratos existentes de la API.

La versión conserva el diseño recuperado de 1.3. La cabecera verde, fondo
claro, tarjetas, botones, tipografía sans-serif y palancas toman como referencia
`control-iot/index.html` y `control-iot/css/styles.css`. DETENER es un botón
nativo de 52 dp en la cabecera fija. Solicita el código 0 y cierra el canal.
Los mensajes distinguen el envío de una orden de la confirmación física.
La descarga de APK aparece solo en el sitio web.
Los botones, incluido DETENER, se reducen suavemente al 97 % al pulsar (80 ms)
y vuelven a su tamaño al soltar o cancelar (140 ms). La animación depende del
estado nativo del botón y no retrasa las acciones ni cambia los eventos de control.

Las palancas reflejan las órdenes de los cuatro modos: desplazamiento del mando,
resalte ámbar e indicación de dirección en la tarjeta correspondiente. La otra
palanca queda centrada. Se centran al detener, cancelar, desconectar o terminar
la duración solicitada de un paso de voz. El recorrido manual sigue al dedo.
Estos indicadores representan órdenes solicitadas, no confirmaciones físicas.

## Acceso y modos de movimiento

Los campos de acceso son `EditText` estándar declarados en `res/layout/login_fields.xml`.
IDs de recurso, tipo de entrada, una sola línea y pistas `username`/`password`
quedan definidos antes de adjuntar el formulario a la pantalla. La estructura
se crea en `onCreate` y no se modifica al regresar de la autenticación del gestor.

Desde 1.9, los campos no declaran solicitudes pendientes de Credential Manager:
se evita mezclar su entrega con la de Autofill. Android entrega los valores al
formulario mediante el servicio de autocompletado elegido por el usuario,
independientemente de su marca. **Usar contraseña guardada** solicita ese mismo
servicio; si no hay uno activo, ofrece el selector explícito de Credential Manager.
La contraseña solo se envía a la API al pulsar **Iniciar sesión**. Tras un acceso válido se cierra explícitamente
el contexto de Autofill. Cancelar conserva lo escrito manualmente.
El sitio publica `/.well-known/assetlinks.json` con la firma original para asociar
sus credenciales con esta app.

La opción **Recordar usuario y contraseña** está desactivada inicialmente. Tras
un inicio de sesión válido guarda ambos valores cifrados con AES-GCM y una
clave de Android Keystore del dispositivo. Al abrir de nuevo la app se rellenan
ambos campos; se sigue pulsando **Iniciar sesión** para entrar. Desmarcar la
opción elimina el acceso guardado. Si se pierde la clave o el dato es ilegible,
se elimina el registro y se permite escribir de nuevo.

- **Manual:** las dos palancas y las funciones Silencio, Velocidad, Luces,
  Encender y Apagar. Los códigos y pulsos existentes se conservan.
- **Cámara:** reconocimiento de manos local con MediaPipe, sin subir imágenes.
  Palma abierta controla el vehículo; índice levantado controla la pala. Cada
  gesto requiere centrar la mano primero. Se conservan los umbrales y la
  histéresis de `control-iot/js/assist.js`. Sin mano, con varias manos o con
  seguimiento atrasado se solicita la detención y se vuelve a exigir centrado.
- **Kiwi · Voz:** reconocimiento nativo de Android en español. Di «Kiwi» y una
  orden, junta o dentro de siete segundos. «Kiwi, para» y «alto» desarman el mando.
  Los planes proceden del contrato existente `POST /ia/plan`; se validan de
  nuevo antes de enviar cada paso por WSS. El servicio de voz instalado puede
  necesitar conexión, y el planificador requiere la configuración existente de
  la API. La app no contiene claves del proveedor de IA.
- **Giroscopio:** calibración de la posición neutra, selección de Vehículo/Pala
  y movimientos por inclinación en los cuatro sentidos. Zona neutra de 7°, inicio
  a 12° y detención al superar 65° o interrumpirse el sensor. La orientación se
  adapta a la pantalla. Este modo se incorpora en Android; no se encontró una
  implementación previa de giroscopio en el historial web revisado.
  Desde 1.6, con pantalla hacia arriba y borde inferior hacia el usuario,
  bajar el borde superior solicita avanzar; subirlo solicita retroceder.
  Desde 1.7, el mismo sentido se aplica a la pala: bajar el borde superior
  solicita agarrar; subirlo solicita soltar. Los giros conservan su dirección.

Los modos son excluyentes. DETENER, salir, perder el foco o cambiar de orientación
cancelan la entrada y las secuencias pendientes. Cámara y micrófono solo se piden
al activar sus modos. Los controles físicos de una unidad siguen sujetos a la
autorización del servidor; no se modifica el backend.

## Compilar en Windows

Requiere JDK 21, Android SDK Platform 35 y Build Tools 35.0.0. El wrapper descarga
Gradle 8.11.1 y comprueba su SHA-256. Configura
`JAVA_HOME`, `ANDROID_SDK_ROOT` y estas variables privadas en el entorno:

- `MANDO_KEYSTORE`: ruta a un almacén privado fuera del repositorio.
- `MANDO_KEY_ALIAS`: alias de la clave original.
- `MANDO_KEYSTORE_PASSWORD`: contraseña del almacén y de la clave.

Desde la raíz del repositorio:

```powershell
& .\android-usuarios\build.ps1
```

`build.sh` ofrece la compilación para Bash. Ambos scripts rechazan una firma
distinta de la versión 1.2 antes de copiar el resultado a las descargas.
No generan claves. Nunca agregues almacenes ni contraseñas al repositorio.

Certificado original, SHA-256:

```text
2859fec97082924edeba22a4840e9783fe45841f91caf9c2eb2f38dd2f7bf3df
```

## Verificación de esta entrega

El proceso de entrega ejecuta `testDebugUnitTest`, `lintRelease` y
`assembleRelease`. Robolectric verifica los campos en Android 8, 15 y 16,
la entrega por Autofill, la solicitud al servicio elegido, cancelación del
selector explícito y rechazo de respuestas atrasadas. Las pruebas de movimiento
comprueban los ocho códigos, pérdida y cambio de gesto, zona neutra, límites y
palabra Kiwi.
Cuatro pruebas de acceso recordado comprueban cifrado y lectura, borrado, pérdida
de clave y fallo de cifrado. `RememberedLoginDeviceTest` comprueba Android
Keystore, la restauración de los campos y el borrado al desmarcar la opción.

`AutofillContractTest` usa un emulador Android 16 y un `AutofillService` de prueba
incluido únicamente en la APK de instrumentación. Comprueba la estructura que
recibe el servicio, pulsa su selección mediante UI Automator, abre la actividad
de autenticación y devuelve un `Dataset` a través del sistema Android. Comprueba
el llenado de ambos campos desde correo, contraseña y el botón, además de la
cancelación. Usa datos ficticios y no inicia sesión en la API. No escribe los
valores directamente en los campos para simular una selección exitosa.
La versión 1.8 falló las dos selecciones desde campos con ese mismo servicio;
la corrección superó ambas antes de ampliar la cobertura.

Para ejecutar únicamente estos casos en un emulador de pruebas:
`gradlew connectedDebugAndroidTest -Pandroid.testInstrumentationRunnerArguments.class=io.vehiculoiot.usuarios.AutofillContractTest`.
La instrumentación cambia temporalmente el servicio del emulador y lo restaura
al terminar. `OperaDeviceTest` contiene casos supervisados separados para Opera.
El ensayo de Opera real en el emulador no pudo completarse por el rechazo de su
arquitectura. La prueba del contrato Android no demuestra el funcionamiento de
la interfaz de cada gestor ni sustituye la prueba en el teléfono del usuario.

El script verifica firma y alineación antes de generar la descarga y su archivo
`.apk.sha256`. La descarga pública se compara con el archivo compilado.

El modelo incluido procede de
`https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task`.
Su SHA-256 es `97952348cf6a6a4915c2ea1496b4b37ebabc50cbbf80571435643c455f2b0482`.
Las versiones de las bibliotecas están fijadas en `build.gradle`.

Las pruebas automáticas no verifican la selección en la interfaz de Opera o Google
Password Manager, la cámara, el micrófono ni el sensor de un teléfono real.
Tampoco prueban movimientos físicos del vehículo; estos requieren el dispositivo.
