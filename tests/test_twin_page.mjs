import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { TwinMotion } from '../control-iot/js/twin-motion.js';
import { TwinSync } from '../control-iot/js/twin-sync.js';
register('./twin-config-loader.mjs', import.meta.url);
globalThis.location = { search: '' };
const elements = new Map();
globalThis.document = { hidden:false, getElementById:id=>{
  if (!elements.has(id)) elements.set(id,{dataset:{},hidden:false,open:false,textContent:'',value:'demo',close(){this.open=false;}});
  return elements.get(id);
}, querySelectorAll:()=>[], querySelector:()=>null, addEventListener(){} };
const { TwinPage } = await import('../control-iot/js/twin-page.js');
function page() {
  const p = Object.create(TwinPage.prototype);
  Object.assign(p,{motion:new TwinMotion(),mode:'demo',source:'manual',epoch:0,armed:true,inputs:new Map(),sticks:[],intent:0,
    render(){},updateSliders(){},status(text){this.lastStatus=text;},notice(text){this.lastNotice=text;}});
  p.sync = new TwinSync(p.motion,1);
  return p;
}

test('DEMO mueve y libera sin un transporte ni credenciales', async () => {
  const p = page(); assert.equal(p.press(2,'key:KeyW'),true); assert.equal(p.motion.code,2);
  p.release('key:KeyW'); assert.equal(p.motion.code,0);
  await p.stop(); assert.equal(p.armed,false); assert.equal(p.api,undefined);
});
test('solo la modalidad de entrada elegida puede introducir movimientos', async () => {
  const p = page(); assert.equal(p.press(2,'camera'),false); assert.equal(p.motion.code,0);
  p.source='gesture'; assert.equal(p.press(2,'key:KeyW'),false); assert.equal(p.press(2,'camera'),true);
  await p.stop(); assert.equal(p.press(3,'camera'),false);
});
test('REAL exige catálogo y una respuesta de transporte no anima la pose', async () => {
  const p=page(); p.mode='real'; p.connected=true; p.catalog=new Set([2]);
  const requests=[]; p.api={call:async(...args)=>{requests.push(args);return {recibida:true};}};
  assert.equal(p.press(3,'key:KeyS'),false);
  await p.send(2); assert.equal(requests[0][0],'entrada'); assert.equal(p.motion.code,0);
  assert.equal(requests[0][1].duracion_ms,450);
});
test('STOP detiene localmente antes de confirmaciones de red y solicita ambos canales', async () => {
  const p=page(); p.mode='real'; p.connected=true; p.motion.command(2);
  let reply; const pending=new Promise(resolve=>reply=resolve), calls=[];
  p.api={token:'test-only',call:async action=>{calls.push(action);return pending;},request:async(path,opts)=>{calls.push(opts.method+' '+path);return pending;}};
  const stop=p.stop(); assert.equal(p.motion.code,0); assert.equal(p.armed,false);
  assert.deepEqual(calls,['liberar','DELETE /vehiculos/1/control']);
  reply({}); await stop; assert.match(p.lastStatus,/sin confirmar/);
});
test('cambiar modalidad no conserva entradas ni rearma', async () => {
  const p=page(); p.press(2,'key:KeyW'); p.closeConnections=()=>{p.closed=true;};
  document.getElementById('twin-mode').value='real'; await p.changeMode();
  assert.equal(p.mode,'real'); assert.equal(p.motion.code,0); assert.equal(p.armed,false); assert.equal(p.inputs.size,0); assert.equal(p.closed,true);
});

test('WASD funciona con foco en Activar y Espacio conserva la parada prioritaria', () => {
  const p = page(), handlers = new Map();
  globalThis.window = { addEventListener:(name,handler)=>handlers.set(name,handler) };
  p.bind();
  const target = { closest:selector=>selector.includes('button') ? {} : null };
  handlers.get('keydown')({code:'KeyW',target,preventDefault(){}});
  assert.equal(p.motion.code,2);
  handlers.get('keydown')({code:'Space',target,preventDefault(){}});
  assert.equal(p.motion.code,0); assert.equal(p.armed,false);
});
