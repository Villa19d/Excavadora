import * as THREE from 'three';
import { joints, modelSpec } from './twin-config.js';

function batchStaticMeshes(root, movingMeshes) {
  const byParent = new Map();
  root.traverse(mesh => {
    if (!mesh.isMesh || mesh.isInstancedMesh || movingMeshes.has(mesh) || mesh.children.length) return;
    if (!byParent.has(mesh.parent)) byParent.set(mesh.parent, new Map());
    const byMaterial = byParent.get(mesh.parent);
    if (!byMaterial.has(mesh.material)) byMaterial.set(mesh.material, []);
    byMaterial.get(mesh.material).push(mesh);
  });
  // Cada lote sigue el pivote de su padre. Los pistones, ruedas y orugas conservan su animación individual.
  for (const [parent, byMaterial] of byParent) {
    for (const [material, pieces] of byMaterial) {
      if (pieces.length < 2) continue;
      const geometries = pieces.map(piece => {
        piece.updateMatrix();
        const geometry = piece.geometry.index ? piece.geometry.toNonIndexed() : piece.geometry.clone();
        return geometry.applyMatrix4(piece.matrix);
      });
      const length = geometries.reduce((size, geometry) => size + geometry.attributes.position.array.length, 0);
      const positions = new Float32Array(length), normals = new Float32Array(length);
      let offset = 0;
      for (const geometry of geometries) {
        positions.set(geometry.attributes.position.array, offset);
        normals.set(geometry.attributes.normal.array, offset);
        offset += geometry.attributes.position.array.length;
        geometry.dispose();
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      const batch = new THREE.Mesh(geometry, material);
      batch.castShadow = batch.receiveShadow = true;
      parent.add(batch);
      for (const piece of pieces) piece.visible = false;
    }
  }
}

/** Modelo procedural de la unidad 970, adaptado a seis fotos del propietario.
 * Las proporciones se estiman a partir de las vistas; no son mediciones físicas. */
export function createExcavator({ batchStatic = false } = {}) {
  const root = new THREE.Group(); root.name = 'excavator';
  root.userData = { lengthMeters: modelSpec.length, fidelity: modelSpec.fidelity, units: 'meters', reference: 'owner-970-six-photos',
    observedFeatures: ['orange_body', 'white_cabin', 'gray_cabin_cage', 'silver_bucket', 'six_teeth', '970_markings', 'gray_track_guards',
      'side_gray_stripes', 'molded_track_panels', 'bucket_ribs', 'bucket_four_bar_linkage', 'side_grille', 'door_hinges'] };
  const nodes = {}, rollers = [], treads = [], pistons = [];
  const material = (color, roughness = .55, metalness = .15) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const paint = material(0xed961c, .42, .16), white = material(0xe8e7de, .50, .12);
  const dark = material(0x252d2d, .72, .18), steel = material(0xaab0ad, .30, .82);
  const trackMetal = material(0x929b96, .40, .65), ribMetal = material(0x929a96, .50, .68);
  const guard = material(0x747d79, .48, .48), rubber = material(0x353b39, .90, .03);
  const glass = material(0x172225, .22, .28), red = material(0xa92724, .35, .12);
  const ink = material(0x302a22, .8, 0);
  const light = new THREE.MeshStandardMaterial({ color: 0xc5ce23, emissive: 0xc8d72b, emissiveIntensity: .3, roughness: .3 });
  function group(name, parent, x = 0, y = 0, z = 0) {
    const g = nodes[name] = new THREE.Group(); g.name = name; g.position.set(x, y, z); parent.add(g); return g;
  }
  function mesh(parent, geometry, mat, x = 0, y = 0, z = 0, name = '') {
    const m = new THREE.Mesh(geometry, mat); m.position.set(x, y, z); m.name = name;
    m.castShadow = m.receiveShadow = true; parent.add(m); return m;
  }
  function box(parent, w, h, d, mat, x = 0, y = 0, z = 0, name) {
    return mesh(parent, new THREE.BoxGeometry(w, h, d), mat, x, y, z, name);
  }
  function detailBoxes(parent, parts, mat, name) {
    const positions = [], normals = [];
    for (const [w,h,d,x,y,z,angle=0] of parts) {
      const g = new THREE.BoxGeometry(w,h,d).toNonIndexed();
      g.rotateZ(angle); g.translate(x,y,z);
      positions.push(...g.attributes.position.array); normals.push(...g.attributes.normal.array); g.dispose();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
    return mesh(parent,g,mat,0,0,0,name);
  }
  function stripe(parent, points, z, name) {
    const parts = points.slice(1).map((p,i)=>{
      const a=points[i],dx=p[0]-a[0],dy=p[1]-a[1];
      return [Math.hypot(dx,dy),.0013,.0004,(p[0]+a[0])/2,(p[1]+a[1])/2,z,Math.atan2(dy,dx)];
    });
    return detailBoxes(parent,parts,guard,name);
  }
  function rod(parent, a, b, radius = .001, mat = guard) {
    const v = new THREE.Vector3(...a), end = new THREE.Vector3(...b), diff = end.sub(v);
    const m = mesh(parent, new THREE.CylinderGeometry(radius, radius, diff.length(), 8), mat);
    m.position.copy(v).addScaledVector(diff, .5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), diff.normalize()); return m;
  }
  function pin(parent, x, y, z, radius = .003, depth = .024, mat = steel) {
    const m = mesh(parent, new THREE.CylinderGeometry(radius, radius, depth, 12), mat, x, y, z);
    m.rotation.x = Math.PI / 2; return m;
  }
  function screw(parent, x, y, depth = .024, radius = .0025) {
    pin(parent, x, y, 0, radius, depth);
    for (const sign of [-1, 1]) {
      box(parent, radius * 1.3, .00045, .0002, dark, x, y, sign * (depth / 2 + .0001));
      box(parent, .00045, radius * 1.3, .0002, dark, x, y, sign * (depth / 2 + .0001));
    }
  }
  function extrude(parent, shape, depth, mat, z = -depth / 2, bevel = false, name) {
    return mesh(parent, new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel, bevelSize: .001, bevelThickness: .0006, bevelSegments: 2, curveSegments: 8, steps: 1 }), mat, 0, 0, z, name);
  }
  // Letras vectoriales, sin texturas externas ni Canvas; una malla por rótulo.
  const font = {
    '9':['111','101','111','001','111'], '7':['111','001','010','010','010'], '0':['111','101','101','101','111'],
    'T':['111','010','010','010','010'], 'O':['111','101','101','101','111'], 'P':['110','101','110','100','100'],
    'E':['111','100','110','100','111'], 'X':['101','101','010','101','101'], 'C':['111','100','100','100','111'],
    'A':['010','101','111','101','101'], 'V':['101','101','101','101','010'], 'R':['110','101','110','101','101'],
    'U':['101','101','101','101','111'], 'K':['101','110','100','110','101'] };
  function label(parent, text, width, height, x, y, z, mat = ink, rotation = 0, name = '') {
    const vertices = [], count = text.length * 4 - 1, px = width / count, py = height / 5;
    for (const [i, ch] of [...text].entries()) for (let row = 0; row < 5; row++) for (let col = 0; col < 3; col++) {
      if (font[ch]?.[row]?.[col] !== '1') continue;
      const a = -width / 2 + (i * 4 + col) * px, b = height / 2 - row * py, w = px * .88, h = py * .88;
      vertices.push(a,b,0, a,b-h,0, a+w,b-h,0, a,b,0, a+w,b-h,0, a+w,b,0);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3)); geo.computeVertexNormals();
    const m = mesh(parent, geo, mat, x, y, z, name); m.rotation.y = rotation; return m;
  }

  const chassis = group('chassis', root);
  box(chassis, .088, .013, .043, guard, -.003, .023, 0);
  // Puentes delantero/trasero con la abertura central visible entre las orugas.
  for (const x of [-.037, .037]) box(chassis, .012, .008, .059, guard, x, .020, 0);
  const a = .040, r = .014, perimeter = 4 * a + 2 * Math.PI * r;
  // Relieve y base de cada eslabón en una sola geometría compartida.
  const treadGeometry = detailBoxes(new THREE.Group(),[
    [.0051,.003,.019,0,0,0], [.0038,.0009,.014,0,.0018,0],
  ],rubber,'tread_template').geometry;
  function trackPoint(t) {
    let s = ((t % 1 + 1) % 1) * perimeter;
    if (s < 2 * a) return { x: -a + s, y: r, angle: 0 };
    s -= 2 * a;
    if (s < Math.PI * r) { const q = Math.PI / 2 - s / r; return { x: a + Math.cos(q) * r, y: Math.sin(q) * r, angle: q - Math.PI / 2 }; }
    s -= Math.PI * r;
    if (s < 2 * a) return { x: a - s, y: -r, angle: Math.PI };
    s -= 2 * a; const q = -Math.PI / 2 - s / r;
    return { x: -a + Math.cos(q) * r, y: Math.sin(q) * r, angle: q - Math.PI / 2 };
  }
  for (const [side, sign] of [['left', 1], ['right', -1]]) {
    const track = group('track_' + side, chassis, 0, .0167, sign * modelSpec.trackSeparation / 2);
    box(track, .082, .021, .015, rubber);
    for (let i = 0; i < 5; i++) {
      const wheel = pin(track, -.038 + i * .019, 0, 0, i === 0 || i === 4 ? .0118 : .009, .016, guard);
      rollers.push({ wheel, side });
    }
    const cover = new THREE.Shape(); cover.moveTo(-a, -.010);
    cover.lineTo(a, -.010); cover.absarc(a, 0, .010, -Math.PI / 2, Math.PI / 2, false);
    cover.lineTo(-a, .010); cover.absarc(-a, 0, .010, Math.PI / 2, Math.PI * 1.5, false); cover.closePath();
    extrude(track, cover, .0012, trackMetal, sign > 0 ? .009 : -.0102, false, 'track_guard_' + side);
    const faceZ = sign * .0103;
    const emboss = [], recess = [];
    for (let i = 0; i < 4; i++) {
      const x=-.024+i*.016;
      recess.push([.009,.006,.0005,x,.001,faceZ+sign*.0004]);
      emboss.push([.0105,.0010,.0010,x,-.003,faceZ+sign*.0008],[.0105,.0010,.0010,x,.005,faceZ+sign*.0008],
        [.0010,.0075,.0010,x-.0047,.001,faceZ+sign*.0008],[.0010,.0075,.0010,x+.0047,.001,faceZ+sign*.0008],
        [.0060,.0035,.0010,x,.001,faceZ+sign*.0008],
        [.0010,.007,.0008,x-.0065,-.0045,faceZ+sign*.0006]);
    }
    detailBoxes(track,recess,guard,'track_panel_recesses_'+side);
    detailBoxes(track,emboss,trackMetal,'track_panel_relief_'+side);
    detailBoxes(track,[[.080,.0009,.0006,0,.009,faceZ+sign*.0007], [.080,.0009,.0006,0,-.009,faceZ+sign*.0007]],steel,'track_rim_'+side);
    for (const x of [-.039,.039]) {
      pin(track,x,0,faceZ+sign*.0007,.0085,.0014,trackMetal);
      const ring=mesh(track,new THREE.TorusGeometry(.0068,.00065,5,20),steel,x,0,faceZ+sign*.0015,'idler_ring');
      pin(track,x,0,faceZ+sign*.002,.0022,.0015,steel);
      box(track,.0023,.0005,.0002,dark,x,0,faceZ+sign*.0029,'idler_screw_slot');
    }
    const blocks = new THREE.InstancedMesh(treadGeometry, rubber, 42);
    blocks.name = 'track_links_' + side;
    blocks.castShadow = blocks.receiveShadow = true;
    blocks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    track.add(blocks);
    treads.push({ side, blocks, previousDistance: undefined });
  }
  const swivel = pin(chassis, -.010, .034, 0, .018, .009, guard); swivel.rotation.x = 0;
  const turret = group('turret_pivot', chassis, -.008, .038, 0);
  const body = new THREE.Shape();
  body.moveTo(-.051,-.034); body.quadraticCurveTo(-.063,-.034,-.063,-.022);
  body.lineTo(-.063,.022); body.quadraticCurveTo(-.063,.034,-.051,.034);
  // El frente izquierdo queda abierto para que la cabina blanca sea visible.
  body.lineTo(-.003,.034); body.lineTo(-.003,.007); body.lineTo(.031,.007); body.lineTo(.031,-.034); body.closePath();
  const housing = extrude(turret, body, .027, paint, 0, true, 'orange_housing');
  housing.position.y = .031; housing.rotation.x = Math.PI / 2;
  box(turret,.092,.005,.066,paint,-.014,.004,0,'platform_deck');
  for (const sign of [-1, 1]) {
    const front=sign>0?-.004:.027;
    stripe(turret,[[front,.027],[-.054,.027],[-.060,.024],[-.061,.009],[-.055,.005],[front,.005]],sign*.0351,'gray_side_stripe_'+sign);
    label(turret,'970',.023,.007,-.018,.017,sign*.0357,ink,sign>0?0:Math.PI,'side_970_' + sign);
    label(turret,'TOP',.008,.0024,-.012,.011,sign*.0358,ink,sign>0?0:Math.PI,'side_top_'+sign);
    // Pernos de carenado y pequeña señal triangular de las vistas laterales.
    for (const x of [-.054,-.004]) pin(turret,x,.008,sign*.0355,.0008,.0012,steel);
    const warning=new THREE.Shape(); warning.moveTo(0,.0018);warning.lineTo(-.0018,-.0014);warning.lineTo(.0018,-.0014);warning.closePath();
    const warningMesh=extrude(turret,warning,.0002,guard,sign*.0355,false,'warning_triangle_'+sign);
    warningMesh.position.x=-.034;warningMesh.position.y=.017;
    // Las barandillas grises rodean el compartimiento de motor.
    for (const x of [-.053,-.027,-.005]) rod(turret,[x,.031,sign*.029],[x,.037,sign*.029],.0009);
    rod(turret,[-.053,.037,sign*.029],[-.005,.037,sign*.029],.001);
  }
  const engine = group('engine_cover',turret,-.034,.033,0);
  const lid = box(engine,.036,.006,.044,guard,0,.003,0,'engine_lid');
  for (const z of [-.010,.010]) for (let row=0;row<5;row++) for (let col=0;col<4;col++)
    box(engine,.0015,.0004,.0015,dark,-.010+row*.004,.0064,z+(col-1.5)*.003);
  box(engine,.0007,.0004,.043,steel,0,.0066,0);
  for (const z of [-.014,.014]) for (const x of [-.015,.015]) box(engine,.003,.0008,.0015,steel,x,.0066,z);
  rod(turret,[-.053,.030,-.018],[-.053,.043,-.018],.0017,guard);
  // Rejilla de rombos a un lado y ranuras oscuras al otro, como en las fotos.
  box(turret,.017,.011,.0006,dark,-.044,.018,-.0356,'side_grille_backing');
  const grille=[];
  for(let i=-4;i<=4;i++) {
    const x=-.044+i*.0017;
    grille.push([.0085,.00045,.00035,x,.018,-.0361,Math.PI/3], [.0085,.00045,.00035,x,.018,-.0362,-Math.PI/3]);
  }
  detailBoxes(turret,grille,steel,'side_grille_mesh');
  const vents=[];
  for(let i=0;i<6;i++) vents.push([.0012,.007,.0005,-.050+i*.0023,.018,.0357,-.20]);
  detailBoxes(turret,vents,dark,'side_cooling_slots');
  const molded=[];
  for(let i=0;i<4;i++)molded.push([.010,.0008,.0008,-.024,.013+i*.0022,-.0358]);
  detailBoxes(turret,molded,paint,'molded_engine_vents');
  for (const sign of [-1,1]) {
    const rearLight=box(turret,.0012,.009,.006,red,-.063,.016,sign*.026,'rear_light_' + sign);
    rearLight.rotation.x=sign*.3;
  }
  label(turret,'970',.026,.007,-.0643,.022,0,ink,-Math.PI/2,'rear_970');
  label(turret,'TOP',.009,.0027,-.0645,.016,-.007,ink,-Math.PI/2,'rear_top');
  box(turret,.0013,.007,.044,dark,-.064,.008,0,'rear_excavator_plate');
  label(turret,'EXCAVATOR',.039,.0048,-.0648,.008,0,paint,-Math.PI/2,'rear_excavator');

  const cabin = group('cabin',turret,.013,.022,.020);
  box(cabin,.027,.028,.022,white,0,0,0,'white_cabin');
  box(cabin,.0005,.020,.017,glass,.0138,.001,0,'windshield');
  for (const sign of [-1,1]) {
    box(cabin,.013,.016,.0005,glass,.0035,.004,sign*.0114,'side_window');
    const quarter=new THREE.Shape();quarter.moveTo(-.011,-.001);quarter.lineTo(-.011,.008);quarter.quadraticCurveTo(-.011,.012,-.007,.012);
    quarter.lineTo(-.0045,.012);quarter.lineTo(-.0045,.004);quarter.quadraticCurveTo(-.005,-.0005,-.011,-.001);quarter.closePath();
    extrude(cabin,quarter,.0004,glass,sign*.0115,false,'rear_quarter_window_'+sign);
    detailBoxes(cabin,[[.002,.022,.0008,-.003,.001,sign*.0119], [.004,.0014,.0008,.005,-.006,sign*.0121],
      [.0015,.0025,.001,-.0115,.009,sign*.0121],[.0015,.0025,.001,-.0115,-.009,sign*.0121]],guard,'door_hardware_'+sign);
  }
  box(cabin,.028,.004,.023,white,0,-.013,0);
  box(cabin,.023,.0017,.005,guard,0,-.0165,.014,'cabin_step');
  // Estructura protectora gris, con huecos, sobre techo y parabrisas.
  box(cabin,.032,.001,.027,dark,0,.015,0);
  const cage=group('cabin_cage',cabin);
  for (let i=0;i<5;i++) box(cage,.0018,.0017,.029,guard,-.015+i*.0075,.0165,0);
  for (let i=0;i<5;i++) box(cage,.033,.0017,.0018,guard,0,.0165,-.014+i*.007);
  for (let i=0;i<4;i++) box(cage,.0018,.034,.0018,guard,.017,-.0005,-.013+i*.0087);
  for (let i=0;i<6;i++) box(cage,.002,.0018,.029,guard,.017,.016-i*.006,0);
  mesh(cage,new THREE.SphereGeometry(.0019,10,6),light,0,.019,0,'roof_beacon');
  for (const z of [-.030,-.017]) rod(turret,[.027,.008,z],[.027,.041,z],.0011);
  rod(turret,[.027,.041,-.030],[.027,.041,-.017],.0011);

  const boom = group('boom_pivot',turret,.020,.038,-.010);
  function armShape(length, main) {
    const s = new THREE.Shape();
    s.moveTo(-.005,-.009); s.lineTo(length-.005,-.006);
    s.quadraticCurveTo(length+.006,-.006,length+.006,.002);
    s.quadraticCurveTo(length+.006,.011,length-.005,.009);
    s.lineTo(main?.018:.012,main?.017:.012); s.quadraticCurveTo(-.008,.021,-.008,.006); s.closePath(); return s;
  }
  function armPlates(parent,length,main,name) {
    const shape=armShape(length,main);
    for (const sign of [-1,1]) extrude(parent,shape,.0024,paint,sign>0?.007:-.0094,true,name+'_'+sign);
    for (const x of [.018,length*.62]) box(parent,.008,.004,.017,paint,x,.007,0);
    screw(parent,0,0,.024,main?.003:.0027);
  }
  armPlates(boom,modelSpec.boomLength,true,'boom_cheek');
  for (const sign of [-1,1]) {
    label(boom,'TRUCK',.030,.0057,.040,.0005,sign*.0102,ink,sign>0?0:Math.PI,'boom_truck_' + sign);
    label(boom,'T',.0048,.006,.026,.0005,sign*.0106,red,sign>0?0:Math.PI,'boom_red_mark_'+sign);
  }
  box(boom,.004,.006,.003,guard,.046,-.004,-.011,'boom_side_bracket');
  const stick = group('stick_pivot',boom,modelSpec.boomLength,0,0);
  armPlates(stick,modelSpec.stickLength,false,'stick_cheek');
  const bucket = group('bucket_pivot',stick,modelSpec.stickLength,0,0);
  screw(bucket,0,0,.029,.0027);
  // Cucharón cóncavo metálico abierto: pared curva y dos placas laterales.
  const sideShape = new THREE.Shape(); sideShape.moveTo(-.004,.001);
  sideShape.lineTo(.018,.004); sideShape.bezierCurveTo(.038,.002,.042,-.027,.005,-.036);
  sideShape.lineTo(-.005,-.036); sideShape.closePath();
  for (const sign of [-1,1]) extrude(bucket,sideShape,.0012,steel,sign>0?.016:-.0172,false,'bucket_side_' + sign);
  for (const sign of [-1,1]) {
    const ribs=group('bucket_ribs_'+sign,bucket);
    for (const offset of [0,.005]) {
      const curve=new THREE.CubicBezierCurve3(new THREE.Vector3(.002,-.031+offset,sign*.0178),new THREE.Vector3(.020,-.033+offset,sign*.0178),
        new THREE.Vector3(.034,-.022+offset,sign*.0178),new THREE.Vector3(.026,-.007+offset,sign*.0178));
      mesh(ribs,new THREE.TubeGeometry(curve,12,.00055,5,false),ribMetal,0,0,0,'embossed_bucket_rib');
    }
    const plate=new THREE.Shape();plate.moveTo(.004,-.004);plate.lineTo(.023,-.010);plate.lineTo(.018,-.024);plate.lineTo(.003,-.019);plate.closePath();
    extrude(ribs,plate,.00035,ribMetal,sign*.0182,false,'bucket_reinforcement');
    for (const [x,y] of [[.003,-.003],[.021,-.011],[.011,-.026]]) pin(ribs,x,y,sign*.0188,.0011,.0009,steel);
  }
  const curve=new THREE.CubicBezierCurve3(new THREE.Vector3(.017,.003,0),new THREE.Vector3(.039,.002,0),new THREE.Vector3(.041,-.026,0),new THREE.Vector3(-.005,-.036,0));
  const shellPositions=[];
  for (let i=0;i<16;i++) {
    const a=curve.getPoint(i/16),b=curve.getPoint((i+1)/16),z=.016;
    shellPositions.push(a.x,a.y,-z, b.x,b.y,-z, b.x,b.y,z, a.x,a.y,-z, b.x,b.y,z, a.x,a.y,z);
  }
  const shellGeo=new THREE.BufferGeometry(); shellGeo.setAttribute('position',new THREE.Float32BufferAttribute(shellPositions,3)); shellGeo.computeVertexNormals();
  const shellMat=steel.clone(); shellMat.side=THREE.DoubleSide;
  mesh(bucket,shellGeo,shellMat,0,0,0,'bucket_shell');
  box(bucket,.003,.002,.035,steel,-.005,-.0355,0,'bucket_cutting_edge');
  const teeth=group('bucket_teeth',bucket);
  const toothShape=new THREE.Shape(); toothShape.moveTo(-.005,-.035); toothShape.lineTo(-.012,-.039); toothShape.lineTo(-.008,-.032); toothShape.closePath();
  for (let i=0;i<6;i++) extrude(teeth,toothShape,.0025,steel,-.015+i*.0055,false,'tooth_'+i);
  // Cuadrilátero articulado visual: dos bielas rígidas y cuatro pasadores.
  // Se resuelve la intersección de circunferencias en el plano local del brazo.
  const linkageA=new THREE.Vector2(modelSpec.stickLength-.014,.009);
  const bucketEye=new THREE.Vector2(-.001,.009), rockerLength=.011, linkLength=.014;
  const bellcrank=group('bucket_bellcrank',stick,linkageA.x,linkageA.y,0);
  const coupler=group('bucket_link',stick);
  const linkEye=group('bucket_link_eye',bucket,bucketEye.x,bucketEye.y,0);
  const lugShape=new THREE.Shape();lugShape.moveTo(-.005,-.006);lugShape.lineTo(.006,-.004);lugShape.lineTo(.004,.010);
  lugShape.quadraticCurveTo(-.001,.015,-.006,.010);lugShape.closePath();
  for(const sign of [-1,1])extrude(bucket,lugShape,.0012,steel,sign>0?.0133:-.0145,false,'bucket_attachment_lug_'+sign);
  function linkageBar(parent,length,name) {
    const s=new THREE.Shape();s.moveTo(0,-.0021);s.lineTo(length,-.0021);s.absarc(length,0,.0021,-Math.PI/2,Math.PI/2,false);
    s.lineTo(0,.0021);s.absarc(0,0,.0021,Math.PI/2,Math.PI*1.5,false);s.closePath();
    for(const sign of [-1,1])extrude(parent,s,.0011,steel,sign>0?.0135:-.0146,false,name+'_'+sign);
    screw(parent,0,0,.031,.0018);
  }
  linkageBar(bellcrank,rockerLength,'rocker_plate');linkageBar(coupler,linkLength,'coupler_plate');
  screw(linkEye,0,0,.031,.0018);
  root.userData.linkage={rockerLength,linkLength,estimated:true};
  function piston(parentA, pointA, parentB, pointB) {
    const anchorA=new THREE.Object3D(); anchorA.position.fromArray(pointA); parentA.add(anchorA);
    const anchorB=new THREE.Object3D(); anchorB.position.fromArray(pointB); parentB.add(anchorB);
    const barrel=mesh(root,new THREE.CylinderGeometry(.0025,.0025,1,10),guard);
    const rod=mesh(root,new THREE.CylinderGeometry(.0013,.0013,1,10),steel);
    barrel.name='piston_barrel'; rod.name='piston_rod'; pistons.push({anchorA,anchorB,barrel,rod});
  }
  piston(turret,[.010,.012,-.024],boom,[.015,-.007,-.013]);
  piston(boom,[.007,.024,0],stick,[.004,.013,0]);
  piston(stick,[.009,-.008,-.012],bellcrank,[.011,0,-.012]);
  const v1=new THREE.Vector3(),v2=new THREE.Vector3(),axis=new THREE.Vector3(0,1,0);
  const treadTransform = new THREE.Object3D();
  function update(p) {
    root.position.set(p.x,0,p.z); root.rotation.y=p.heading;
    turret.rotation.y=p.turret; boom.rotation.z=p.boom; stick.rotation.z=p.stick; bucket.rotation.z=p.bucket;
    const c=new THREE.Vector2(modelSpec.stickLength+bucketEye.x*Math.cos(p.bucket)-bucketEye.y*Math.sin(p.bucket),
      bucketEye.x*Math.sin(p.bucket)+bucketEye.y*Math.cos(p.bucket));
    const ac=c.clone().sub(linkageA),distance=ac.length();
    const along=(rockerLength**2-linkLength**2+distance**2)/(2*distance);
    const height=Math.sqrt(Math.max(0,rockerLength**2-along**2)),unit=ac.multiplyScalar(1/distance);
    const d=linkageA.clone().addScaledVector(unit,along).add(new THREE.Vector2(-unit.y,unit.x).multiplyScalar(height));
    bellcrank.rotation.z=Math.atan2(d.y-linkageA.y,d.x-linkageA.x);
    coupler.position.set(d.x,d.y,0);coupler.rotation.z=Math.atan2(c.y-d.y,c.x-d.x);
    for (const {wheel,side} of rollers) wheel.rotation.y=p[side]/.012;
    for (const tread of treads) {
      const { blocks, side } = tread;
      const distance = p[side];
      if (tread.previousDistance === distance) continue;
      for (let i = 0; i < blocks.count; i++) {
        const point = trackPoint(i / blocks.count + distance / perimeter);
        treadTransform.position.set(point.x, point.y, 0);
        treadTransform.rotation.z = point.angle;
        treadTransform.updateMatrix();
        blocks.setMatrixAt(i, treadTransform.matrix);
      }
      blocks.instanceMatrix.needsUpdate = true;
      tread.previousDistance = distance;
    }
    root.updateMatrixWorld(true);
    for (const {anchorA,anchorB,barrel,rod} of pistons) {
      root.worldToLocal(anchorA.getWorldPosition(v1)); root.worldToLocal(anchorB.getWorldPosition(v2));
      const diff=v2.clone().sub(v1),length=diff.length();
      for (const [part,t,fraction] of [[barrel,.30,.60],[rod,.80,.40]]) {
        part.position.copy(v1).addScaledVector(diff,t); part.quaternion.setFromUnitVectors(axis,diff.clone().normalize());
        part.scale.set(1,Math.max(.0001,length*fraction),1);
      }
    }
  }
  const initial={x:0,z:0,heading:0,left:0,right:0,...Object.fromEntries(Object.entries(joints).map(([k,j])=>[k,j.initial]))};
  update(initial);
  const bounds=new THREE.Box3().setFromObject(root),scale=modelSpec.length/(bounds.max.x-bounds.min.x);
  root.scale.setScalar(scale); root.updateMatrixWorld(true); update(initial);
  root.userData.assumedDimensions=new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3()).toArray();
  if (batchStatic) batchStaticMeshes(root, new Set([
    ...rollers.map(({ wheel }) => wheel), ...pistons.flatMap(({ barrel, rod }) => [barrel, rod]),
  ]));
  return {root,nodes,update,light,scale};
}
