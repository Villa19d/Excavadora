import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createExcavator } from './twin-model.js';
import { createLandscape, skyColor } from './twin-landscape.js';

const rearOffset = new THREE.Vector3(-.32, .105, 0);

export class TwinViewer {
  constructor(container, motion, stats = () => {}, { followVehicle = false } = {}) {
    this.container = container; this.motion = motion;
    this.followVehicle = followVehicle;
    const scene = this.scene = new THREE.Scene(); scene.background = new THREE.Color(skyColor);
    scene.fog = new THREE.Fog(skyColor, .42, 1.4);
    const renderer = this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
    renderer.domElement.setAttribute('aria-label', 'Modelo 3D de la excavadora naranja 970, adaptado a fotografías, de aproximadamente 20 centímetros');
    renderer.domElement.setAttribute('role', 'img'); renderer.domElement.tabIndex = 0;
    container.prepend(renderer.domElement);
    this.camera = new THREE.PerspectiveCamera(36, 1, .001, 10);
    const controls = this.controls = new OrbitControls(this.camera, renderer.domElement);
    controls.enableDamping = true; controls.minDistance = .14; controls.maxDistance = .9;
    controls.maxPolarAngle = Math.PI * .94; controls.target.set(.025, .055, 0);
    scene.add(new THREE.HemisphereLight(0xf6f5e9, 0x344b43, followVehicle ? 2 : 3));
    const sun = new THREE.DirectionalLight(0xffedcb, followVehicle ? 2.8 : 4); sun.position.set(.3, .7, .3); sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -.4, right: .4, top: .4, bottom: -.4, near: .01, far: 2 });
    sun.shadow.bias = -.0003; scene.add(sun);
    const rim = new THREE.DirectionalLight(0xb2dcd3, followVehicle ? .65 : 2); rim.position.set(-.4, .3, -.4); scene.add(rim);
    const terrain = this.terrain = new THREE.Group();
    scene.add(terrain, sun.target);
    const landscape = createLandscape(terrain);
    if (followVehicle) {
      controls.enableRotate = controls.enablePan = false;
    } else {
      this.studio = new THREE.Group();
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshStandardMaterial({ color: 0x273e36, roughness: 1 }));
      floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.position.y = -.001;
      this.studio.add(floor, new THREE.GridHelper(1, 50, 0x527066, 0x334e43));
      scene.add(this.studio);
    }
    this.model = createExcavator(); scene.add(this.model.root);
    this.view('perspective');
    this.resize = new ResizeObserver(() => {
      const { width, height } = container.getBoundingClientRect();
      this.visible = width > 0 && height > 0;
      if (!this.visible) return;
      renderer.setSize(width, height);
      this.camera.aspect = width / height;
      // Conserva el encuadre horizontal en un panel estrecho.
      this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(18)) / Math.min(1, this.camera.aspect)));
      this.camera.updateProjectionMatrix();
    });
    this.resize.observe(container);
    let last, count = 0, elapsed = 0;
    const loop = now => {
      this.frame = requestAnimationFrame(loop);
      const delta = last == null ? 0 : (now - last) / 1000; last = now;
      if (document.hidden || this.lost || !this.visible) return;
      motion.step(delta); this.model.update(motion.pose);
      if (terrain.visible) {
        const { x, z } = motion.pose;
        landscape.update(motion.pose);
        sun.target.position.set(x, 0, z);
        sun.position.set(x + .3, .7, z + .3);
      }
      if (followVehicle) this.updateRearCamera(Math.min(delta, .05));
      controls.update(); renderer.render(scene, this.camera);
      if (++count && (elapsed += delta) >= 1) {
        stats({ fps: Math.round(count / elapsed), triangles: renderer.info.render.triangles,
          renderAt: now, pose: motion.pose }); count = elapsed = 0;
      }
      this.onRendered?.(now);
    };
    this.frame = requestAnimationFrame(loop);
    renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; motion.stop(); this.onContextLost?.(); });
    renderer.domElement.addEventListener('webglcontextrestored', () => { this.lost = false; });
  }
  updateRearCamera(delta, reset = false) {
    const { x, z, heading } = this.motion.pose;
    const target = this.controls.target;
    const zoom = reset ? 1 : this.camera.position.distanceTo(target) / rearOffset.length();
    this.followHeading = reset ? heading : THREE.MathUtils.damp(this.followHeading, heading, 12, delta);
    const cos = Math.cos(this.followHeading), sin = Math.sin(this.followHeading);
    target.set(x + .025 * cos, .052, z - .025 * sin);
    this.camera.position.set(rearOffset.x * cos, rearOffset.y, -rearOffset.x * sin)
      .multiplyScalar(zoom).add(target);
  }
  view(name) {
    if (this.followVehicle) {
      this.updateRearCamera(0, true);
      this.controls.update();
      return;
    }
    this.terrain.visible = name !== 'bottom' && name !== 'studio';
    this.studio.visible = name === 'studio';
    const background = this.terrain.visible ? skyColor : '#182c29';
    this.scene.background.set(background);
    this.scene.fog.color.set(background);
    const wide = name === 'landscape';
    this.scene.fog.near = this.terrain.visible ? (wide ? .8 : .42) : 1;
    this.scene.fog.far = this.terrain.visible ? (wide ? 2 : 1.4) : 3;
    const views = { perspective: [.30, .22, .30], landscape: [-.66, .32, .18], front: [.4, .09, 0], rear: [-.4, .09, 0],
      left: [0, .09, .4], right: [0, .09, -.4], top: [0, .46, .0001], bottom: [0, -.40, .0001] };
    const { x, z } = this.motion.pose;
    this.controls.target.set(x + .025, .055, z);
    this.camera.position.fromArray(views[name] || views.perspective);
    this.camera.position.x += x;
    this.camera.position.z += z;
    this.controls.update();
  }
  dispose() {
    cancelAnimationFrame(this.frame); this.resize.disconnect(); this.controls.dispose();
    const geometries = new Set(), materials = new Set();
    this.scene.traverse(o => { if (o.geometry) geometries.add(o.geometry); if (o.material) for (const m of [].concat(o.material)) materials.add(m); });
    for (const g of geometries) g.dispose();
    const maps = new Set(Array.from(materials, material => material.map).filter(Boolean));
    for (const map of maps) map.dispose();
    for (const material of materials) material.dispose();
    this.renderer.dispose();
  }
}
