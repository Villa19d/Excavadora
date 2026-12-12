import assert from 'node:assert/strict';
import test from 'node:test';
import { Joystick, vehicleDirections, bucketDirections } from '../control-iot/js/joystick.js';
import { TwinMotion } from '../control-iot/js/twin-motion.js';
import drive from '../app/panel/drive-controller.js';

test('los joysticks reflejan la última dirección y regresan al centro', () => {
  function createStick(codes) {
    const offsets = new Map();
    let assisted = false;
    const element = Object.assign(new EventTarget(), {
      querySelector: () => ({ style: { setProperty: (key, value) => offsets.set(key, value) } }),
      getBoundingClientRect: () => ({ width: 200, left: 0, top: 0 }),
      setPointerCapture() {},
      toggleAttribute(_name, value) { assisted = value; },
    });
    const stick = new Joystick(element, codes, { enabled: () => true, press() {}, release() {} });
    return {
      show: (commands, code) => stick.showInput(commands, code),
      assisted: () => assisted,
      position: () => [offsets.get('--stick-x'), offsets.get('--stick-y')],
      pointer: (type, x, y) => element.dispatchEvent(Object.assign(new Event(type), {
        pointerId: 1, button: 0, clientX: x, clientY: y,
      })),
    };
  }

  const vehicle = createStick(vehicleDirections);
  const bucket = createStick(bucketDirections);
  for (const stick of [vehicle, bucket]) stick.show([13, 2, 11]);
  assert.deepEqual(vehicle.position(), ['66px', '0px']);
  assert.deepEqual(bucket.position(), ['0px', '-66px']);

  for (const stick of [vehicle, bucket]) stick.show([12], 12);
  assert.deepEqual(vehicle.position(), ['0px', '0px']);
  assert.deepEqual(bucket.position(), ['0px', '66px']);
  assert.equal(vehicle.assisted(), false);
  assert.equal(bucket.assisted(), true);

  vehicle.pointer('pointerdown', 0, 100);
  vehicle.show([3]);
  assert.deepEqual(vehicle.position(), ['-66px', '0px']);
  vehicle.pointer('pointerup', 0, 100);
  assert.deepEqual(vehicle.position(), ['0px', '66px']);

  for (const stick of [vehicle, bucket]) {
    stick.show([]);
    assert.deepEqual(stick.position(), ['0px', '0px']);
    assert.equal(stick.assisted(), false);
  }
});

test('la palanca cambia de dirección durante una respuesta pendiente sin detener el gemelo', async () => {
  const motion = new TwinMotion();
  const sent = [];
  let finishFirstCommand;
  const firstCommand = new Promise(resolve => { finishFirstCommand = resolve; });
  const controller = drive.createController({
    send: async code => {
      sent.push(code);
      if (code === 2) await firstCommand;
      return { recibida: true };
    },
    changed: ({ heldCode }) => {
      if (heldCode) motion.hold(heldCode);
      else motion.stop();
    },
  });
  controller.arm({ commands: new Map([[0, 0], [2, 2], [13, 13]]), transport: 'wifi' });
  const element = Object.assign(new EventTarget(), {
    id: 'vehicle-stick',
    querySelector: () => ({ style: { setProperty() {} } }),
    getBoundingClientRect: () => ({ width: 200, left: 0, top: 0 }),
    setPointerCapture() {},
  });
  new Joystick(element, vehicleDirections, {
    enabled: () => true,
    press: controller.press,
    replace: (code, source) => controller.press(code, source, { replace: true }),
    release: controller.release,
  });
  const pointer = (type, clientX, clientY) => element.dispatchEvent(Object.assign(new Event(type), {
    pointerId: 1, button: 0, clientX, clientY,
  }));

  pointer('pointerdown', 100, 0);
  await Promise.resolve();
  assert.deepEqual(sent, [2]);
  for (let i = 0; i < 50; i++) motion.step(.02);
  assert.ok(motion.pose.x > .04, 'Avanza aunque la API siga pendiente después de un segundo');
  const x = motion.pose.x;

  pointer('pointermove', 200, 100);
  assert.equal(motion.code, 13);
  motion.step(.02);
  assert.equal(motion.pose.x, x, 'Conserva la posición acumulada al girar');
  assert.ok(motion.pose.heading < 0);
  finishFirstCommand();
  await controller.idle();
  assert.deepEqual(sent, [2, 13], 'El cambio de dirección no envía una orden de parada');

  pointer('pointerup', 200, 100);
  assert.equal(motion.code, 0);
  const heading = motion.pose.heading;
  motion.step(.05);
  assert.equal(motion.pose.heading, heading, 'Detiene la vista al soltar el mando');
  await controller.idle();
  assert.deepEqual(sent, [2, 13, 0]);
});
