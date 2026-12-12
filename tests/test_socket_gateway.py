import base64
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.core.config import Settings
from app.main import create_app
from tests.catalog_mysql import FakeMySQL
from tests.fakes import MemoryRepository


class SocketGatewayTests(unittest.TestCase):
    def setUp(self):
        self.repo = MemoryRepository()
        for _ in range(12):
            self.repo.apply(1, 102, "Prueba")
        self.origin = "https://control.example"
        settings = Settings(_env_file=None, control_token="TestAb12",
                            device_token="device-test", browser_origins=[self.origin])
        self.client = TestClient(create_app(settings, self.repo))
        self.protocol = "token." + base64.urlsafe_b64encode(b"TestAb12").decode().rstrip("=")
        self.path = "/ws/vehiculos/1"

    def open_browser(self, role, origin=None):
        return self.client.websocket_connect(self.path, subprotocols=[role, self.protocol],
                                             headers={"origin": origin or self.origin})

    def test_ngrok_catalog_preflight_requires_an_allowed_origin(self):
        headers = {
            "origin": self.origin,
            "access-control-request-method": "GET",
            "access-control-request-headers": "authorization,ngrok-skip-browser-warning",
        }
        with self.client:
            response = self.client.options("/vehiculos/1/comandos", headers=headers)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.headers["access-control-allow-origin"], self.origin)
            self.assertIn("ngrok-skip-browser-warning", response.headers["access-control-allow-headers"])

            headers["access-control-request-method"] = "DELETE"
            cancel = self.client.options("/vehiculos/1/demos/activa", headers=headers)
            self.assertEqual(cancel.status_code, 200)
            self.assertIn("DELETE", cancel.headers["access-control-allow-methods"])

            headers["origin"] = "https://otro.example"
            response = self.client.options("/vehiculos/1/comandos", headers=headers)
            self.assertEqual(response.status_code, 400)
            self.assertNotIn("access-control-allow-origin", response.headers)

    def test_swagger_uses_shared_favicon(self):
        with self.client:
            self.assertIn('href="/favicon.png"', self.client.get("/docs").text)
            icon = self.client.get("/favicon.png")
            self.assertEqual(icon.headers["content-type"], "image/png")
            self.assertTrue(icon.content.startswith(b"\x89PNG\r\n\x1a\n"))

    def test_monitor_receives_history_and_real_device_frames(self):
        with self.client, self.open_browser("iot-monitor") as monitor:
            self.assertEqual(monitor.receive_json()["tipo"], "estado")
            history = monitor.receive_json()["movimientos"]
            self.assertEqual([item["id_historial"] for item in history], list(range(12, 2, -1)))
            with self.client.websocket_connect(self.path, subprotocols=["iot-device"],
                    headers={"authorization": "Bearer device-test"}) as device:
                greeting = device.receive_json()
                device.send_json({"tipo": "listo", "modo": "wifi", "codigo": 0,
                                  "sesion": greeting["sesion"], "permiso": "privado"})
                trace = monitor.receive_json()
                self.assertEqual(trace["trama"], {"tipo": "saludo"})
                trace = monitor.receive_json()
                self.assertEqual(trace["direccion"], "esp8266 → api")
                self.assertEqual(trace["trama"], {"tipo": "listo", "codigo": 0, "modo": "wifi"})

    def test_monitor_correla_reportes_inmediatos_de_la_placa_directa(self):
        with self.client, self.open_browser("iot-monitor") as monitor:
            monitor.receive_json()
            monitor.receive_json()
            with self.client.websocket_connect(self.path, subprotocols=["iot-device-direct"],
                    headers={"authorization": "Bearer device-test"}) as device:
                report = {"tipo": "estado", "modo": "wifi", "codigo": 2, "seq": 3,
                          "cambio": True, "motivo": "orden_wifi", "rssi_dbm": -63}
                device.send_json({**report, "control": "privado"})
                trace = monitor.receive_json()
                self.assertEqual(trace["direccion"], "esp8266 → api")
                self.assertEqual(trace["trama"], report)

    def test_credencial_de_placa_comercial_se_limita_a_su_unidad(self):
        settings = Settings(_env_file=None, comercial_habilitado=True, device_token="primera",
                            device_tokens_por_unidad={2:"segunda"}, control_token="compartida")
        with TestClient(create_app(settings,self.repo)) as client:
            for unidad, clave in ((1,"primera"),(2,"segunda")):
                with client.websocket_connect(f"/ws/vehiculos/{unidad}", subprotocols=["iot-device"],
                        headers={"authorization":"Bearer "+clave}) as device:
                    self.assertEqual(device.receive_json()["tipo"],"saludo")
            for ruta in ("/ws/vehiculos/2","/dispositivo/ws/vehiculos/2"):
                for clave in ("primera","compartida"):
                    with self.assertRaises(WebSocketDisconnect), client.websocket_connect(
                            ruta,subprotocols=["iot-device"],headers={"authorization":"Bearer "+clave}):
                        pass

    def test_only_authorized_browser_or_device_can_enter(self):
        with self.client:
            with self.assertRaises(WebSocketDisconnect):
                with self.open_browser("iot-control", "https://otro.example"):
                    pass
            with self.assertRaises(WebSocketDisconnect):
                with self.client.websocket_connect(self.path, subprotocols=["iot-device"],
                        headers={"authorization": "Bearer TestAb12"}):
                    pass
            with self.open_browser("iot-control") as control:
                self.assertEqual(control.receive_json()["tipo"], "estado")
                control.send_json({"id": 1, "accion": "orden", "datos": {"codigo": 2}})
                self.assertEqual(control.receive_json()["estado_http"], 409)
                control.send_json({"id": 2, "accion": "estado"})
                self.assertFalse(control.receive_json()["datos"]["conectado"])

    def test_control_order_reaches_device_and_monitor_and_release_clears_outputs(self):
        db = FakeMySQL()
        db.data["comandos"][104] = dict(id_comando=104, id_vehiculo=1, nombre="PALA_DERECHA",
                                       codigo=4, descripcion="", activo=1)
        settings = Settings(_env_file=None, control_token="TestAb12", device_token="device-test",
                            browser_origins=[self.origin], mysql_password="local-fake")
        self.client = TestClient(create_app(settings))

        def take(socket, matches):
            for _ in range(20):
                frame = socket.receive_json()
                if matches(frame):
                    return frame
            self.fail("El canal no entregó la trama esperada.")

        with (patch("app.core.database.mysql.connector.connect", db.connect), self.client,
              self.open_browser("iot-monitor") as monitor,
              self.client.websocket_connect(self.path, subprotocols=["iot-device"],
                  headers={"authorization": "Bearer device-test"}) as device,
              self.open_browser("iot-control") as control):
            session = device.receive_json()["sesion"]

            def device_reply(kind, **values):
                device.send_json(dict(tipo=kind, sesion=session, demo_temporizada=True, **values))

            def confirm_stop(frame):
                self.assertEqual(frame["tipo"], "parar")
                device_reply("ack", seq=frame["seq"], codigo=0, modo="wifi", ok=True)

            def prepare(frame):
                device_reply("preparado", seq=frame["seq"], permiso="nonce-de-prueba")

            device_reply("listo", modo="wifi", codigo=0)
            take(monitor, lambda f: f.get("trama", {}).get("tipo") == "listo")
            control.send_json({"id": 1, "accion": "activar"})
            confirm_stop(device.receive_json())
            prefetch = device.receive_json()
            self.assertEqual(prefetch["tipo"], "preparar")
            prepare(prefetch)
            self.assertTrue(take(control, lambda f: f.get("id") == 1)["ok"])

            control.send_json({"id": 2, "accion": "orden", "datos": {"codigo": 4, "intencion": 1}})
            order = device.receive_json()
            if order["tipo"] == "preparar":
                prepare(order)
                order = device.receive_json()
            self.assertEqual((order["tipo"], order["codigo"], order["demo_ms"]), ("orden", 4, 200))
            device_reply("ack", seq=order["seq"], codigo=4, modo="wifi", ok=True, duracion_ms=200)
            self.assertTrue(take(control, lambda f: f.get("id") == 2)["ok"])

            control.send_json({"id": 3, "accion": "liberar"})
            confirm_stop(take(device, lambda f: f["tipo"] == "parar"))
            self.assertTrue(take(control, lambda f: f.get("id") == 3)["datos"]["salidas_confirmadas"])

            traced_order = take(monitor, lambda f: f.get("trama", {}).get("tipo") == "orden")["trama"]
            self.assertEqual(traced_order, {"tipo": "orden", "seq": order["seq"], "codigo": 4,
                                            "demo_ms": 200, "ttl_ms": order["ttl_ms"]})
            ack = take(monitor, lambda f: f.get("trama", {}).get("seq") == order["seq"])["trama"]
            self.assertEqual((ack["tipo"], ack["codigo"], ack["ok"]), ("ack", 4, True))
            movement = take(monitor, lambda f: f["tipo"] == "movimiento_individual")
            self.assertEqual((movement["codigo"], movement["comando"]), (4, "PALA_DERECHA"))

    def test_panel_inputs_are_monitored_offline_and_never_replayed(self):
        db = FakeMySQL()
        settings = Settings(_env_file=None, control_token="TestAb12", device_token="device-test",
                            browser_origins=[self.origin], mysql_password="local-fake")
        self.client = TestClient(create_app(settings))

        def take(socket, predicate):
            for _ in range(20):
                frame = socket.receive_json()
                if predicate(frame):
                    return frame
            self.fail("No llegó la trama esperada.")

        def send_input(control, intent, code):
            control.send_json({"id": intent, "accion": "entrada",
                               "datos": {"codigo": code, "intencion": intent}})
            reply = take(control, lambda f: f.get("id") == intent)
            self.assertTrue(reply["ok"], reply)
            return reply["datos"]

        with (patch("app.core.database.mysql.connector.connect", db.connect), self.client,
              self.open_browser("iot-monitor") as monitor, self.open_browser("iot-control") as control):
            offline = send_input(control, 1, 2)
            self.assertTrue(offline["recibida"])
            self.assertFalse(offline["orden_enviada"])
            self.assertFalse(offline["sesion_activa"])
            incoming = take(monitor, lambda f: f["tipo"] == "orden_recibida")
            self.assertEqual((incoming["direccion"], incoming["codigo"]), ("Panel → API", 2))
            self.assertEqual(monitor.receive_json()["tipo"], "orden_sin_envio")
            event = take(monitor, lambda f: f["tipo"] == "movimiento_individual")
            self.assertFalse(event["orden_enviada"])
            self.assertEqual(event["origen"], "Panel WS (sin envío)")
            self.assertEqual(len(db.data["historial"]), 1)

            with self.client.websocket_connect(self.path, subprotocols=["iot-device-direct"],
                    headers={"authorization": "Bearer device-test"}) as device:
                self.assertFalse(send_input(control, 2, 0)["orden_enviada"])
                result = send_input(control, 3, 2)
                self.assertTrue(result["orden_enviada"])
                self.assertTrue(result["sesion_activa"])
                self.assertFalse(result["salidas_confirmadas"])
                self.assertEqual(device.receive_json(), {"tipo": "parar", "seq": 1})
                self.assertEqual(device.receive_json()["codigo"], 2)
                event = take(monitor, lambda f: f["tipo"] == "movimiento_individual")
                self.assertTrue(event["orden_enviada"])
                self.assertFalse(event["salidas_aplicadas_confirmadas"])
                self.assertEqual(len(db.data["historial"]), 2)
                self.assertTrue(send_input(control, 4, 0)["orden_enviada"])
                self.assertEqual(device.receive_json(), {"tipo": "parar", "seq": 3})

    def test_web_demo_finishes_without_device_even_if_it_connects_mid_demo(self):
        db = FakeMySQL()
        db.data["movimientos"][501]["duracion_ms"] = 150
        db.data["movimientos"][503] = dict(db.data["movimientos"][501], id_demo_movimiento=503, orden=2)
        settings = Settings(_env_file=None, control_token="TestAb12", device_token="device-test",
                            browser_origins=[self.origin], mysql_password="local-fake")
        self.client = TestClient(create_app(settings))

        def take(socket, predicate):
            for _ in range(20):
                frame = socket.receive_json()
                if predicate(frame):
                    return frame
            self.fail("No llegó el evento esperado.")

        with (patch("app.core.database.mysql.connector.connect", db.connect), self.client,
              self.open_browser("iot-monitor") as monitor, self.open_browser("iot-control") as control):
            control.send_json({"id": 1, "accion": "demo_iniciar", "datos": {"id_demo": 42}})
            reply = take(control, lambda f: f.get("id") == 1)
            self.assertTrue(reply["ok"], reply)
            first = take(monitor, lambda f: f["tipo"] == "demo_movimiento")
            self.assertFalse(first["orden_enviada"])
            with self.client.websocket_connect(self.path, subprotocols=["iot-device-direct"],
                    headers={"authorization": "Bearer device-test"}) as device:
                terminal = take(control, lambda f: f["tipo"] == "demo_finalizada")
                self.assertEqual(terminal["id_ejecucion"], reply["datos"]["id_ejecucion"])
                self.assertEqual(terminal["pasos_enviados"], 0)
                self.assertEqual(terminal["pasos_sin_envio"], 2)
                self.assertFalse(db.data["historial"])
                control.send_json({"id": 2, "accion": "entrada", "datos": {"codigo": 2, "intencion": 1}})
                self.assertTrue(take(control, lambda f: f.get("id") == 2)["datos"]["orden_enviada"])
                self.assertEqual(device.receive_json(), {"tipo": "parar", "seq": 1})
                self.assertEqual(device.receive_json()["codigo"], 2)

    def test_web_demo_keeps_processing_steps_when_device_disconnects(self):
        db = FakeMySQL()
        db.data["movimientos"][501]["duracion_ms"] = 280
        db.data["movimientos"][503] = dict(db.data["movimientos"][501], id_demo_movimiento=503, orden=2)
        settings = Settings(_env_file=None, control_token="TestAb12", device_token="device-test",
                            browser_origins=[self.origin], mysql_password="local-fake")
        self.client = TestClient(create_app(settings))

        with (patch("app.core.database.mysql.connector.connect", db.connect), self.client,
              self.open_browser("iot-control") as control):
            with self.client.websocket_connect(self.path, subprotocols=["iot-device-direct"],
                    headers={"authorization": "Bearer device-test"}) as device:
                control.send_json({"id": 1, "accion": "demo_iniciar", "datos": {"id_demo": 42}})
                self.assertEqual(device.receive_json()["tipo"], "parar")
                self.assertEqual(device.receive_json()["codigo"], 2)
                while (first := control.receive_json())["tipo"] != "demo_movimiento":
                    pass
                self.assertTrue(first["orden_enviada"])
            while (terminal := control.receive_json())["tipo"] != "demo_finalizada":
                self.assertNotEqual(terminal["tipo"], "error", terminal)
            self.assertEqual((terminal["pasos_enviados"], terminal["pasos_sin_envio"]), (1, 1))

    def test_voice_input_sends_firmware_timed_motion_and_rejects_invalid_duration(self):
        db = FakeMySQL()
        db.data["comandos"][104] = dict(id_comando=104, id_vehiculo=1, nombre="PALA_DERECHA",
                                       codigo=4, descripcion="", activo=1)
        settings = Settings(_env_file=None, control_token="TestAb12", device_token="device-test",
                            browser_origins=[self.origin], mysql_password="local-fake")
        self.client = TestClient(create_app(settings))
        with (patch("app.core.database.mysql.connector.connect", db.connect), self.client,
              self.client.websocket_connect(self.path, subprotocols=["iot-device-direct"],
                  headers={"authorization": "Bearer device-test"}) as device,
              self.open_browser("iot-control") as control):
            for intent, code, duration in [(1, 9, 200), (2, 4, 5001), (3, 2, 99), (4, 4, 5000)]:
                control.send_json({"id": intent, "accion": "entrada", "datos": {
                    "codigo": code, "intencion": intent, "duracion_ms": duration,
                    **({"pulso_ms": 200} if code == 9 else {}),
                }})
                while (response := control.receive_json()).get("id") != intent:
                    pass
                self.assertEqual(response["ok"], intent == 4, response)
            self.assertEqual(device.receive_json()["tipo"], "parar")
            order = device.receive_json()
            self.assertEqual((order["tipo"], order["codigo"], order["demo_ms"]), ("orden", 4, 5000))

    def test_camera_holds_right_turn_until_release(self):
        db = FakeMySQL()
        db.data["comandos"][104] = dict(id_comando=104, id_vehiculo=1, nombre="PALA_DERECHA",
                                       codigo=4, descripcion="", activo=1)
        settings = Settings(_env_file=None, control_token="TestAb12", device_token="device-test",
                            browser_origins=[self.origin], mysql_password="local-fake")
        self.client = TestClient(create_app(settings))
        with (patch("app.core.database.mysql.connector.connect", db.connect), self.client,
              self.client.websocket_connect(self.path, subprotocols=["iot-device-direct"],
                  headers={"authorization": "Bearer device-test"}) as device,
              self.open_browser("iot-control") as control):
            def enter(intent, **data):
                control.send_json({"id": intent, "accion": "entrada", "datos": {"intencion": intent, **data}})
                while (response := control.receive_json()).get("id") != intent:
                    pass
                return response

            self.assertEqual(enter(1, codigo=2, mantener=True)["estado_http"], 422)
            self.assertEqual(enter(2, codigo=4, mantener=True, duracion_ms=500)["estado_http"], 422)
            result = enter(3, codigo=4, mantener=True)["datos"]
            self.assertTrue(result["orden_enviada"])
            self.assertEqual(result["duracion_ms"], 0)
            self.assertEqual(device.receive_json()["tipo"], "parar")
            order = device.receive_json()
            self.assertEqual((order["tipo"], order["codigo"]), ("orden", 4))
            self.assertNotIn("demo_ms", order)
            self.assertTrue(enter(4, codigo=0)["datos"]["orden_enviada"])
            self.assertEqual(device.receive_json()["tipo"], "parar")

    def test_direct_device_receives_orders_and_stop_without_sending_any_messages(self):
        db = FakeMySQL()
        db.data["movimientos"][501]["duracion_ms"] = 100
        settings = Settings(_env_file=None, control_token="TestAb12", device_token="device-test",
                            browser_origins=[self.origin], mysql_password="local-fake")
        self.client = TestClient(create_app(settings))

        def take(socket, matches):
            for _ in range(20):
                frame = socket.receive_json()
                if matches(frame):
                    return frame
            self.fail("No llegó la trama esperada.")

        with (patch("app.core.database.mysql.connector.connect", db.connect), self.client,
              self.open_browser("iot-monitor") as monitor,
              self.client.websocket_connect(self.path, subprotocols=["iot-device-direct"],
                  headers={"authorization": "Bearer device-test"}) as device,
              self.open_browser("iot-control") as control):
            self.assertEqual(device.accepted_subprotocol, "iot-device-direct")
            control.send_json({"id": 1, "accion": "activar"})
            self.assertTrue(take(control, lambda f: f.get("id") == 1)["ok"])
            self.assertEqual(device.receive_json(), {"tipo": "parar", "seq": 1})

            control.send_json({"id": 2, "accion": "orden", "datos": {"codigo": 2, "intencion": 1}})
            result = take(control, lambda f: f.get("id") == 2)["datos"]
            self.assertTrue(result["orden_enviada"])
            self.assertFalse(result["salidas_confirmadas"])
            order = device.receive_json()
            self.assertEqual((order["tipo"], order["seq"], order["codigo"]), ("orden", 2, 2))
            self.assertNotIn("permiso", order)
            event = take(monitor, lambda f: f["tipo"] == "movimiento_individual")
            self.assertTrue(event["orden_enviada"])
            self.assertFalse(event["salidas_aplicadas_confirmadas"])

            control.send_json({"id": 3, "accion": "liberar"})
            result = take(control, lambda f: f.get("id") == 3)["datos"]
            self.assertTrue(result["orden_enviada"])
            self.assertFalse(result["salidas_confirmadas"])
            self.assertEqual(device.receive_json(), {"tipo": "parar", "seq": 3})

            control.send_json({"id": 4, "accion": "demo_iniciar", "datos": {"id_demo": 42}})
            demo = take(control, lambda f: f.get("id") == 4)
            self.assertTrue(demo["ok"], demo)
            self.assertEqual(device.receive_json(), {"tipo": "parar", "seq": 4})
            step = device.receive_json()
            self.assertEqual((step["tipo"], step["codigo"], step["demo_ms"]), ("orden", 2, 100))
            terminal = take(monitor, lambda f: f["tipo"] == "demo_finalizada")
            self.assertTrue(terminal["orden_enviada"])
            self.assertFalse(terminal["salidas_aplicadas_confirmadas"])
