import { AccessForm, VehicleApi, vehicleId } from './api.js';
import { Joystick, bucketDirections, vehicleDirections } from './joystick.js';
import { PracticeControl } from './practice-control.js';
import { AssistPanel } from './assist-panel.js';
import { ControlTilt } from './control-tilt.js';
import { TwinMotion } from './twin-motion.js';
import { showDatabaseStatus } from './database-status.js';
import { ControlPresentation } from './control-presentation.js';

const $ = id => document.getElementById(id);
const { actions, resolveCommands, createController, gamepadInputs } = globalThis.VehicleDrive;
const guideMethods = { camera: 'start-camera', voice: 'listen-voice', tilt: 'start-gyro' };
const keysStorage = 'excavadora.keys';
const heartbeatTimeout = 650;
const cancelledOrder = { cancelado: true };

/** Coordina las entradas manuales, la sesión de control y las demos de esta pestaña. */
class DrivePage {
  constructor() {
    this.presentation = new ControlPresentation();
    this.api = new VehicleApi();
    this.practice = new PracticeControl(this.api, $('receipt'), vehicleId);
    this.modelMotion = new TwinMotion();
    this.modelRequest = 0;
    this.modelHeldCode = 0;
    $('operation-mode').onchange = () => {
      this.stopModel();
      this.practice.enabled = $('operation-mode').value === 'rest';
      this.practice.clear();
      this.show('');
      this.render();
    };
    this.intent = 0;
    this.revision = 0;
    this.cameraOrder = null;
    this.padInputs = new Set();
    this.stickInputs = new Map();
    this.controller = createController({
      send: (code, target, options) => this.send(code, options, target.camera),
      changed: ({ heldCode }) => {
        this.updateHeldModel(heldCode);
        this.render();
      },
      fault: error => { this.show(error.message); void this.stop(); },
      notice: message => {
        if (message || $('notice').dataset.tone !== 'info') this.show(message);
      },
    });
    const inputs = { enabled: () => this.controller.snapshot().armed && !this.assist.cameraActive && !this.gyro.active,
      press: (code, source) => this.press(code, source),
      replace: (code, source) => this.press(code, source, { replace: true }),
      release: source => this.releaseInput(source),
      preview: (...args) => this.presentation.stick(...args) };
    this.sticks = [
      new Joystick($('vehicle-stick'), vehicleDirections, inputs),
      new Joystick($('bucket-stick'), bucketDirections, inputs),
    ];
    this.assist = new AssistPanel(this, actions, () => this.renderControlMethod());
    this.gyro = new ControlTilt(this);
    document.querySelector('.mode-buttons').addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button || button.disabled || button.id === 'arm' || !this.canLeaveManual()) return;
      if (button.id === 'start-gyro' && this.gyro.requiresPhone) return;
      event.stopPropagation();
      $('control-modes').hidePopover?.();
      void this.switchFromManual(button.id);
    }, true);
    $('arm').onclick = () => {
      this.assist.dismissVoiceIssue();
      this.gyro.showWarning('');
      if (this.assist.listener) {
        this.assist.stopListening();
        this.assist.render();
      }
      if (this.controller.snapshot().armed) void this.stop();
      else this.activate();
    };
    $('stop').onclick = () => this.stop();
    $('run-demo').onclick = () => this.execution ? this.stop() : this.runDemo();
    $('demo').onchange = () => this.render();
    document.querySelectorAll('[data-code]').forEach(button => {
      button.onclick = () => {
        const code = Number(button.dataset.code);
        this.press(code, 'button:' + code);
        this.controller.release('button:' + code);
      };
    });
    this.api.addEventListener('vehicle', ({ detail }) => {
      if (detail.tipo === 'demo_movimiento' && detail.id_vehiculo === vehicleId && this.execution) {
        const current = this.practice.enabled
          ? detail.modo_demo === 'registro' && this.practice.isCurrentDemo(detail)
          : detail.id_ejecucion === this.execution;
        if (current) {
          this.modelMotion.command(Number(detail.codigo), detail.duracion_ms ?? 500);
          this.presentation.demoStep(detail.orden);
        }
      }
      if (!['demo_finalizada', 'demo_cancelada', 'error'].includes(detail.tipo)) return;
      if (this.practice.enabled) {
        if (detail.modo_demo !== 'registro' || detail.id_vehiculo !== vehicleId) return;
        if (this.practice.isCurrentDemo(detail)) this.finishDemo(detail);
        else if (this.startingDemo) this.earlyDemo = detail;
      } else if (detail.id_ejecucion) {
        if (detail.id_ejecucion === this.execution) this.finishDemo(detail);
        else if (this.startingDemo) this.earlyDemo = detail;
      }
    });
    this.api.addEventListener('disconnect', () => {
      $('control-options').hidePopover?.();
      $('control-modes').hidePopover?.();
      if ($('notice').dataset.tone === 'info') this.show('');
      this.stopModel();
      this.revision++;
      this.practice.clear();
      this.cameraOrder = null;
      this.commands = null;
      this.gyro.cancel();
      this.assist.cancel();
      this.execution = null;
      this.lease = false;
      this.showDevice('Consultando el vehículo');
      this.resetSticks();
      void this.controller.halt();
      this.render();
    });
    new AccessForm(this.api, 'iot-control', $('controls'), () => this.load());
    this.configureMobileOptions();
    this.configureKeys();
    this.bindInputs();
    setInterval(() => { this.gyro.stopIfUnavailable(); void this.heartbeat(); }, 150);
    setInterval(() => void this.refreshDevice(), 1500);
    this.render();
  }

  configureMobileOptions() {
    const options = $('control-options');
    if (!options.showPopover) return;
    const modes = $('control-modes');
    const mobile = matchMedia('(orientation: portrait) and (max-width: 760px), ' +
      '(orientation: landscape) and (max-width: 1100px) and (max-height: 600px), ' +
      '(pointer: coarse) and (max-width: 1200px)');
    const sections = [
      ['#open-bindings', '#control-options .options-buttons'],
      ['.main-nav', '#control-options .options-navigation'], ['#install', '#control-options .options-navigation'],
      ['.site-footer', '#control-options .options-navigation'],
      ['.mode-buttons', '.mode-menu-items'],
      ['.toolbar', '#header-control-status'],
    ].map(([selector, destination]) => {
      const element = document.querySelector(selector);
      const marker = document.createComment('desktop position');
      element.before(marker);
      return { element, marker, target: document.querySelector(destination) };
    });
    const reflow = () => {
      options.hidePopover();
      modes.hidePopover();
      document.body.toggleAttribute('data-mobile-control', mobile.matches);
      $('open-control-options').hidden = $('open-control-modes').hidden = !mobile.matches;
      for (const { element, marker, target } of sections) {
        if (mobile.matches) target.append(element);
        else marker.after(element);
      }
    };
    mobile.addEventListener('change', reflow);
    reflow();
    $('logout').addEventListener('click', () => options.hidePopover());
    modes.addEventListener('click', event => {
      if (event.target.closest('.mode-buttons button')) modes.hidePopover();
    });
    const video = $('gesture-video');
    video.addEventListener('resize', () => {
      if (video.videoWidth && video.videoHeight) {
        $('gesture-preview').style.setProperty('--camera-ratio', video.videoWidth / video.videoHeight);
      }
    });
  }

  async load() {
    const socket = this.api.socket;
    showDatabaseStatus('rds-health', 'Consultando catálogo…', 'pending');
    const base = '/admin/vehiculos/' + vehicleId;
    const [commands, demos, vehicle] = await Promise.all([
      this.api.get(base + '/comandos'), this.api.get(base + '/demos'), this.api.get(base).catch(() => null),
    ]).catch(error => {
      if (this.api.socket === socket) showDatabaseStatus('rds-health', 'Sin acceso al catálogo');
      throw error;
    });
    if (this.api.socket === socket) showDatabaseStatus('rds-health', 'Catálogo disponible', 'ready');
    document.querySelector('.page-heading h1').textContent = 'Control · ' + (vehicle?.nombre || 'Vehículo ' + vehicleId);
    this.commands = resolveCommands(commands).map;
    this.practice.commands = new Map(this.commands);
    if (!this.practice.commands.has(0)) {
      const stop = commands.filter(row => row.activo === 1 && /^(detener|parar|alto|stop)$/i.test(row.nombre.trim()));
      if (stop.length === 1) this.practice.commands.set(0, stop[0].id_comando);
    }
    this.commands.set(0, 0);
    $('demo').replaceChildren(new Option('Elige una demo', ''));
    for (const demo of demos.filter(d => d.activo === 1)) {
      const asiente = /^s[ií]$/i.test(demo.nombre.trim()) && /^dice s[ií]$/i.test(demo.descripcion?.trim());
      $('demo').add(new Option(asiente ? 'Asentir con la pala' : demo.nombre, demo.id_demo));
    }
    this.render();
    void this.refreshDevice();
    if (!this.modelLoading) this.modelLoading = this.loadModel();
  }

  async loadModel() {
    const status = $('control-model-status');
    const reset = $('control-model-reset');
    try {
      const { TwinViewer } = await import('./twin-viewer.js');
      if (this.pageClosed) return;
      const viewer = this.modelViewer = new TwinViewer($('control-model-viewport'), this.modelMotion, { followVehicle: true });
      reset.onclick = () => viewer.view('rear');
      viewer.onRendered = () => {
        status.textContent = 'El 3D reproduce las órdenes de control';
        reset.hidden = false;
        viewer.onRendered = null;
      };
      viewer.onContextLost = () => {
        this.stopModel();
        status.textContent = 'Vista 3D pausada. Recarga Control para recuperarla.';
      };
    } catch {
      status.textContent = 'No se pudo cargar la vista 3D. Los mandos siguen disponibles.';
      this.modelLoading = null;
    }
  }

  stopModel() {
    this.modelRequest++;
    this.modelHeldCode = 0;
    this.modelMotion.stop();
  }

  updateHeldModel(code) {
    if (this.modelHeldCode === code) return;
    if (!code) {
      this.stopModel();
      return;
    }
    if (this.modelMotion.hold(code)) {
      this.modelRequest++;
      this.modelHeldCode = code;
    }
  }

  show(message, tone = 'error') {
    const notice = $('notice');
    if (message && tone === 'info') notice.dataset.tone = tone;
    else delete notice.dataset.tone;
    const text = message || '';
    if (notice.textContent !== text) notice.textContent = text;
  }

  finishDemo(detail) {
    this.stopModel();
    this.execution = null;
    this.practice.execution = null;
    if (detail.mensaje) this.show(detail.mensaje);
    else if (detail.tipo === 'demo_finalizada') {
      const { pasos_enviados: sent, pasos_sin_envio: skipped } = detail;
      this.show(Number.isInteger(sent) && Number.isInteger(skipped)
        ? `Demo completada. Envíos a la placa: ${sent} de ${sent + skipped}.`
        : 'Demo completada.');
    } else this.show('Demo cancelada.');
    this.render();
  }

  showDevice(message, state = 'pending') {
    const status = $('device-status');
    if (status.textContent !== message) status.textContent = message;
    status.dataset.state = state;
  }

  async refreshDevice() {
    const socket = this.api.socket;
    if (socket?.readyState !== WebSocket.OPEN || this.checkingDevice === socket || document.hidden) return;
    this.checkingDevice = socket;
    try {
      const device = await this.api.call('estado', {}, 1000);
      if (this.api.socket !== socket) return;
      if (device.listo) this.showDevice('Vehículo listo', 'ready');
      else if (device.conectado) this.showDevice('Vehículo conectado · control Wi-Fi en espera');
      else this.showDevice('Vehículo sin conexión', 'offline');
    } catch {
      if (this.api.socket === socket) this.showDevice('Estado no disponible', 'offline');
    } finally {
      if (this.checkingDevice === socket) this.checkingDevice = null;
    }
  }

  render() {
    const { armed, active, pulse } = this.controller.snapshot();
    const cameraActive = this.assist?.cameraActive;
    const functions = armed && !cameraActive;
    const manual = functions && !this.gyro.active;
    const switching = this.busy || this.stopping || this.execution;
    $('arm').disabled = Boolean(switching || cameraActive || this.gyro.active || this.assist?.running);
    $('operation-mode').disabled = armed || !!this.stopping || !!this.busy || !!this.execution ||
      !!this.assist?.running || !!cameraActive || !!this.assist?.listener || this.gyro.active;
    $('arm').setAttribute('aria-pressed', String(manual));
    const anotherMethod = cameraActive || this.gyro.active || this.assist?.running || this.assist?.listener;
    const hint = manual ? 'Mantén el joystick para mover y suéltalo para detenerte.'
      : anotherMethod ? 'Detén el método activo para usar los joysticks.'
        : switching ? 'Joysticks en pausa. Espera a que termine la operación.' : 'Activa Manual para usar los joysticks.';
    if ($('manual-hint').textContent !== hint) $('manual-hint').textContent = hint;
    $('stop').disabled = !this.hasControlConnection();
    $('stop').title = $('stop').disabled ? 'Disponible al conectar el control' : 'Detener el control de esta sesión';
    $('run-demo').disabled = this.busy || (!this.execution && !$('demo').value);
    $('run-demo').textContent = this.execution ? 'Cancelar' : 'Ejecutar';
    $('demo').disabled = this.busy || !!this.execution;
    for (const stick of this.sticks || []) stick.element.setAttribute('aria-disabled', String(!manual));
    const speed = $('control-model-speed');
    const speedLabel = `Velocidad 3D ×${String(this.modelMotion.travelMultiplier).replace('.', ',')}`;
    if (speed.value !== speedLabel) speed.value = speedLabel;
    document.querySelectorAll('[data-code]').forEach(button => {
      const code = Number(button.dataset.code);
      button.disabled = !functions || !this.commands?.has(code);
      button.toggleAttribute('data-active', functions && (pulse === code || active === code));
    });
    this.assist?.render();
    this.gyro.render();
    for (const [id, description] of [['start-camera', 'Gestos con la mano'], ['listen-voice', 'Di una orden en voz alta'], ['start-gyro', 'Inclina el teléfono']]) {
      const button = $(id);
      const text = id === 'start-gyro' && this.gyro.requiresPhone ? 'Requiere un celular o tableta'
        : id === 'start-gyro' && !this.gyro.supported ? 'Sensor de inclinación no disponible'
        : button.disabled ? (this.practice.enabled ? 'Disponible en Vehículo real'
        : switching ? 'Espera a que termine la operación' : 'Pausa el método activo para cambiar') : description;
      const label = button.querySelector('span');
      if (label.textContent !== text) label.textContent = text;
    }
    this.renderControlMethod();
    this.presentation.update({ execution: this.execution, armed, functions, commands: this.commands });
  }

  renderControlMethod() {
    const mode = this.assist.cameraActive ? 'camera'
      : this.assist.listener || this.assist.running ? 'voice'
        : this.gyro.active ? 'tilt' : this.assist.voiceIssue ? 'voice' : '';
    if (mode && document.body.dataset.assistMode !== mode) {
      document.body.dataset.assistMode = mode;
      document.querySelector('.shell').scrollTop = 0;
    } else if (!mode) {
      delete document.body.dataset.assistMode;
    }
    const selected = $(guideMethods[mode] || 'arm');
    const previous = document.querySelector('.mode-buttons button[aria-current="true"]');
    if (selected !== previous) {
      previous?.removeAttribute('aria-current');
      selected.setAttribute('aria-current', 'true');
    }
    const label = selected.querySelector('strong').textContent;
    const trigger = $('open-control-modes');
    if (trigger.textContent !== label) trigger.textContent = label;
  }

  activate(source) {
    if (this.assist.cameraActive && source !== 'camera') return false;
    if (this.gyro.active && source !== 'gyro') return false;
    if (this.busy || this.stopping || !this.commands || this.execution || this.assist.running || document.hidden) return false;
    if (this.practice.enabled && !this.practice.commands.has(0)) {
      this.show('La práctica REST requiere un comando de parada identificable en el catálogo activo.');
      return false;
    }
    const camera = source === 'camera';
    const armed = this.controller.arm({
      commands: this.commands, transport: 'wifi', camera,
      pulseCodes: [],
    });
    if (armed) this.show('');
    return armed;
  }

  hasControlConnection() {
    return Boolean(this.commands && this.api.socket?.readyState === WebSocket.OPEN);
  }

  canLeaveManual() {
    const state = this.controller.snapshot();
    return state.armed && !this.assist.cameraActive && !this.gyro.active &&
      !state.active && !state.pending && !state.heldCode && !state.pulse && !state.stopFailed;
  }

  async switchFromManual(id) {
    const stopped = this.stop();
    const revision = this.revision;
    // iOS requiere solicitar el sensor durante el toque, antes de esperar la liberación.
    const permission = id === 'start-gyro' && window.DeviceOrientationEvent?.requestPermission;
    try {
      const granted = !permission || await window.DeviceOrientationEvent.requestPermission() === 'granted';
      const released = await stopped;
      if (revision !== this.revision || !released || !this.canUseAssist()) return;
      if (!granted) return this.gyro.showWarning('Permite el acceso a los sensores de movimiento.');
      if (id === 'start-gyro') await this.gyro.toggle(true);
      else if (id === 'start-camera') await this.assist.startCamera();
      else if (id === 'listen-voice') await this.assist.toggleListening();
    } catch (error) {
      if (revision === this.revision) this.show(error.message);
    }
  }

  canUseAssist(source, allowManualSwitch = false) {
    return !this.practice.enabled && this.hasControlConnection() && !this.busy && !this.stopping && !this.execution &&
      (!this.gyro.active || source === 'gyro') && !document.hidden &&
      (!this.controller.snapshot().armed || (allowManualSwitch && this.canLeaveManual()));
  }

  press(code, source, options) {
    if (code === 0) { void this.stop(); return; }
    if (source === 'camera' ? !this.assist.camera.stream : this.assist.cameraActive) return;
    if (this.gyro.active && source !== 'gyro' && !source.startsWith('button:')) return;
    if (code === 8) { if (!document.hidden) void this.runDemo(); return; }
    if (document.hidden || !this.controller.press(code, source, options)) return;
    if (source.startsWith('key:') || source.startsWith('pad:')) {
      this.stickInputs.set(source, code);
      this.showStickInputs();
    }
    return true;
  }

  reflectAssistMovement(code) {
    if (this.assistedMovement === code) return;
    this.assistedMovement = code;
    this.showStickInputs();
  }

  showStickInputs() {
    const commands = Array.from(this.stickInputs.values()).reverse();
    if (this.assistedMovement) commands.unshift(this.assistedMovement);
    for (const stick of this.sticks) stick.showInput(commands, this.assistedMovement);
  }

  releaseInput(source) {
    this.controller.release(source);
    if (this.stickInputs.delete(source)) this.showStickInputs();
  }

  resetSticks() {
    this.stickInputs.clear();
    this.assistedMovement = 0;
    this.showStickInputs();
    for (const stick of this.sticks) stick.clear();
  }

  async send(code, options, camera = false) {
    if (!this.api.socket || (code !== 0 && options.stillWanted?.() === false)) return cancelledOrder;
    const revision = this.revision;
    const timed = options.duration !== undefined;
    const viewRequest = timed ? ++this.modelRequest : this.modelRequest;
    if (timed && !code) this.stopModel();
    // Las entradas mantenidas se reflejan desde el mando local.
    // Las secuencias temporizadas de voz conservan la confirmación de la API.
    if (this.practice.enabled) {
      const result = await this.practice.move(code, options);
      if (code === 6 && revision === this.revision && !result.cancelado) this.modelMotion.toggleTravelSpeed();
      return result;
    }
    const action = actions.find(item => item.code === code);
    const data = { codigo: action.wireCode ?? code, intencion: ++this.intent };
    if (data.codigo === bucketDirections.right && options.duration === undefined) data.mantener = true;
    if (data.codigo === 9) data.pulso_ms = action.duration;
    if (options.duration !== undefined) data.duracion_ms = options.duration;
    const result = await this.api.call('entrada', data);
    if (revision !== this.revision || data.intencion !== this.intent || result.cancelado) return result;
    this.lease = result.sesion_activa === true;
    if (code === 6 && !result.registro_ocupado && !result.requiere_nueva_entrada &&
        (result.recibida || result.orden_enviada || result.salidas_confirmadas)) this.modelMotion.toggleTravelSpeed();
    if (timed && code && viewRequest === this.modelRequest && !result.registro_ocupado && !result.requiere_nueva_entrada &&
        options.stillWanted?.() !== false && (result.recibida || result.orden_enviada || result.salidas_confirmadas)) {
      this.modelMotion.command(code, options.duration);
    }
    this.cameraOrder = code && this.assist.camera.stream ? result : null;
    if (this.assist.camera.stream) this.assist.renderCameraMovement();
    if (result.orden_enviada) {
      this.show(code === 0 ? 'Parada enviada al vehículo.' : 'Orden enviada al vehículo.', 'info');
    } else if (code && result.recibida) {
      this.show('El servidor recibió la orden. No hay confirmación del vehículo.', 'info');
    }
    return result;
  }

  stop() {
    this.stopModel();
    this.revision++;
    if (this.stopping) return this.stopping;
    this.gyro.cancel();
    this.assist.cancel();
    this.stopping = this.release().finally(() => { this.stopping = null; this.render(); });
    this.render();
    return this.stopping;
  }

  async release() {
    // Se libera la sesión por el mismo canal, aunque una orden siga en vuelo.
    this.stopModel();
    this.lease = false;
    const cancel = this.execution || this.startingDemo;
    this.execution = null;
    const idle = this.controller.halt();
    this.resetSticks();
    let released = true;
    try {
      const jobs = [];
      if (this.practice.enabled) {
        if (cancel && this.practice.execution) jobs.push(this.practice.cancelDemo());
      } else {
        if (this.api.socket) jobs.push(this.api.call('liberar'));
        if (cancel) jobs.push(this.api.call('demo_cancelar'));
      }
      for (const result of await Promise.all(jobs)) {
        if (result.orden_enviada) this.show('Parada enviada al vehículo.', 'info');
        else if (result.salidas_confirmadas === false) {
          released = false;
          this.show(result.mensaje);
        }
      }
    } catch (error) {
      released = false;
      if (this.api.socket) this.show(error.message);
    }
    await idle;
    return released && !this.controller.snapshot().stopFailed;
  }

  async runDemo() {
    const id = Number($('demo').value);
    if (this.busy || this.stopping || this.execution || !id || document.hidden) return;
    this.busy = true;
    this.show('');
    this.render();
    try {
      const release = this.stop();
      const revision = this.revision;
      await release;
      if (revision !== this.revision || document.hidden) return;
      this.startingDemo = true;
      const result = this.practice.enabled ? await this.practice.startDemo(id)
        : await this.api.call('demo_iniciar', { id_demo: id });
      if (revision !== this.revision || document.hidden) await this.stop();
      else if (this.earlyDemo && (this.practice.enabled ? this.practice.isCurrentDemo(this.earlyDemo)
        : this.earlyDemo.id_ejecucion === result.id_ejecucion)) this.finishDemo(this.earlyDemo);
      else this.execution = this.practice.enabled ? result.id_demo : result.id_ejecucion;
    } catch (error) {
      this.show(error.message);
      await this.stop();
    } finally {
      this.earlyDemo = null;
      this.startingDemo = this.busy = false;
      this.render();
    }
  }

  async heartbeat() {
    if (this.practice.enabled) return;
    const revision = this.revision;
    if (this.renewing === revision || (!this.execution && !this.lease)) return;
    this.renewing = revision;
    const execution = this.execution;
    const intent = this.intent;
    try {
      const result = await this.api.call(execution ? 'demo_latido' : 'latido', {}, heartbeatTimeout);
      if (!execution && result.sesion_activa === false && revision === this.revision && intent === this.intent) {
        this.lease = false;
      }
    }
    catch (error) {
      if (revision === this.revision && execution && this.execution === execution) {
        this.show(error.message);
        await this.stop();
      }
    } finally { if (this.renewing === revision) this.renewing = null; }
  }

  configureKeys() {
    const defaults = Object.fromEntries(actions.map(action => [action.code, action.key]));
    const read = () => {
      try { return JSON.parse(localStorage.getItem(keysStorage)) || {}; } catch { return {}; }
    };
    this.keys = { ...defaults, ...read() };
    const action = $('binding-action');
    const key = $('binding-key');
    const notice = $('binding-notice');
    action.replaceChildren(...actions.map(item => new Option(item.name, item.code)));
    const refresh = () => {
      key.value = this.keys[action.value];
      notice.textContent = '';
    };
    action.onchange = refresh;
    key.addEventListener('keydown', event => {
      if (event.code === 'Tab' || event.code === 'Escape') return;
      event.preventDefault();
      if (Object.entries(this.keys).some(([code, value]) => code !== action.value && value === event.code)) {
        notice.textContent = 'Esa tecla ya está asignada.';
        return;
      }
      this.keys[action.value] = key.value = event.code;
      localStorage.setItem(keysStorage, JSON.stringify(this.keys));
      notice.textContent = '';
    });
    $('reset-keys').onclick = () => {
      localStorage.removeItem(keysStorage);
      this.keys = { ...defaults };
      refresh();
    };
    refresh();
    $('open-bindings').onclick = () => {
      $('control-options').hidePopover?.();
      if (this.controller.snapshot().armed || this.execution || this.startingDemo || this.gyro.active || this.assist.cameraActive || this.assist.running) {
        void this.stop();
      }
      $('key-settings').showModal();
      this.render();
    };
  }

  bindInputs() {
    window.addEventListener('keydown', event => {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || !this.api.socket ||
          event.target.closest?.('input,select,[contenteditable],#control-options button,#control-modes button,#open-control-options,#open-control-modes,#logout')) return;
      if ($('key-settings').open && event.target.closest?.('button')) return;
      const action = actions.find(item => this.keys[item.code] === event.code);
      if (!action) return;
      event.preventDefault();
      this.press(action.code, 'key:' + event.code);
    });
    window.addEventListener('keyup', event => this.releaseInput('key:' + event.code));
    document.addEventListener('visibilitychange', () => { if (document.hidden) void this.stop(); });
    window.addEventListener('blur', () => {
      if (this.assist.camera.stream || this.assist.cameraRequest) {
        this.assist.camera.pauseTracking('Control en pausa. Regresa al panel y centra la mano.');
        return;
      }
      if (this.controller.snapshot().armed || this.execution || this.startingDemo || this.assist.running ||
          (this.assist.listener && !this.assist.startingMicrophone)) void this.stop();
    });
    window.addEventListener('pagehide', () => {
      this.pageClosed = true;
      this.modelViewer?.dispose();
      this.gyro.cancel();
      this.assist.cancel();
      this.api.close();
    });
    const poll = () => {
      const pad = Array.from(navigator.getGamepads?.() || []).find(p => p?.mapping === 'standard');
      const next = pad ? gamepadInputs(pad, .25, this.padInputs) : new Set();
      const gamepad = pad ? pad.id : 'Pulsa un botón del mando para detectarlo.';
      if ($('gamepad').textContent !== gamepad) $('gamepad').textContent = gamepad;
      for (const action of actions) {
        const binding = action.code === 14 ? 'b6' : action.pad;
        if (this.api.socket && next.has(binding) && !this.padInputs.has(binding)) this.press(action.code, 'pad:' + binding);
      }
      // Procesa primero las nuevas direcciones de este cuadro del mando.
      for (const binding of this.padInputs) {
        if (!next.has(binding)) this.releaseInput('pad:' + binding);
      }
      this.padInputs = next;
      requestAnimationFrame(poll);
    };
    requestAnimationFrame(poll);
  }
}

new DrivePage();

$('install').hidden = !(navigator.userAgentData?.platform === 'Android' || /\bAndroid\b/i.test(navigator.userAgent));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
