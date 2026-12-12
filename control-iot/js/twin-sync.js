import { motionCodes } from './twin-config.js';

/** Solo los eventos WSS autorizados modifican la animación REAL. */
export class TwinSync {
  constructor(motion, vehicleId, changed = () => {}, clock = Date.now) {
    Object.assign(this, { motion, vehicleId, changed, clock });
    this.connected = false;
    this.armed = false;
    this.seen = new Set();
  }
  connect() {
    this.connected = true; this.armed = false;
    this.seen.clear(); this.latest = 0; this.latestTrace = 0; this.expected = null; this.motion.stop();
    this.motion.known = false;
    this.changed({ status: 'Pose desconocida · rearma para estimar nuevos movimientos' });
  }
  arm() { return this.armed = this.connected; }
  disconnect() {
    this.connected = this.armed = false; this.motion.stop(); this.motion.known = false;
    this.changed({ status: 'Desconectado · pose desconocida' });
  }
  disarm() { this.armed = false; this.motion.stop(); }
  expect(code) { this.expected = code; if (code === 0) this.motion.stop(); }
  receive(e, receivedAt = performance.now()) {
    if (!this.connected || !e || e.id_vehiculo !== this.vehicleId) return false;
    const stamp = Date.parse(e.marca_temporal);
    // Rechaza historial al reconectar, fechas futuras y entregas fuera de orden.
    if (!Number.isFinite(stamp) || this.clock() - stamp > 2000 || stamp - this.clock() > 1000 || stamp < this.latest) return false;
    const key = JSON.stringify([e.tipo, e.marca_temporal, e.intencion, e.id_ejecucion,
      e.orden, e.direccion, e.trama?.tipo, e.trama?.seq, e.codigo, e.trama?.codigo]);
    if (this.seen.has(key)) return false;
    this.seen.add(key);
    if (this.seen.size > 256) this.seen.delete(this.seen.values().next().value);
    const frame = e.tipo === 'trama_dispositivo' ? e.trama : null;
    let code, duration, status;
    if (e.tipo === 'orden_recibida') {
      this.changed({ requested: e.codigo, status: 'Solicitado · recibido por API, pendiente de envío' });
      return false;
    }
    if (['demo_finalizada', 'demo_cancelada', 'error'].includes(e.tipo)) {
      this.latest = stamp; this.motion.stop();
      if (e.tipo === 'error') this.disarm();
      this.changed({ status: e.mensaje || e.tipo, fault: e.tipo === 'error' }); return true;
    }
    if (e.tipo === 'orden_sin_envio') {
      code = e.codigo; duration = e.duracion_ms || 500;
      status = 'Aceptado por API · sin envío a placa · pose estimada';
    } else if (frame && e.direccion === 'api → esp8266') {
      if (['orden', 'parar', 'liberar'].includes(frame.tipo)) {
        code = frame.tipo === 'orden' ? frame.codigo : 0;
        duration = frame.demo_ms || frame.duracion_ms || frame.ttl_ms || 500;
        status = 'Orden enviada a placa · pose estimada';
      } else if (frame.tipo === 'latido' && this.motion.code) {
        code = this.motion.code; duration = frame.ttl_ms || 500;
        status = 'Orden mantenida · pose estimada';
      }
    } else if (frame && e.direccion === 'esp8266 → api') {
      if (frame.codigo === 0 && ['ack', 'estado'].includes(frame.tipo)) this.motion.stop();
      this.changed({ reported: frame.codigo, status: 'Salida reportada por placa · posición sin medir' });
      return false;
    } else if (['movimiento_individual', 'demo_movimiento'].includes(e.tipo)) {
      // El registro que sigue a una trama no inicia por segunda vez la misma acción.
      if (stamp - this.latestTrace < 1200) return false;
      code = typeof e.codigo === 'number' || (typeof e.codigo === 'string' && /^\d+$/.test(e.codigo)) ? Number(e.codigo) : null;
      duration = e.duracion_ms ?? 500;
      status = e.salidas_aplicadas_confirmadas ? 'Salida reportada · pose estimada' : 'Registro API confirmado · pose estimada';
    }
    if (!Number.isInteger(code) || (code !== 0 && !motionCodes.includes(code))) return false;
    if (code && (!Number.isFinite(duration) || duration <= 0)) return false;
    this.latest = stamp;
    if (frame || e.tipo === 'orden_sin_envio') this.latestTrace = stamp;
    // STOP se procesa aunque el usuario ya haya desarmado el visor.
    if (code !== 0 && !this.armed) return false;
    if (code !== 0 && this.expected != null && this.expected !== code) return false;
    this.motion.command(code, duration);
    this.changed({ code, status, receivedAt });
    return true;
  }
}
