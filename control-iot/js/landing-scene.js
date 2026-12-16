import * as THREE from 'three';
import { createExcavator } from './twin-model.js';

function createFloor(reflection) {
  return new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.ShaderMaterial({
    uniforms: {
      reflection: { value: reflection.texture },
      screenSize: { value: new THREE.Vector2() },
      texel: { value: new THREE.Vector2() },
    },
    vertexShader: `
      varying vec2 ground;
      void main() {
        ground = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D reflection;
      uniform vec2 screenSize;
      uniform vec2 texel;
      varying vec2 ground;

      void main() {
        vec2 screen = gl_FragCoord.xy / screenSize;
        vec2 uv = screen;
        float grain = fract(sin(dot(floor(ground * 4700.0), vec2(12.9898, 78.233))) * 43758.5453);
        uv.x += (grain - 0.5) * texel.x * 1.6;
        vec2 dx = vec2(texel.x * 2.2, 0.0);
        vec2 dy = vec2(0.0, texel.y * 1.7);
        vec4 reflected = texture2D(reflection, uv) * 0.36
          + (texture2D(reflection, uv + dx) + texture2D(reflection, uv - dx)
          + texture2D(reflection, uv + dy) + texture2D(reflection, uv - dy)) * 0.16;
        float edge = 1.0 - smoothstep(0.08, 0.34, length(ground * vec2(1.0, 1.9)));
        vec2 tracks = ground * vec2(6.0, 8.0);
        float contact = exp(-6.0 * dot(tracks, tracks));
        vec3 charcoal = mix(vec3(0.012, 0.011, 0.010), vec3(0.039, 0.031, 0.025), grain * 0.3);
        vec3 base = charcoal * (1.0 - 0.93 * contact) + reflected.rgb * (0.19 - 0.15 * contact);
        // El suelo se desvanece antes del recorte del canvas en cualquier relación de aspecto.
        vec2 margin = min(screen, 1.0 - screen);
        float feather = smoothstep(0.055, 0.23, margin.x) * smoothstep(0.065, 0.23, margin.y);
        gl_FragColor = vec4(base, edge * feather * (0.44 + contact * 0.5 + reflected.a * 0.10));
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
  }));
}

export function mountLandingScene(viewport, reducedMotion, introTime) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setClearColor(0, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  const canvas = renderer.domElement;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, .025, 3);
  const model = createExcavator({ batchStatic: true });
  const rig = new THREE.Group();
  rig.add(model.root);
  scene.add(rig);
  scene.add(new THREE.HemisphereLight(0xffedda, 0x4b4b5f, 1.1));
  function light(color, intensity, x, y, z) {
    const source = new THREE.DirectionalLight(color, intensity);
    source.position.set(x, y, z);
    scene.add(source);
  }
  light(0xffdcab, 2.25, -.23, .30, .28);
  light(0xffa62c, 3.2, .13, .26, -.23);
  light(0xf1f5ff, .55, .20, .08, .26);

  const reflection = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: true });
  const floor = createFloor(reflection);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -.0005;
  floor.renderOrder = -1;
  scene.add(floor);

  const pointer = new THREE.Vector2();
  const parallax = new THREE.Vector2();
  const dimensions = new THREE.Vector2();
  const pose = { x: 0, z: 0, heading: 0, turret: -.06, boom: 0, stick: 0, bucket: 0, left: 0, right: 0 };
  let frame = 0;
  let lastPaint = -Infinity;
  let visible = true;
  let lost = false;
  let sizeChanged = true;
  let distance;

  function paint(now) {
    if (sizeChanged) {
      const width = viewport.clientWidth;
      const height = viewport.clientHeight;
      if (!width || !height) return;
      renderer.setPixelRatio(Math.min(devicePixelRatio, width < 480 ? 1.35 : 1.6));
      renderer.setSize(width, height, false);
      renderer.getDrawingBufferSize(dimensions);
      reflection.setSize(Math.ceil(width * .38), Math.ceil(height * .38));
      floor.material.uniforms.screenSize.value.copy(dimensions);
      floor.material.uniforms.texel.value.set(1 / reflection.width, 1 / reflection.height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      distance = Math.max(.38, .55 / camera.aspect);
      sizeChanged = false;
    }

    const still = reducedMotion.matches;
    const progress = still ? 1 : THREE.MathUtils.smoothstep(introTime(now), 250, 1400);
    if (still) parallax.set(0, 0);
    else parallax.lerp(pointer, .08);
    const breath = !still && progress === 1 ? Math.sin(now / 1750) * .005 : 0;
    pose.boom = THREE.MathUtils.lerp(.44, .92, progress) + breath;
    pose.stick = THREE.MathUtils.lerp(-1.23, -2.08, progress) - breath;
    pose.bucket = THREE.MathUtils.lerp(.22, .63, progress);
    model.update(pose);
    camera.position.set(.117 + parallax.x * .013, .098 + parallax.y * .01, distance + .11 * (1 - progress));
    camera.lookAt(.004, .071, 0);

    // Reflejo a resolución reducida. La misma geometría se dibuja bajo el plano del suelo.
    floor.visible = false;
    rig.scale.y = -1;
    renderer.setRenderTarget(reflection);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    rig.scale.y = 1;
    floor.visible = true;
    renderer.render(scene, camera);
    viewport.dataset.rendered = '';
    delete viewport.dataset.fallback;
  }

  function tick(now) {
    frame = 0;
    if (lost || !visible || document.hidden) return;
    const entering = introTime(now) < 1400;
    if (sizeChanged || now - lastPaint >= (entering ? 16 : 1000 / 30)) {
      paint(now);
      lastPaint = now;
    }
    if (!reducedMotion.matches) frame = requestAnimationFrame(tick);
  }

  function refresh() {
    cancelAnimationFrame(frame);
    frame = 0;
    lastPaint = -Infinity;
    if (visible && !document.hidden && !lost) frame = requestAnimationFrame(tick);
  }

  const resize = new ResizeObserver(() => {
    sizeChanged = true;
    refresh();
  });
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  });
  const events = new AbortController();
  const options = { signal: events.signal, passive: true };
  const stage = viewport.closest('.landing-stage');
  stage.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || reducedMotion.matches) return;
    const bounds = stage.getBoundingClientRect();
    pointer.set(2 * (event.clientX - bounds.left) / bounds.width - 1, 1 - 2 * (event.clientY - bounds.top) / bounds.height);
  }, options);
  stage.addEventListener('pointerleave', () => pointer.set(0, 0), options);
  document.addEventListener('visibilitychange', refresh, options);
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    lost = true;
    delete viewport.dataset.rendered;
    viewport.dataset.fallback = '';
    canvas.hidden = true;
    refresh();
  }, { signal: events.signal });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    canvas.hidden = false;
    sizeChanged = true;
    refresh();
  }, options);
  viewport.append(canvas);
  resize.observe(viewport);
  intersection.observe(viewport);
  refresh();

  return {
    refresh,
    dispose() {
      events.abort();
      resize.disconnect();
      intersection.disconnect();
      cancelAnimationFrame(frame);
      const geometries = new Set();
      const materials = new Set();
      scene.traverse(object => {
        if (!object.isMesh) return;
        geometries.add(object.geometry);
        materials.add(object.material);
        if (object.isInstancedMesh) object.dispose();
      });
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) {
        material.map?.dispose();
        material.dispose();
      }
      reflection.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      delete viewport.dataset.rendered;
    },
  };
}
