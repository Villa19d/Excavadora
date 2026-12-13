import * as THREE from 'three';

const tileSize = .8;
const radius = 2;
const tiles = (2 * radius + 1) ** 2;
const grassTufts = 84;
const shrubGroups = 5;
const treeRows = [.06, .94];
const tau = 2 * Math.PI;
const tileOffsets = [];
for (let dx = -radius; dx <= radius; dx++) {
  for (let dz = -radius; dz <= radius; dz++) tileOffsets.push([dx, dz]);
}
tileOffsets.sort(([ax, az], [bx, bz]) => Math.max(Math.abs(ax), Math.abs(az)) - Math.max(Math.abs(bx), Math.abs(bz)));
export const skyColor = '#cbdac1';

function pathCenter(x) {
  return .5 + .045 * Math.sin(tau * x) + .025 * Math.sin(2 * tau * x + .8);
}

function randomForTile(x, z) {
  let seed = (Math.imul(x, 73856093) ^ Math.imul(z, 19349663) ^ 0x54ac3b) >>> 0;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function groundTexture() {
  const size = 192;
  const data = new Uint8Array(size * size * 4);
  const random = randomForTile(0, 0);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const edge = Math.abs(v - pathCenter(u));
      const grain = (random() - .5) * 22;
      const shade = grain + 8 * Math.sin(tau * (4 * u + 3 * v)) + 6 * Math.cos(tau * (7 * u - 9 * v));
      const grassMix = THREE.MathUtils.smoothstep(edge + grain * .001, .115, .155);
      const i = 4 * (y * size + x);
      data[i] = 129 - 53 * grassMix + shade;
      data[i + 1] = 101 + 12 * grassMix + shade;
      data[i + 2] = 71 - 17 * grassMix + shade * .65;
      data[i + 3] = 255;
    }
  }
  const map = new THREE.DataTexture(data, size, size);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2 * radius + 1, 2 * radius + 1);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

function grassGeometry() {
  const grass = new THREE.BufferGeometry();
  grass.setAttribute('position', new THREE.Float32BufferAttribute([
    -.23, 0, 0, .14, 0, 0, -.15, 1, .10,
    -.06, 0, .06, .23, 0, .06, .4, .72, -.09,
    .02, 0, -.16, .02, 0, .19, .06, .86, .27,
  ], 3));
  grass.computeVertexNormals();
  return grass;
}

export function createLandscape(scene) {
  const span = tileSize * (2 * radius + 1);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(span, span),
    new THREE.MeshStandardMaterial({ map: groundTexture(), roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const plant = (geometry, perTile, options = {}) => {
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ roughness: 1, ...options }), perTile * tiles);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };
  const grass = plant(grassGeometry(), grassTufts, { side: THREE.DoubleSide });
  const shrubs = plant(new THREE.IcosahedronGeometry(1, 0), 3 * shrubGroups, { flatShading: true });
  const trunks = plant(new THREE.CylinderGeometry(.65, 1, 1, 5), treeRows.length, { color: '#624d36' });
  const leaves = plant(new THREE.IcosahedronGeometry(1, 1), 3 * treeRows.length, { flatShading: true });
  const green = ['#426033', '#557a35', '#6f8944', '#758e50', '#3e653a'].map(value => new THREE.Color(value));
  const transform = new THREE.Object3D();
  const place = (mesh, index, x, y, z, width, height, depth, turn, color) => {
    transform.position.set(x, y, z);
    transform.rotation.y = turn;
    transform.scale.set(width, height, depth);
    transform.updateMatrix();
    mesh.setMatrixAt(index, transform.matrix);
    if (color) mesh.setColorAt(index, color);
  };

  let lastX, lastZ, nearGrass = 0, nearShrubs = 0, lowDetail = false;
  function update({ x, z }) {
    const tileX = Math.round(x / tileSize), tileZ = Math.round(z / tileSize);
    if (lastX === tileX && lastZ === tileZ) return;
    lastX = tileX;
    lastZ = tileZ;
    ground.position.set(tileX * tileSize, -.001, tileZ * tileSize);
    let blade = 0, shrub = 0, trunk = 0, crown = 0;
    // Las plantas se mantienen en sus coordenadas al desplazarse el terreno visible.
    for (const [dx, dz] of tileOffsets) {
      const i = tileX + dx, j = tileZ + dz;
      const random = randomForTile(i, j);
      const color = () => green[Math.floor(random() * green.length)];
      for (let k = 0; k < grassTufts; k++) {
        const u = random(), v = random();
        const edge = Math.abs(v - pathCenter(u));
        if (edge < .13 || (edge < .16 && random() < .7)) continue;
        const height = .004 + random() * .014;
        place(grass, blade++, (i + u - .5) * tileSize, 0, (j + .5 - v) * tileSize,
          height, height, height, tau * random(), color());
      }
      for (let k = 0; k < shrubGroups; k++) {
        const u = random(), v = random() < .5 ? .12 + .14 * random() : .75 + .15 * random();
        const width = .02 + .02 * random();
        for (let l = -1; l <= 1; l++) {
          place(shrubs, shrub++, (i + u - .5) * tileSize + l * width * .74, width * .32,
            (j + .5 - v) * tileSize, width, width * (.45 + random() * .3), width * .78, random() * tau, color());
        }
      }
      if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1) {
        nearGrass = blade;
        nearShrubs = shrub;
      }
      for (const v of treeRows) {
        const px = (i + random() - .5) * tileSize, pz = (j + .5 - v) * tileSize;
        const height = .18 + random() * .16;
        place(trunks, trunk++, px, height * .32, pz, .009, height * .64, .009, random() * tau);
        const width = height * .31;
        for (let l = -1; l <= 1; l++) {
          place(leaves, crown++, px + l * width * .64, height * (.83 - .09 * Math.abs(l)), pz,
            width, height * (.35 - .08 * Math.abs(l)), width * .85, random() * tau, color());
        }
      }
    }
    for (const [mesh, count] of [[grass, lowDetail ? nearGrass : blade],
      [shrubs, lowDetail ? nearShrubs : shrub], [trunks, trunk], [leaves, crown]]) {
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
  function useLowDetail() {
    if (lowDetail) return;
    lowDetail = true;
    grass.count = nearGrass;
    shrubs.count = nearShrubs;
    leaves.geometry.dispose();
    leaves.geometry = new THREE.IcosahedronGeometry(1, 0);
  }
  return { update, useLowDetail };
}
