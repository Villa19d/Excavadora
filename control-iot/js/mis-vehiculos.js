import { abrirSecuencias } from './secuencias.js';
import config from '../config.js';
import { buyerKey, VehicleApi } from './api.js';

const api = new VehicleApi();
const $ = id => document.getElementById(id);
const refresh = $('actualizar');
const list = $('unidades');
const notice = $('aviso');
const volver = () => location.replace('./iniciar-sesion.html');

function tarjeta(unidad) {
  const card = document.createElement('article');
  card.className = 'card vehicle-card';
  const header = document.createElement('header');
  const identity = document.createElement('div');
  const title = document.createElement('h2');
  const model = document.createElement('p');
  const unit = document.createElement('span');
  title.textContent = unidad.nombre;
  model.textContent = unidad.modelo;
  unit.className = 'vehicle-unit';
  unit.textContent = 'Unidad ' + unidad.id_vehiculo;
  identity.append(title, model);
  header.append(identity, unit);
  const actions = document.createElement('div');
  actions.className = 'vehicle-actions';
  const id = encodeURIComponent(unidad.id_vehiculo);
  for (const [nombre, ruta] of [['Controlar', './'], ['Monitorear', './monitor.html'], ['Gemelo 3D', './gemelo.html']]) {
    const link = document.createElement('a');
    link.href = ruta + '?unidad=' + id;
    link.textContent = nombre;
    link.setAttribute('aria-label', nombre + ' ' + unidad.nombre);
    if (ruta === './') link.className = 'primary';
    actions.append(link);
  }
  const editar = document.createElement('button');
  editar.type = 'button';
  editar.textContent = 'Mis demos';
  editar.setAttribute('aria-label', 'Mis demos de ' + unidad.nombre);
  editar.onclick = () => abrirSecuencias(api, unidad);
  actions.append(editar);
  card.append(header, actions);
  return card;
}

async function actualizar() {
  if (refresh.disabled) return;
  refresh.disabled = true;
  list.setAttribute('aria-busy', 'true');
  notice.textContent = list.children.length ? 'Actualizando tus vehículos…' : 'Cargando tus vehículos…';
  try {
    const unidades = await api.get('/comercial/mis-vehiculos');
    list.replaceChildren(...unidades.map(tarjeta));
    notice.textContent = unidades.length ? '' : 'Todavía no tienes vehículos asignados.';
  } catch (err) {
    if (err.status === 401 || err.status === 403) {
      sessionStorage.removeItem(buyerKey);
      list.replaceChildren();
      volver();
      return;
    }
    notice.textContent = 'No se pudieron actualizar tus vehículos. ' + err.message;
  } finally {
    list.removeAttribute('aria-busy');
    refresh.disabled = false;
  }
}

refresh.onclick = actualizar;
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
api.token = config.comercial ? sessionStorage.getItem(buyerKey) : '';
if (api.token) {
  refresh.hidden = false;
  void actualizar();
} else volver();
