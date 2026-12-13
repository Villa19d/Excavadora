import config from '../config.js';
import { modelSpec, joints, motionCodes, codeNames } from './twin-config.js';
import { TwinMotion } from './twin-motion.js';
import { TwinSync } from './twin-sync.js';
import { Joystick, direction, vehicleDirections, bucketDirections } from './joystick.js';
import { KiwiListener, requestMicrophone } from './voice.js';
import { handheldTiltMessage, isHandheldDevice } from './control-tilt.js';
import { keepLastDatabaseReading, showDatabaseStatus } from './database-status.js';

const $ = id => document.getElementById(id);
const unitParam = new URLSearchParams(location.search).get('unidad');
const unit = config.comercial && unitParam !== null ? Number(unitParam) : config.vehicleId;
const validUnit = Number.isSafeInteger(unit) && unit > 0;
const keyCodes = { KeyW: 2, KeyS: 3, KeyA: 10, KeyD: 13, ArrowLeft: 1, ArrowRight: 4, ArrowUp: 11, ArrowDown: 12 };

export class TwinPage {
  constructor() {
    this.motion = new TwinMotion(); this.mode = 'demo'; this.source = 'manual'; this.epoch = 0;
    this.inputs = new Map(); this.sync = new TwinSync(this.motion, unit, data => this.eventStatus(data));
    const input = { enabled: () => this.armed && this.source === 'manual',
      press: (code, source) => this.press(code, source), release: source => this.release(source) };
    this.sticks = [new Joystick($('twin-vehicle-stick'), vehicleDirections, input),
      new Joystick($('twin-bucket-stick'), bucketDirections, input)];
    $('twin-stop').onclick = () => void this.stop();
    $('twin-arm').onclick = () => void this.activate();
    $('twin-mode').onchange = () => void this.changeMode();
    $('twin-source').onchange = () => {
      void this.stop();
      $('twin-gyro-warning').textContent = '';
      $('twin-voice-warning').textContent = '';
      this.source = $('twin-source').value;
      this.render();
    };
    $('twin-connect').onclick = () => this.connectionDialog();
    $('twin-real-form').onsubmit = e => { e.preventDefault(); void this.connect(); };
    $('twin-cancel-real').onclick = () => { void this.stop(); this.closeConnections(); $('twin-real-dialog').close(); };
    $('twin-real-dialog').addEventListener('cancel', () => { void this.stop(); this.closeConnections(); });
    $('twin-reset-view').onclick = () => {
      $('twin-view').value = 'perspective';
      this.viewer?.view('perspective');
    };
    $('twin-view').onchange = () => this.viewer?.view($('twin-view').value);
    $('twin-measure').onclick = async () => {
      const button = $('twin-measure');
      if (button.disabled || this.mode !== 'demo') return;
      button.disabled = true;
      const output = $('twin-measure-result');
      output.textContent = 'Midiendo durante 4 segundos…';
      const fps = await this.viewer.measureFrameRate();
      output.textContent = fps == null ? 'Medición interrumpida. Deja el visor a la vista y vuelve a intentar.'
        : `${fps.toLocaleString('es-MX', { maximumFractionDigits: 1 })} fotogramas por segundo en esta vista.`;
      this.render();
    };
    $('twin-fullscreen').onclick = async () => {
      try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.querySelector('.twin-stage').requestFullscreen(); }
      catch { this.notice('Este navegador no permite pantalla completa.'); }
    };
    if (!document.documentElement.requestFullscreen) $('twin-fullscreen').hidden = true;
    $('twin-reset-pose').onclick = () => { if (this.mode === 'demo') { void this.stop(); this.motion.reset(); this.updateSliders(); } };
    $('twin-tour').onclick = () => void this.tour();
    $('twin-voice-cancel').onclick = () => $('twin-voice-dialog').close();
    $('twin-voice-confirm').onclick = () => void this.confirmVoice();
    $('twin-voice-dialog').addEventListener('close', () => { this.pendingVoice = null; });
    this.createSliders(); this.bind(); this.render();
    this.timer = setInterval(() => void this.maintain(), 200);
    void this.startViewer();
  }
  notice(text = '') { $('twin-notice').textContent = text; }
  status(text) { $('twin-status').textContent = text; }
  async startViewer() {
    try {
      const { TwinViewer } = await import('./twin-viewer.js');
      if (this.disposed) return;
      this.viewer = new TwinViewer($('twin-viewport'), this.motion);
      this.viewer.onRendered = now => {
        if (this.lastRenderedCode && !this.motion.code && this.armed) $('twin-last').textContent = 'Detenido';
        this.lastRenderedCode = this.motion.code;
        if (this.receivedAt != null) {
          $('twin-latency').textContent = `${Math.max(0, now - this.receivedAt).toFixed(1)} ms · local`;
          this.receivedAt = null;
        }
      };
      this.viewer.onContextLost = () => { void this.stop(); this.notice('El visor perdió el contexto gráfico. Control detenido; vuelve a cargar la página.'); };
      $('twin-loading').hidden = true;
      this.status('DEMO local lista · activa el control para empezar'); this.render();
    } catch (e) {
      $('twin-loading').textContent = 'No se pudo cargar el visor 3D. Comprueba el soporte WebGL y vuelve a cargar la página.';
      this.notice(e.message); this.render();
    }
  }
  createSliders() {
    const labels = { turret: 'Plataforma', boom: 'Brazo principal', stick: 'Brazo secundario', bucket: 'Cucharón' };
    for (const [name, joint] of Object.entries(joints)) {
      const label = document.createElement('label'), text = document.createElement('span'), value = document.createElement('output'), input = document.createElement('input');
      text.textContent = labels[name]; input.type = 'range'; input.min = joint.min; input.max = joint.max; input.step = '.01'; input.value = joint.initial;
      input.dataset.joint = name; input.setAttribute('aria-label', labels[name] + ' · simulación local');
      input.oninput = () => { if (this.mode !== 'demo' || this.armed) return; this.motion.setJoint(name, Number(input.value)); value.value = Math.round(Number(input.value) * 180 / Math.PI) + '°'; };
      label.append(text, value, input); $('twin-joint-sliders').append(label);
    }
    this.updateSliders();
  }
  updateSliders() {
    for (const input of document.querySelectorAll('[data-joint]')) {
      input.value = this.motion.pose[input.dataset.joint];
      input.previousElementSibling.value = Math.round(Number(input.value) * 180 / Math.PI) + '°';
    }
  }
  eventStatus(data) {
    if (data.fault) { void this.stop(); this.notice(data.status); return; }
    if (data.status) this.status(data.status);
    if (data.code != null) $('twin-last').textContent = codeNames[data.code];
    if (data.receivedAt != null) {
      this.receivedAt = data.receivedAt;
      this.viewer?.invalidate();
    }
  }
  render() {
    const real = this.mode === 'real';
    $('twin-mode-label').textContent = real ? 'Vehículo real' : 'Simulación local';
    $('twin-mode-label').dataset.real = String(real);
    $('twin-pose').textContent = real ? 'Movimiento estimado' : 'Movimiento simulado';
    $('twin-pose-detail').hidden = !real;
    $('twin-benchmark').hidden = real;
    $('twin-measure').disabled = !this.viewer || this.viewer.lost || Boolean(this.viewer.measurement || this.armed);
    document.querySelector('.twin-health').hidden = !real;
    $('twin-unit').textContent = real ? 'Unidad ' + (validUnit ? unit : 'inválida') : 'Unidad de referencia · 20 cm';
    $('twin-arm').disabled = !this.viewer || this.viewer.lost || this.activating || this.startingMicrophone || this.stopping || (real && !this.connected);
    $('twin-arm').textContent = this.armed ? 'Desactivar control' : 'Activar control';
    $('twin-arm').setAttribute('aria-pressed', String(Boolean(this.armed)));
    $('twin-connect').hidden = !real;
    $('twin-connect').textContent = this.connected ? 'Reconectar unidad' : 'Conectar unidad';
    $('twin-joints').hidden = real;
    for (const input of document.querySelectorAll('[data-joint]')) input.disabled = real || this.armed;
    $('twin-tour').hidden = real;
    $('twin-tour').disabled = !this.viewer || this.viewer.lost || this.activating || this.stopping;
    $('twin-instruction').textContent = this.armed ? 'Control activo · ' + $('twin-source').selectedOptions[0].textContent : 'Activa el control para empezar.';
    for (const source of ['gesture', 'voice', 'gyro']) $(`twin-${source}-guide`).hidden = this.source !== source;
    for (const stick of this.sticks) stick.element.setAttribute('aria-disabled', String(!this.armed || this.source !== 'manual'));
  }
  async changeMode() {
    this.viewer?.endMeasurement();
    await this.stop(); this.closeConnections();
    this.mode = $('twin-mode').value; this.motion.known = false;
    $('twin-api-health').textContent = 'En espera';
    $('twin-ws-health').textContent = 'Sin sesión';
    showDatabaseStatus('twin-rds-health', 'Se comprueba al conectar');
    this.status(this.mode === 'demo' ? 'Simulación local lista' : 'Conecta la unidad y rearma el control'); this.render();
  }
  async activate() {
    if (this.armed) return this.stop();
    if (!this.viewer || this.viewer.lost || this.activating || this.startingMicrophone || this.stopping || document.hidden || (this.mode === 'real' && !this.connected)) return;
    if (this.source === 'gyro' && !isHandheldDevice()) {
      $('twin-gyro-warning').textContent = handheldTiltMessage;
      return;
    }
    $('twin-gyro-warning').textContent = '';
    $('twin-voice-warning').textContent = '';
    const epoch = ++this.epoch; this.activating = true; this.notice(); this.render();
    const startControl = () => {
      if (epoch !== this.epoch || document.hidden) return;
      this.armed = true;
      if (this.mode === 'real') this.sync.arm();
      if (this.source === 'gesture') this.camera.sample(this.camera.stream);
      this.status(this.mode === 'demo' ? 'DEMO · control local activo' : 'REAL armado · esperando nuevos eventos WSS');
      this.render();
    };
    const voiceFailed = message => {
      if (epoch !== this.epoch) return;
      if (this.armed) void this.stop();
      else {
        this.listener?.stop(); this.listener = null;
        this.startingMicrophone = false;
        $('twin-voice-status').textContent = '';
        this.render();
      }
      $('twin-voice-warning').textContent = message;
    };
    try {
      if (this.source === 'gesture') {
        const { CameraGestureInput, createPalmDetector } = await import('./assist.js');
        const detector = await createPalmDetector($('twin-landmarks'));
        if (epoch !== this.epoch) { detector.close(); return; }
        this.detector = detector; $('twin-camera').hidden = false;
        this.camera = new CameraGestureInput({ video: $('twin-video'), detect: v => detector.detect(v), draw: hands => detector.draw($('twin-video'), hands),
          press: (c, s) => this.press(c, s), release: s => this.release(s), ended: msg => { void this.stop(); this.notice(msg); },
          status: msg => { $('twin-input-status').textContent = msg; } });
        const ready = await this.camera.start();
        if (epoch !== this.epoch) return;
        if (!ready) throw new Error('No se pudo activar el control por cámara.');
      } else if (this.source === 'gyro') {
        if (!window.DeviceOrientationEvent) throw new Error('Este dispositivo no ofrece giroscopio al navegador.');
        if (DeviceOrientationEvent.requestPermission && await DeviceOrientationEvent.requestPermission() !== 'granted') throw new Error('No se autorizó el giroscopio.');
        this.gyroCenter = null; this.gyroLast = performance.now();
      } else if (this.source === 'voice') {
        const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!Speech) throw new Error('Este navegador no ofrece reconocimiento de voz.');
        this.startingMicrophone = true;
        $('twin-voice-status').textContent = 'Preparando micrófono…';
        const permission = requestMicrophone();
        if (permission) await permission;
        if (epoch !== this.epoch || document.hidden) return;
        this.listener = new KiwiListener({ Speech, onStatus: text => {
          if (this.startingMicrophone && this.listener?.listening) {
            this.startingMicrophone = false;
            startControl();
          }
          $('twin-voice-status').textContent = text;
        }, onCommand: text => { if (document.hasFocus()) this.voice(text); },
        onStop: () => void this.stop(), onError: voiceFailed });
        this.listener.start();
        return;
      }
      startControl();
    } catch (error) {
      if (epoch !== this.epoch) return;
      if (this.source === 'voice') voiceFailed(error.message);
      else if (this.source === 'gyro') $('twin-gyro-warning').textContent = error.message;
      else {
        const stopped = this.stop();
        const stopEpoch = this.epoch;
        await stopped;
        if (stopEpoch === this.epoch) this.notice(error.message);
      }
    }
    finally { if (epoch === this.epoch) this.activating = false; this.render(); }
  }
  press(code, source) {
    if (!this.armed || document.hidden || !motionCodes.includes(code) || (this.mode === 'real' && !this.catalog?.has(code))) return false;
    const allowed = this.source === 'manual' ? /^(key:|twin-.*-stick$|gamepad$|tour$)/.test(source)
      : source === ({ gesture: 'camera', gyro: 'gyro', voice: 'voice' })[this.source];
    if (!allowed) return false;
    this.inputs.delete(source); this.inputs.set(source, code); this.applyInput(); return true;
  }
  release(source) { if (this.inputs.delete(source)) this.applyInput(); }
  applyInput() {
    const next = Array.from(this.inputs.values()).at(-1) || 0;
    if (this.active === next) return;
    this.active = next;
    for (const stick of this.sticks) stick.showInput([next]);
    void this.send(next);
  }
  async send(code) {
    if (this.mode === 'demo') {
      this.motion.command(code, 450); $('twin-last').textContent = codeNames[code]; return;
    }
    if (!this.connected || (code && !this.armed)) return;
    const epoch = this.epoch, api = this.api;
    this.sync.expect(code);
    const data = { codigo: code, intencion: ++this.intent };
    if (code) data.duracion_ms = 450;
    this.status(code ? 'Solicitado · esperando evento WSS' : 'Parada solicitada');
    try {
      const result = await api.call('entrada', data, 1200);
      if (epoch !== this.epoch || api !== this.api) return;
      // La respuesta confirma recepción; no cambia la pose.
      if (result.cancelado || result.registro_ocupado) { await this.stop(); this.notice(result.mensaje || 'Orden cancelada. Rearma para continuar.'); }
    } catch (e) { if (epoch === this.epoch) { await this.stop(); this.notice(e.message); } }
  }
  async maintain() {
    if (!this.armed || document.hidden) return;
    if (this.source === 'manual') {
      const pad = Array.from(navigator.getGamepads?.() || []).find(p => p?.mapping === 'standard');
      if (pad?.buttons[8]?.pressed) { await this.stop(); return; }
      const drive = pad ? direction(pad.axes[0], pad.axes[1], vehicleDirections, .3) : 0;
      const bucket = pad ? direction(pad.axes[2], pad.axes[3], bucketDirections, .3) : 0;
      const code = bucket || drive;
      if (code) this.press(code, 'gamepad'); else this.release('gamepad');
    }
    if (this.source === 'gyro' && performance.now() - this.gyroLast > (this.gyroCenter ? 500 : 2000)) {
      const message = this.gyroCenter ? 'Se perdió la lectura de movimiento. Vuelve a activar el control.'
        : 'El navegador no está recibiendo datos de movimiento. Revisa los permisos del sensor.';
      void this.stop();
      $('twin-gyro-warning').textContent = message;
      return;
    }
    // Renueva una orden acotada; si este bucle se interrumpe, el visor vence solo.
    if (this.active && !this.renewing) {
      this.renewing = true;
      try { await this.send(this.active); } finally { this.renewing = false; }
    }
  }
  stop() {
    this.epoch++; this.armed = false; this.activating = false;
    this.inputs.clear(); this.active = 0; this.motion.stop(); this.sync.disarm();
    clearTimeout(this.voiceTimer); this.pendingVoice = null; this.listener?.stop(); this.listener = null;
    this.startingMicrophone = false;
    $('twin-voice-status').textContent = '';
    this.camera?.stop(); this.camera = null; this.detector?.close(); this.detector = null;
    $('twin-camera').hidden = true;
    if ($('twin-voice-dialog').open) $('twin-voice-dialog').close();
    for (const stick of this.sticks) { stick.clear(); stick.showInput([]); }
    $('twin-last').textContent = 'Detenido';
    if (this.stopping) return this.stopping;
    const real = this.mode === 'real', api = this.api;
    if (!real || !api?.token) { this.status('Simulación detenida'); this.updateSliders(); this.render(); return Promise.resolve(); }
    // La parada WSS tiene prioridad; REST conserva la parada global documentada.
    this.status('Visor detenido · solicitando parada a la API');
    this.stopping = Promise.allSettled([
      this.connected ? api.call('liberar', {}, 1200) : Promise.reject(new Error('WSS desconectado')),
      api.request('/vehiculos/' + unit + '/control', { method: 'DELETE' }),
    ]).then(results => {
      const confirmed = results.some(r => r.status === 'fulfilled' && r.value?.salidas_confirmadas === true);
      this.status(confirmed ? 'Salidas liberadas reportadas por placa · posición sin medir' : 'Visor detenido · parada física sin confirmar');
    }).finally(() => { this.stopping = null; this.updateSliders(); this.render(); });
    this.render(); return this.stopping;
  }
  async tour() {
    if (this.mode !== 'demo' || !this.viewer) return;
    await this.stop(); if (this.mode !== 'demo') return;
    $('twin-source').value = this.source = 'manual'; await this.activate();
    const epoch = this.epoch;
    for (const code of [2, 10, 1, 11, 12, 4, 13, 3]) {
      if (!this.armed || epoch !== this.epoch || this.mode !== 'demo') return;
      this.press(code, 'tour'); await new Promise(resolve => setTimeout(resolve, 550));
      this.release('tour'); await new Promise(resolve => setTimeout(resolve, 200));
    }
    if (epoch === this.epoch) await this.stop();
  }
  connectionDialog() {
    if (!validUnit) return this.notice('Unidad inválida. Abre el gemelo desde la unidad asignada.');
    void this.stop();
    this.buyerToken = config.comercial && unitParam !== null ? sessionStorage.getItem('excavadora.comprador:' + new URL(config.api).origin) : null;
    if (config.comercial && !this.buyerToken) { this.notice('Inicia sesión en Mis vehículos y abre el gemelo de tu unidad asignada.'); return; }
    $('twin-dialog-unit').textContent = unit; $('twin-token-label').hidden = Boolean(this.buyerToken);
    $('twin-token').required = !this.buyerToken; $('twin-consent').checked = false;
    $('twin-connect-error').textContent = ''; $('twin-real-dialog').showModal();
  }
  async connect() {
    if (!$('twin-consent').checked || this.mode !== 'real' || this.connecting) return;
    await this.stop(); this.closeConnections();
    const epoch = ++this.epoch; this.connecting = true;
    showDatabaseStatus('twin-rds-health', 'Consultando catálogo…', 'pending');
    const button = $('twin-real-form').querySelector('[type=submit]'); button.disabled = true;
    const token = this.buyerToken || $('twin-token').value;
    try {
      if (!validUnit || (new URL(config.api).protocol !== 'https:' && !['localhost','127.0.0.1'].includes(new URL(config.api).hostname))) throw new Error('Se requiere una API HTTPS y una unidad válida.');
      const { VehicleApi } = await import('./api.js');
      if (epoch !== this.epoch) return;
      const api = this.api = new VehicleApi(), observer = this.observer = new VehicleApi();
      api.token = observer.token = token;
      const rows = await api.get('/admin/vehiculos/' + unit + '/comandos');
      if (this.api === api) showDatabaseStatus('twin-rds-health', 'Catálogo disponible', 'ready');
      this.catalog = new Set(rows.filter(r => r.activo === 1 && rows.filter(other => other.activo === 1 && String(other.codigo).trim() === String(r.codigo).trim()).length === 1).map(r => Number(r.codigo)));
      observer.addEventListener('vehicle', e => {
        if (this.observer !== observer) return;
        // Las trazas actuales omiten id_vehiculo: su sala WSS autenticada fija la unidad.
        const scoped = e.detail.id_vehiculo == null && ['trama_dispositivo', 'orden_recibida', 'orden_sin_envio'].includes(e.detail.tipo)
          ? { ...e.detail, id_vehiculo: unit } : e.detail;
        this.sync.receive(scoped, performance.now());
      });
      const disconnected = () => {
        if (this.api !== api || this.mode !== 'real') return;
        this.connected = false; this.sync.disconnect(); $('twin-ws-health').textContent = 'Interrumpida';
        void this.stop(); this.closeConnections(); this.render();
      };
      api.addEventListener('disconnect', disconnected); observer.addEventListener('disconnect', disconnected);
      await Promise.all([api.open(token, 'iot-control'), observer.open(token, 'iot-monitor')]);
      if (epoch !== this.epoch || this.mode !== 'real') { if (this.api === api) this.closeConnections(); return; }
      this.connected = true; this.intent = 0; this.sync.connect();
      $('twin-api-health').textContent = 'Disponible'; $('twin-ws-health').textContent = 'Conectada';
      const state = await api.get('/vehiculos/' + unit + '/dispositivo');
      if (epoch !== this.epoch) return;
      this.notice(state.conectado ? 'Vehículo conectado. Activa el control para enviar órdenes.' : 'Vehículo sin conexión. Espera a que se conecte para controlar la excavadora.');
      $('twin-real-dialog').close(); $('twin-token').value = ''; this.render();
      // El estado actual sirve como información, nunca reproduce su último movimiento.
      void api.get('/salud').then(health => {
        if (this.api !== api) return;
        if (health.rds === 'disponible') showDatabaseStatus('twin-rds-health', 'Disponible', 'ready');
        else if (health.rds === 'no_disponible') showDatabaseStatus('twin-rds-health', 'No disponible', 'offline');
      }).catch(() => {});
    } catch (e) {
      if (epoch === this.epoch) { this.closeConnections(); $('twin-connect-error').textContent = e.message; this.notice(e.message); }
    } finally { this.connecting = false; button.disabled = false; this.render(); }
  }
  closeConnections() {
    const api = this.api, observer = this.observer; this.api = this.observer = null;
    this.connected = false; this.sync.disconnect(); api?.close(); observer?.close();
    if (api) keepLastDatabaseReading('twin-rds-health');
  }
  voice(text) {
    if (!this.armed || this.source !== 'voice' || $('twin-voice-dialog').open || this.active) return;
    const normalized = text.toLocaleLowerCase('es-MX').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    const orders = { 'avanza': 2, 'adelante': 2, 'retrocede': 3, 'atras': 3, 'gira a la izquierda': 10, 'gira a la derecha': 13,
      'pala izquierda': 1, 'pala derecha': 4, 'agarra': 11, 'suelta': 12 };
    const code = orders[normalized];
    if (!code) return this.notice('Orden no reconocida. Prueba «Kiwi, avanza» o «Kiwi, pala izquierda».');
    this.pendingVoice = { code, epoch: this.epoch };
    $('twin-voice-plan').textContent = `${codeNames[code]} durante 0.5 segundos · ${this.mode.toUpperCase()}.`;
    $('twin-voice-dialog').showModal();
  }
  async confirmVoice() {
    const plan = this.pendingVoice; $('twin-voice-dialog').close();
    if (!plan || plan.epoch !== this.epoch || !this.armed || this.source !== 'voice') return;
    this.press(plan.code, 'voice'); this.voiceTimer = setTimeout(() => this.release('voice'), 500);
  }
  bind() {
    window.addEventListener('keydown', e => {
      if (e.target.closest?.('input,select,[contenteditable]') || document.querySelector('dialog[open]')) return;
      if (e.code !== 'Escape' && e.target.closest?.('#logout')) return;
      if (e.code === 'Space' || e.code === 'Escape') { e.preventDefault(); void this.stop(); return; }
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || this.source !== 'manual') return;
      if (keyCodes[e.code]) { e.preventDefault(); this.press(keyCodes[e.code], 'key:' + e.code); }
    });
    window.addEventListener('keyup', e => this.release('key:' + e.code));
    window.addEventListener('deviceorientation', e => {
      if (!this.armed || this.source !== 'gyro' || !Number.isFinite(e.beta) || !Number.isFinite(e.gamma)) return;
      this.gyroLast = performance.now();
      const angle = screen.orientation?.angle ?? window.orientation ?? 0;
      this.gyroCenter ??= { beta: e.beta, gamma: e.gamma, angle };
      if (angle !== this.gyroCenter.angle) {
        void this.stop();
        $('twin-gyro-warning').textContent = 'Cambió la orientación del teléfono. Activa la inclinación de nuevo.';
        return;
      }
      const orientation = angle * Math.PI / 180;
      const dx = (e.gamma - this.gyroCenter.gamma) / 22, dy = (e.beta - this.gyroCenter.beta) / 22;
      const code = direction(dx * Math.cos(orientation) + dy * Math.sin(orientation), dy * Math.cos(orientation) - dx * Math.sin(orientation), vehicleDirections, .35);
      if (code) this.press(code, 'gyro'); else this.release('gyro');
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden) void this.stop(); });
    window.addEventListener('blur', () => {
      if (this.startingMicrophone || (this.source === 'gyro' && this.activating && !this.armed)) return;
      void this.stop();
    });
    window.addEventListener('pagehide', () => { void this.stop(); this.disposed = true; this.closeConnections(); clearInterval(this.timer); this.viewer?.dispose(); });
    window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
  }
}
