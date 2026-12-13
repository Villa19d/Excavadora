import test from 'node:test';
import assert from 'node:assert/strict';
import { ControlTilt } from '../control-iot/js/control-tilt.js';

class Button extends EventTarget {
  attributes = new Map();
  setAttribute(name, value) { this.attributes.set(name, value); }
}

function setup(navigator = { userAgent: 'Mozilla/5.0 (Linux; Android 14)' }) {
  const buttons = new Map();
  const actions = [];
  globalThis.document = {
    hidden: false,
    getElementById(id) {
      if (!buttons.has(id)) buttons.set(id, new Button());
      return buttons.get(id);
    },
  };
  globalThis.window = Object.assign(new EventTarget(), { isSecureContext: true, DeviceOrientationEvent: class {}, navigator });
  globalThis.screen = { orientation: { angle: 0 } };
  const drive = {
    hasControlConnection: () => true,
    canUseAssist: source => source === 'gyro',
    controller: { snapshot: () => ({ armed: true }) },
    assist: {},
    activate: source => source === 'gyro',
    press(code, source, options) {
      assert.equal(source, 'gyro');
      assert.equal(options.replace, true);
      actions.push(code);
      return true;
    },
    releaseInput() { actions.push(0); },
    reflectAssistMovement() {},
    show(message) { this.message = message; },
    stop() { tilt.cancel(); tilt.render(); actions.push('parar'); },
    render() { tilt.render(); },
  };
  const tilt = new ControlTilt(drive);
  tilt.render();
  const sample = (beta = 55, gamma = 0) => tilt.sample({ beta, gamma });
  return { tilt, drive, actions, buttons, sample };
}

test('calibra el centro, respeta diez grados y traduce la inclinación al eje dominante', async () => {
  const { tilt, actions, sample } = setup();
  await tilt.toggle();
  sample(55, 0);
  sample(60, 5);
  sample(41, 2);
  sample(68, 0);
  sample(59, -17);
  sample(55, 12);
  sample();
  assert.deepEqual(actions, [2, 3, 10, 13, 0]);
});

test('cambiar entre carro y pala libera la orden y exige volver al centro', async () => {
  const { tilt, actions, sample, buttons } = setup();
  await tilt.toggle();
  sample();
  sample(55, 16);
  assert.ok(tilt.hold(1));
  assert.equal(buttons.get('gyro-bucket').attributes.get('aria-pressed'), 'true');
  sample(55, 16);
  assert.deepEqual(actions, [13, 0]);
  sample();
  sample(40, 0);
  sample(55, 16);
  sample(55, -16);
  tilt.release(99);
  assert.deepEqual(actions, [13, 0, 4, 1]);
  tilt.release(1);
  sample(55, -16);
  assert.deepEqual(actions, [13, 0, 4, 1, 0]);
  sample();
  sample(55, -16);
  await tilt.toggle();
  assert.deepEqual(actions, [13, 0, 4, 1, 0, 10, 'parar']);
  assert.equal(tilt.active, false);
});

test('usa los ejes de la pantalla en horizontal y se detiene si cambia de orientación', async () => {
  const { tilt, actions, buttons, sample } = setup();
  screen.orientation.angle = 90;
  await tilt.toggle();
  sample();
  sample(55, 16);
  sample(71, 0);
  screen.orientation.angle = 0;
  sample();
  assert.deepEqual(actions, [2, 13, 'parar']);
  assert.match(buttons.get('tilt-warning').textContent, /Cambió la orientación/);
});

test('detiene tras perder lecturas y no usa una lectura tardía para reanudar', async () => {
  const { tilt, actions, buttons, sample } = setup();
  await tilt.toggle();
  sample();
  sample(40, 0);
  tilt.session.deadline = 0;
  sample(55, 16);
  sample(55, -16);
  assert.deepEqual(actions, [2, 'parar']);
  assert.match(buttons.get('tilt-warning').textContent, /perdió la lectura/);
});

test('desactiva el giroscopio si el controlador se desarma', async () => {
  const { tilt, actions, drive, sample } = setup();
  await tilt.toggle();
  sample();
  drive.controller.snapshot = () => ({ armed: false });
  sample(40, 0);
  assert.deepEqual(actions, ['parar']);
  assert.equal(tilt.active, false);
});

test('solicita permiso desde la activación y respeta si se deniega', async () => {
  const { tilt, buttons, actions } = setup();
  window.DeviceOrientationEvent.requestPermission = async () => 'denied';
  await tilt.toggle();
  assert.equal(tilt.active, false);
  assert.deepEqual(actions, []);
  assert.match(buttons.get('tilt-warning').textContent, /Permite el acceso/);
});

test('una computadora con API de orientación muestra el aviso sin activar el control', async () => {
  const { tilt, actions, buttons, sample } = setup({ userAgent: 'Mozilla/5.0 (Windows NT 10.0)', maxTouchPoints: 10 });
  window.DeviceOrientationEvent.requestPermission = () => assert.fail('No debe pedir permiso en computadora');
  assert.equal(buttons.get('start-gyro').disabled, false);
  await tilt.toggle();
  await tilt.toggle();
  sample(40, 15);
  assert.equal(tilt.active, false);
  assert.equal(buttons.get('start-gyro').attributes.get('aria-pressed'), 'false');
  assert.equal(buttons.get('tilt-warning').hidden, false);
  assert.match(buttons.get('tilt-warning').textContent, /celular o tableta/);
  assert.deepEqual(actions, []);
});

test('un iPad identificado como Mac conserva el control por inclinación', async () => {
  const { tilt, actions, sample } = setup({ userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 5 });
  await tilt.toggle();
  sample();
  sample(40, 0);
  assert.equal(tilt.active, true);
  assert.deepEqual(actions, [2]);
});
