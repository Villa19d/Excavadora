import { armPoses, joints, modelSpec, motionCodes } from './twin-config.js';

const baseTravelSpeed = .0675; // Metros por segundo.
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/** Estado cinemático estimado. Sin transporte, DOM ni dependencia de Three.js. */
export class TwinMotion {
  constructor() { this.reset(); }
  reset() {
    this.pose = { x: 0, z: 0, heading: 0, left: 0, right: 0,
      ...Object.fromEntries(Object.entries(joints).map(([k, j]) => [k, j.initial])) };
    this.stop();
    this.travelMultiplier = 1;
    this.known = false;
  }
  toggleTravelSpeed() {
    this.travelMultiplier = this.travelMultiplier === 1 ? 1.5 : 1;
  }
  stop() { this.code = 0; this.remaining = 0; this.armTarget = 0; }
  hold(code) {
    if (!motionCodes.includes(code)) return false;
    if (code !== this.code) this.armTarget = code;
    this.code = code;
    this.remaining = Infinity;
    return true;
  }
  command(code, milliseconds = 500) {
    if (code === 0) { this.stop(); return true; }
    if (!motionCodes.includes(code) || !Number.isFinite(milliseconds) || milliseconds <= 0) return false;
    if (code !== this.code) this.armTarget = code;
    this.code = code;
    // Plazo local incluso cuando el servidor describe una orden mantenida.
    this.remaining = clamp(milliseconds / 1000, .01, 1);
    return true;
  }
  setJoint(name, angle) {
    const j = joints[name];
    if (!j || !Number.isFinite(angle)) return false;
    this.pose[name] = clamp(angle, j.min, j.max);
    return true;
  }
  stepArm(delta) {
    while (delta > 0) {
      const target = armPoses[this.armTarget];
      const entries = Object.entries(target);
      const duration = Math.max(...entries.map(([name, angle]) => Math.abs(angle - this.pose[name]) / joints[name].speed));
      const dt = Math.min(delta, duration);
      for (const [name, angle] of entries) {
        const travel = joints[name].speed * dt;
        this.setJoint(name, duration <= delta ? angle : this.pose[name] + clamp(angle - this.pose[name], -travel, travel));
      }
      if (duration > delta) return;
      // Conserva la orden recibida; solo invierte el recorrido de la animación.
      this.armTarget = this.armTarget === 11 ? 12 : 11;
      delta -= dt;
    }
  }
  step(delta) {
    if (!Number.isFinite(delta) || delta <= 0) return;
    // Un regreso a la pestaña nunca recupera el tiempo perdido.
    const dt = Math.min(delta, .05, this.remaining);
    this.remaining = Math.max(0, this.remaining - Math.min(delta, this.remaining));
    if (!dt || !this.code) { this.stop(); return; }
    const p = this.pose, v = baseTravelSpeed * this.travelMultiplier;
    let vl = 0, vr = 0;
    if (this.code === 2) vl = vr = v;
    if (this.code === 3) vl = vr = -v;
    if (this.code === 10) { vl = -v * .55; vr = v * .55; }
    if (this.code === 13) { vl = v * .55; vr = -v * .55; }
    const speed = (vr + vl) / 2;
    const turn = (vr - vl) / modelSpec.trackSeparation;
    p.heading += turn * dt;
    p.x += Math.cos(p.heading) * speed * dt;
    p.z -= Math.sin(p.heading) * speed * dt;
    p.left += vl * dt;
    p.right += vr * dt;
    if (this.code === 1 || this.code === 4) this.setJoint('turret', p.turret + joints.turret.speed * (this.code === 1 ? 1 : -1) * dt);
    if (armPoses[this.code]) this.stepArm(dt);
    if (!this.remaining) this.stop();
  }
}
