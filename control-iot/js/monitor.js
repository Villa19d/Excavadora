import { AccessForm, VehicleApi, vehicleId } from './api.js';
import { codeNames } from './twin-config.js';
import { showDatabaseStatus } from './database-status.js';
import { MonitorActivity } from './monitor-activity.js';

const dateFormat = new Intl.DateTimeFormat('es-MX', { dateStyle: 'short' });
const timeFormat = new Intl.DateTimeFormat('es-MX', { timeStyle: 'medium', hourCycle: 'h23' });

function parts(value) {
  if (typeof value !== 'string') return ['—', '—'];
  // El servidor puede entregar una fecha guardada sin información de zona horaria.
  const unzoned = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.\d+)?$/.exec(value);
  if (unzoned) return [`${unzoned[3]}/${unzoned[2]}/${unzoned[1]}`, unzoned[4], 'Hora del registro',
    `${unzoned[1]}-${unzoned[2]}-${unzoned[3]}T${unzoned[4].slice(0, 2)}`];
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return ['—', '—'];
  const pad = number => String(number).padStart(2, '0');
  const hour = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}`;
  return [dateFormat.format(date), timeFormat.format(date), undefined, hour];
}

function outcome(event) {
  if (event.salidas_aplicadas_confirmadas) return 'Salida confirmada por la placa';
  if (event.orden_enviada) return 'Enviada al vehículo';
  if (event.modo_demo === 'registro' || event.origen === 'Control REST') return 'Práctica sin movimiento físico';
  return event.tipo === 'demo_movimiento' ? 'Paso sin envío al vehículo' : 'Guardada · sin confirmación del vehículo';
}

const frameNames = {
  estado: 'Salida reportada', latido: 'Señal de conexión', ping: 'Comprobación de conexión', pong: 'Respuesta de conexión',
  orden_recibida: 'Orden recibida por el servidor', orden_sin_envio: 'Orden sin envío al vehículo',
  demo_iniciada: 'Inicio de demo', demo_finalizada: 'Fin de demo', demo_cancelada: 'Demo cancelada', error: 'Error',
};
const directions = {
  'esp8266 → api': 'Vehículo → servidor', 'api → esp8266': 'Servidor → vehículo', 'Panel → API': 'Panel → servidor',
};
const periodic = new Set(['latido', 'ping', 'pong', 'estado']);
const maxFrames = 40;
const reportStaleMs = 3000;

/** Mantiene 10 movimientos visibles y un búfer independiente de tramas. */
class Monitor {
  constructor() {
    this.api = new VehicleApi();
    this.rows = [];
    this.frames = document.querySelector('#frames');
    this.heartbeat = document.querySelector('#heartbeat');
    this.reportStatus = document.querySelector('#device-report-status');
    this.reportDetail = document.querySelector('#device-report-detail');
    this.signal = document.querySelector('#monitor-rssi');
    this.signalDetail = document.querySelector('#monitor-rssi-detail');
    this.chart = new MonitorActivity();
    this.activity = [];
    this.traffic = [];
    this.heartbeat.addEventListener('change', () => this.renderFrames());
    this.api.addEventListener('vehicle', ({ detail }) => this.receive(detail));
    this.sequence = 0;
    this.seenEvents = new Set();
    this.api.addEventListener('disconnect', () => {
      clearTimeout(this.timer);
      this.timer = null;
      this.session?.abort();
      this.session = null;
      clearInterval(this.reportTimer);
      this.renderReport();
      this.chart.stale();
      this.status('Sin datos actualizados · conexión interrumpida');
      document.querySelector('#last-detail').textContent = 'Última orden conocida · conexión en vivo interrumpida';
    });
    new AccessForm(this.api, 'iot-monitor', document.querySelector('#monitor'), () => this.start());
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.session) {
        this.renderReport();
        this.reconcile(true);
      }
    });
    window.addEventListener('pagehide', () => this.api.close());
  }

  status(message) { document.querySelector('#history-status').textContent = message; }

  start() {
    this.session?.abort();
    clearTimeout(this.timer);
    this.timer = null;
    this.session = new AbortController();
    clearInterval(this.reportTimer);
    this.deviceReport = null;
    this.renderReport();
    this.reportTimer = setInterval(() => this.renderReport(), 500);
    this.inflight = null;
    this.needsHistory = this.needsState = false;
    this.latestEvent = null;
    this.seenEvents.clear();
    this.activity = [];
    this.traffic = [];
    this.renderFrames();
    this.chart.pending();
    this.status('Cargando historial…');
    this.reconcile(true);
  }

  last(command, stamp, vehicle, detail = 'Guardada · sin confirmación del vehículo') {
    const [date, hour, source] = parts(stamp);
    document.querySelector('#last-command').textContent = command || 'Sin movimientos';
    document.querySelector('#last-detail').textContent = [vehicle || 'Vehículo ' + vehicleId,
      command && date, command && hour, command && source, command && detail].filter(Boolean).join(' · ');
  }

  renderReport() {
    const report = this.deviceReport;
    const age = report ? performance.now() - report.receivedAt : 0;
    let status = 'Esperando el primer reporte…';
    if (!this.session) status = 'Monitoreo desconectado';
    else if (report) status = age >= reportStaleMs ? 'Sin reportes recientes' : 'Reportes recientes';
    if (this.reportStatus.textContent !== status) this.reportStatus.textContent = status;
    this.reportDetail.hidden = !report;
    const wifi = report?.modo === 'wifi';
    const rssi = wifi && Number.isInteger(report.rssi_dbm) ? `${report.rssi_dbm} dBm` : '—';
    const signalDetail = !this.session ? 'Monitoreo desconectado'
      : !report ? 'Esperando reporte'
        : !wifi ? 'Conexión por cable'
          : rssi === '—' ? 'El reporte no incluye señal'
            : age >= reportStaleMs ? 'Última lectura · sin reporte reciente' : 'Última lectura del vehículo';
    if (this.signal.textContent !== rssi) this.signal.textContent = rssi;
    if (this.signalDetail.textContent !== signalDetail) this.signalDetail.textContent = signalDetail;
    if (report) {
      const mode = report.modo === 'wifi' ? 'Wi-Fi' : 'Conexión por cable';
      const signal = Number.isInteger(report.rssi_dbm) ? ` · Señal Wi-Fi ${report.rssi_dbm} dBm` : '';
      const output = report.codigo === 0 ? 'En reposo' : codeNames[report.codigo];
      this.reportDetail.textContent = `${mode} · Última salida: ${output} · hace ${Math.floor(age / 1000)} s${signal}`;
    }
  }

  // Agrupa ráfagas. Un aviso recibido durante GET exige una nueva lectura al terminar.
  reconcile(state = false) {
    if (!this.session) return;
    this.needsHistory = true;
    this.needsState ||= state;
    if (this.inflight || this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; void this.sync(); }, state ? 0 : 120);
  }

  async sync() {
    const session = this.session;
    if (!session) return;
    this.inflight = session;
    const version = this.sequence;
    const getState = this.needsState;
    this.needsState = this.needsHistory = false;
    const id = vehicleId;
    const readState = async () => {
      if (!getState) return;
      try {
        const state = await this.api.get('/admin/vehiculos/' + id + '/estado', session.signal);
        if (this.session !== session || this.sequence !== version) return;
        if (state && state.id_vehiculo !== id) throw new Error();
        this.last(state?.comando, state?.fecha_actualizacion, state?.vehiculo);
      } catch {
        if (this.session === session && this.sequence === version) {
          document.querySelector('#last-detail').textContent = 'Último estado sin actualizar';
        }
      }
    };
    const readHistory = async () => {
      if (document.getElementById('rds-health').dataset.state !== 'ready') {
        showDatabaseStatus('rds-health', 'Consultando historial…', 'pending');
      }
      try {
        const rows = await this.api.get('/vehiculos/' + id + '/historial?limite=10', session.signal);
        if (this.session !== session) return;
        if (!Array.isArray(rows)) throw new Error();
        const seen = new Set();
        this.rows = rows.filter(row => {
          if (row?.id_vehiculo !== id || !Number.isSafeInteger(row.id_historial) || seen.has(row.id_historial)) return false;
          seen.add(row.id_historial);
          return true;
        }).slice(0, 10);
        this.render();
        showDatabaseStatus('rds-health', 'Historial disponible', 'ready');
        this.status(this.rows.length ? 'Historial actualizado' : 'Sin órdenes guardadas');
      } catch {
        if (this.session === session) {
          this.chart.stale();
          showDatabaseStatus('rds-health', 'Sin acceso al historial');
          this.status('Error al consultar el historial · sin datos actualizados');
        }
      }
    };
    await Promise.all([readState(), readHistory()]);
    if (this.session !== session) return;
    this.inflight = null;
    if (this.needsHistory) this.reconcile(this.needsState);
  }

  receive(event) {
    if (event.tipo === 'historial') return;
    if (['movimiento_individual', 'demo_movimiento'].includes(event.tipo)) {
      if (event.id_vehiculo !== vehicleId || typeof event.comando !== 'string') return;
      const stamp = Date.parse(event.marca_temporal);
      if (!Number.isFinite(stamp)) return;
      const key = JSON.stringify([event.tipo, event.marca_temporal, event.id_comando, event.id_demo, event.orden]);
      if (this.seenEvents.has(key)) return;
      this.seenEvents.add(key);
      if (this.seenEvents.size > 64) this.seenEvents.delete(this.seenEvents.values().next().value);
      if (event.tipo === 'movimiento_individual') this.reconcile();
      if (this.latestEvent == null || stamp >= this.latestEvent) {
        this.latestEvent = stamp;
        this.sequence++;
        this.last(event.comando, event.marca_temporal, event.estado?.vehiculo, outcome(event));
      }
    }
    const deviceFrame = event.tipo === 'trama_dispositivo' ? event.trama : null;
    if (event.direccion === 'esp8266 → api' && deviceFrame?.tipo === 'estado' &&
        ['wifi', 'serial'].includes(deviceFrame.modo) && Number.isInteger(deviceFrame.codigo) &&
        deviceFrame.codigo >= 0 && deviceFrame.codigo <= 13) {
      this.deviceReport = { ...deviceFrame, receivedAt: performance.now() };
      this.renderReport();
    }
    this.traffic.unshift(event);
    this.traffic.splice(maxFrames);
    const isPeriodic = periodic.has(deviceFrame?.tipo) && deviceFrame.cambio !== true;
    if (!isPeriodic) {
      this.activity.unshift(event);
      this.activity.splice(maxFrames);
    }
    if (!isPeriodic || this.heartbeat.checked) {
      this.frames.prepend(this.frame(event));
      if (this.frames.children.length > maxFrames) this.frames.lastElementChild.remove();
      document.querySelector('#empty-frames').hidden = true;
    }
  }

  render() {
    const target = document.querySelector('#movements');
    let hasUnzoned = false;
    const hours = [];
    target.replaceChildren();
    for (const [index, row] of this.rows.entries()) {
      const tr = target.insertRow();
      const [date, hour, source, bucket] = parts(row.fecha_hora);
      if (bucket) hours.push(bucket);
      for (const value of [index + 1, row.comando, date]) {
        tr.insertCell().textContent = value ?? '—';
      }
      const timeCell = tr.insertCell();
      timeCell.textContent = hour;
      if (source) {
        const label = document.createElement('small');
        label.className = 'history-clock-source';
        label.textContent = source;
        timeCell.append(label);
        hasUnzoned = true;
      }
    }
    const clockNote = document.getElementById('history-clock-note');
    clockNote.hidden = !this.rows.length;
    clockNote.textContent = hasUnzoned
      ? 'Las horas locales usan la zona del navegador. Las horas del registro llegaron sin zona horaria.'
      : 'Las horas se muestran en la zona local del navegador.';
    if (!this.rows.length) {
      const cell = target.insertRow().insertCell();
      cell.colSpan = 4;
      cell.textContent = 'Todavía no hay movimientos.';
    }
    this.chart.update(hours, this.rows.length);
  }

  renderFrames() {
    const events = this.heartbeat.checked ? this.traffic : this.activity;
    this.frames.replaceChildren(...events.map(event => this.frame(event)));
    document.querySelector('#empty-frames').hidden = events.length > 0;
  }

  frame(event) {
    const item = document.createElement('li');
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    const payload = document.createElement('pre');
    const frame = event.trama || event;
    const movement = event.tipo === 'movimiento_individual' || event.tipo === 'demo_movimiento';
    const label = movement ? outcome(event) : frameNames[frame.tipo] || 'Mensaje del vehículo';
    const command = frame.comando || (frame.codigo === 0 && frame.tipo === 'estado' ? 'En reposo' : codeNames[frame.codigo]);
    const description = [parts(event.marca_temporal)[1], directions[event.direccion] || 'Servidor', label, command].filter(Boolean);
    summary.textContent = description.join(' · ');
    payload.textContent = JSON.stringify(event, null, 2);
    details.append(summary, payload);
    item.append(details);
    return item;
  }
}

new Monitor();
