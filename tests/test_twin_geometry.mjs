import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register('./three-loader.mjs', import.meta.url);
const { createExcavator } = await import('../control-iot/js/twin-model.js');
const { TwinViewer } = await import('../control-iot/js/twin-viewer.js');
const { Box3, Vector3 } = await import('../control-iot/vendor/three/three.module.min.js');
const { TwinMotion } = await import('../control-iot/js/twin-motion.js');

test('la cámara se mantiene detrás del chasis y conserva el zoom al seguir un giro', () => {
  const viewer = Object.create(TwinViewer.prototype);
  viewer.motion = new TwinMotion();
  viewer.camera = { position: new Vector3() };
  viewer.controls = { target: new Vector3() };
  viewer.updateRearCamera(0, true);
  const { position } = viewer.camera;
  const { target } = viewer.controls;
  assert.ok(position.x < target.x);
  const distance = position.distanceTo(target);
  position.sub(target).multiplyScalar(1.3).add(target);

  Object.assign(viewer.motion.pose, { x: .7, z: -.4, heading: Math.PI / 2, turret: -1 });
  viewer.updateRearCamera(.016);
  assert.ok(viewer.followHeading > 0 && viewer.followHeading < Math.PI / 2);
  for (let frame = 0; frame < 120; frame++) viewer.updateRearCamera(1 / 60);
  assert.ok(Math.abs(position.x - .7) < 1e-6);
  assert.ok(position.z > viewer.motion.pose.z);
  assert.ok(Math.abs(position.distanceTo(target) - distance * 1.3) < 1e-6);

  viewer.updateRearCamera(0, true);
  assert.ok(Math.abs(position.distanceTo(target) - distance) < 1e-6);
});

test('el largo neutro mide 0.20 m y la jerarquía conserva sus pivotes', () => {
  const { root, nodes } = createExcavator();
  const dimensions = new Box3().setFromObject(root).getSize(new Vector3());
  assert.ok(Math.abs(dimensions.x - .2) < 1e-7);
  assert.ok(new Box3().setFromObject(root).min.y >= 0, 'La pose inicial debe quedar sobre el suelo');
  for (const name of ['chassis','track_left','track_right','turret_pivot','boom_pivot','stick_pivot','bucket_pivot']) assert.equal(nodes[name].name, name);
  assert.equal(nodes.boom_pivot.parent, nodes.turret_pivot);
  assert.equal(nodes.stick_pivot.parent, nodes.boom_pivot);
  assert.equal(nodes.bucket_pivot.parent, nodes.stick_pivot);
});

test('la adaptación conserva cabina protegida, seis dientes y marcas de la unidad 970', () => {
  const { root, nodes } = createExcavator();
  assert.equal(root.userData.reference, 'owner-970-six-photos');
  assert.equal(nodes.bucket_teeth.children.length, 6);
  assert.equal(nodes.cabin_cage.parent, nodes.cabin);
  for (const name of ['orange_housing','white_cabin','bucket_shell','rear_970','rear_excavator','roof_beacon']) {
    assert.ok(root.getObjectByName(name), name);
  }
});

test('el modelo que dibuja el visor conserva sus límites al agrupar piezas', () => {
  const original = createExcavator();
  const grouped = createExcavator({ batchStatic: true });
  const stats = model => {
    let draws = 0, triangles = 0;
    model.root.traverseVisible(mesh => {
      if (!mesh.isMesh) return;
      draws++;
      const vertices = mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count;
      triangles += vertices / 3 * (mesh.isInstancedMesh ? mesh.count : 1);
    });
    return { draws, triangles };
  };
  const motion = new TwinMotion();
  motion.setJoint('boom', 1.1);
  motion.setJoint('bucket', .7);
  for (const model of [original, grouped]) model.update(motion.pose);
  const before = stats(original), after = stats(grouped);
  assert.ok(after.draws < before.draws);
  assert.equal(after.triangles, before.triangles);
  const a = new Box3().setFromObject(original.root, true);
  const b = new Box3().setFromObject(grouped.root, true);
  assert.ok(a.min.distanceTo(b.min) < 1e-7 && a.max.distanceTo(b.max) < 1e-7);
});

test('las dos bielas conservan longitud y unión al cucharón en todo su recorrido visual', () => {
  const model=createExcavator(),motion=new TwinMotion();
  const {rockerLength,linkLength}=model.root.userData.linkage;
  for (const angle of [-.55,-.3,0,.25,.5,.75,1]) {
    motion.setJoint('bucket',angle);model.update(motion.pose);model.root.updateMatrixWorld(true);
    const rockerEnd=model.nodes.bucket_bellcrank.localToWorld(new Vector3(rockerLength,0,0));
    const linkStart=model.nodes.bucket_link.getWorldPosition(new Vector3());
    const linkEnd=model.nodes.bucket_link.localToWorld(new Vector3(linkLength,0,0));
    const eye=model.nodes.bucket_link_eye.getWorldPosition(new Vector3());
    assert.ok(rockerEnd.distanceTo(linkStart)<1e-8,'El pasador entre bielas no debe separarse');
    assert.ok(linkEnd.distanceTo(eye)<1e-8,'La biela debe terminar en el ojo del cucharón');
    assert.ok(Math.abs(linkEnd.distanceTo(linkStart)-linkLength*model.scale)<1e-8);
  }
});
test('girar un padre no cambia las posiciones locales ni separa los hijos', () => {
  const model = createExcavator(), motion = new TwinMotion();
  const stick = model.nodes.stick_pivot.position.clone(), bucket = model.nodes.bucket_pivot.position.clone();
  const before = model.nodes.bucket_pivot.getWorldPosition(new Vector3());
  motion.setJoint('boom', 1.2); motion.setJoint('stick', -.5); motion.setJoint('turret', .8); model.update(motion.pose);
  assert.ok(model.nodes.stick_pivot.position.equals(stick)); assert.ok(model.nodes.bucket_pivot.position.equals(bucket));
  assert.ok(model.nodes.bucket_pivot.getWorldPosition(new Vector3()).distanceTo(before) > .01);
  const bounds = new Box3().setFromObject(model.root);
  assert.ok([bounds.min.x,bounds.max.x,bounds.min.y,bounds.max.y].every(Number.isFinite));
  model.root.traverse(node => { if (node.name.startsWith('piston_')) assert.ok(node.scale.y > 0 && Number.isFinite(node.scale.y)); });
});
test('los bucles de agarrar y soltar desplazan el conjunto sin hundirlo ni separar los pasadores', () => {
  const model = createExcavator(), motion = new TwinMotion();
  const { rockerLength, linkLength } = model.root.userData.linkage;
  const initialHeight = model.nodes.bucket_pivot.getWorldPosition(new Vector3()).y;
  for (const code of [11, 12]) {
    motion.hold(code);
    let highest = initialHeight;
    for (let i = 0; i < 200; i++) {
      motion.step(.05); model.update(motion.pose);
      highest = Math.max(highest, model.nodes.bucket_pivot.getWorldPosition(new Vector3()).y);
      assert.ok(new Box3().setFromObject(model.root).min.y >= -1e-8, 'El conjunto debe quedar sobre el suelo');
      const rockerEnd = model.nodes.bucket_bellcrank.localToWorld(new Vector3(rockerLength, 0, 0));
      const linkStart = model.nodes.bucket_link.getWorldPosition(new Vector3());
      const linkEnd = model.nodes.bucket_link.localToWorld(new Vector3(linkLength, 0, 0));
      assert.ok(rockerEnd.distanceTo(linkStart) < 1e-8);
      assert.ok(linkEnd.distanceTo(model.nodes.bucket_link_eye.getWorldPosition(new Vector3())) < 1e-8);
    }
    assert.ok(highest > initialHeight + .02, 'El bucle debe levantar el extremo del brazo');
  }
});
