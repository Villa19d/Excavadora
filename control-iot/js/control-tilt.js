import { bucketDirections, direction, vehicleDirections } from './joystick.js';
import { codeNames } from './twin-config.js';

const neutralDegrees = 10;
const firstReadingTimeout = 2000;
const readingTimeout = 500;
export const handheldTiltMessage = 'La inclinación requiere un celular o tableta con sensor de movimiento. En computadora usa los joysticks o el teclado.';

export function isHandheldDevice(browser = window) {
  const { userAgent = '', userAgentData, platform, maxTouchPoints = 0 } = browser.navigator || {};
  return Boolean(userAgentData?.mobile || /Android|iPhone|iPad|iPod/i.test(userAgent) ||
    (platform === 'MacIntel' && maxTouchPoints > 1));
}

export class ControlTilt {
  constructor(drive) {
    this.drive = drive;
    this.toggleButton = document.getElementById('start-gyro');
    this.holdButton = document.getElementById('gyro-bucket');
    this.status = document.getElementById('gyro-status');
    this.warning = document.getElementById('tilt-warning');
    this.session = null;
    this.toggleButton.onclick = () => void this.toggle();
    this.holdButton.addEventListener('pointerdown', event => {
      if (event.button === 0 && this.hold(event.pointerId)) this.holdButton.setPointerCapture(event.pointerId);
    });
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      this.holdButton.addEventListener(name, event => this.release(event.pointerId));
    }
    for (const name of ['keydown', 'keyup']) {
      this.holdButton.addEventListener(name, event => {
        if (event.code !== 'Space' && event.code !== 'Enter') return;
        event.preventDefault();
        event.stopPropagation();
        if (name === 'keyup') this.release(event.code);
        else if (!event.repeat) this.hold(event.code);
      });
    }
    this.holdButton.addEventListener('blur', () => {
      const held = this.session?.held;
      if (typeof held === 'string') this.release(held);
    });
    window.addEventListener('deviceorientation', event => this.sample(event));
  }

  get active() { return this.session !== null; }
  get requiresPhone() { return !isHandheldDevice(); }

  get supported() { return Boolean(window.isSecureContext && window.DeviceOrientationEvent); }

  render() {
    const session = this.session;
    const available = !this.requiresPhone && this.supported && this.drive.canUseAssist('gyro', true) && !this.drive.assist.cameraActive && !this.drive.assist.listener;
    this.toggleButton.hidden = !this.drive.hasControlConnection();
    this.toggleButton.disabled = !this.requiresPhone && !session && !available;
    this.toggleButton.setAttribute('aria-pressed', String(Boolean(session)));
    this.holdButton.hidden = !session?.listening;
    this.holdButton.setAttribute('aria-pressed', String(session?.held != null));
    this.status.hidden = !session?.listening;
    const message = !session?.center ? 'Mantén el teléfono quieto para calibrar.'
      : session.needsCenter ? 'Vuelve al centro.'
        : session.code ? `Inclinación detectada · ${codeNames[session.code]}`
        : session.held === null ? 'Inclina para conducir.' : 'Inclina a los lados para girar la pala.';
    if (this.status.textContent !== message) this.status.textContent = message;
  }

  async toggle(permissionGranted = false) {
    if (this.session) { void this.drive.stop(); return; }
    if (this.toggleButton.disabled || this.toggleButton.hidden) return;
    if (this.requiresPhone) {
      this.showWarning(handheldTiltMessage);
      return;
    }
    this.showWarning('');
    const session = this.session = { listening: false, center: null, needsCenter: true, held: null, code: 0 };
    this.drive.render();
    try {
      const orientation = window.DeviceOrientationEvent;
      if (!permissionGranted && typeof orientation.requestPermission === 'function' && await orientation.requestPermission() !== 'granted') {
        throw new Error('Permite el acceso a los sensores de movimiento.');
      }
      if (this.session !== session) return;
      if (document.hidden || !this.drive.canUseAssist('gyro') || !this.drive.activate('gyro')) {
        throw new Error('No se pudo activar el giroscopio.');
      }
      session.listening = true;
      session.deadline = performance.now() + firstReadingTimeout;
      this.drive.render();
    } catch (error) {
      if (this.session !== session) return;
      this.cancel();
      this.drive.render();
      this.showWarning(error.message);
    }
  }

  hold(source) {
    const session = this.session;
    if (!session?.listening || session.held !== null) return false;
    session.held = source;
    this.centerBeforeMoving(session);
    return true;
  }

  release(source) {
    const session = this.session;
    if (!session || session.held !== source) return;
    session.held = null;
    this.centerBeforeMoving(session);
  }

  centerBeforeMoving(session) {
    session.needsCenter = true;
    this.command(session, 0);
    this.render();
  }

  sample({ beta, gamma }) {
    const session = this.session;
    if (!session?.listening || !Number.isFinite(beta) || !Number.isFinite(gamma) || this.stopIfUnavailable()) return;
    const angle = screen.orientation?.angle ?? window.orientation ?? 0;
    const center = session.center ??= { beta, gamma, angle };
    if (angle !== center.angle) {
      void this.drive.stop();
      this.showWarning('Cambió la orientación del teléfono. Activa el giroscopio de nuevo.');
      return;
    }
    session.deadline = performance.now() + readingTimeout;
    const radians = angle * Math.PI / 180;
    const pitch = (beta - center.beta + 540) % 360 - 180;
    const roll = gamma - center.gamma;
    const x = roll * Math.cos(radians) + pitch * Math.sin(radians);
    const y = pitch * Math.cos(radians) - roll * Math.sin(radians);
    if (session.needsCenter) {
      if (Math.hypot(x, y) <= neutralDegrees) {
        session.needsCenter = false;
        this.render();
      }
      return;
    }
    const code = session.held === null ? direction(x, y, vehicleDirections, neutralDegrees)
      : direction(x, 0, bucketDirections, neutralDegrees);
    this.command(session, code);
  }

  command(session, code) {
    if (session.code === code) return;
    if (code && this.drive.press(code, 'gyro', { replace: true })) session.code = code;
    else {
      this.drive.releaseInput('gyro');
      session.code = 0;
    }
    this.drive.reflectAssistMovement(session.code);
    this.render();
  }

  stopIfUnavailable() {
    const session = this.session;
    if (!session?.listening) return false;
    if (!this.drive.controller.snapshot().armed) {
      void this.drive.stop();
      return true;
    }
    if (performance.now() < session.deadline) return false;
    void this.drive.stop();
    this.showWarning(session.center ? 'Se perdió la lectura de movimiento. Activa el giroscopio de nuevo.' :
      'El navegador no está recibiendo datos de movimiento. Revisa los permisos del sensor.');
    return true;
  }

  showWarning(message) {
    if (this.warning.textContent !== message) this.warning.textContent = message;
    this.warning.hidden = !message;
  }

  cancel() {
    const held = this.session?.held;
    this.session = null;
    this.showWarning('');
    if (Number.isInteger(held) && this.holdButton.hasPointerCapture(held)) this.holdButton.releasePointerCapture(held);
  }
}
