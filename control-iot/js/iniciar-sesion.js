import config from '../config.js';
import { adminKey, buyerKey, VehicleApi } from './api.js';

const form = document.getElementById('acceso');
const aviso = document.getElementById('aviso');
const roles = {
  admin: { key: adminKey, path: './administracion.html' },
  usuario: { key: buyerKey, path: './mis-vehiculos.html' },
};

function abrirSesion() {
  const session = Object.values(roles).find(({ key }) => sessionStorage.getItem(key));
  if (session) {
    location.replace(session.path);
    return;
  }
  form.hidden = false;
}

if (config.comercial) {
  const api = new VehicleApi();
  const submit = form.querySelector('button[type="submit"]');
  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    aviso.textContent = '';
    try {
      const { correo, clave } = form.elements;
      const { rol, token } = await api.post('/comercial/acceso', { correo: correo.value, clave: clave.value });
      const session = Object.hasOwn(roles, rol) ? roles[rol] : null;
      clave.value = '';
      if (!session || !token) throw new Error('Tipo de cuenta no disponible.');
      for (const { key } of Object.values(roles)) {
        if (key !== session.key) sessionStorage.removeItem(key);
      }
      sessionStorage.setItem(session.key, token);
      location.replace(session.path);
    } catch (error) {
      aviso.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  };
  abrirSesion();
  window.addEventListener('pageshow', event => { if (event.persisted) abrirSesion(); });
} else {
  aviso.textContent = 'El acceso por cuenta aún no está habilitado en este entorno.';
}
