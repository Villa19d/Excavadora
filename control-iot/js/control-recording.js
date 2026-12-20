import { ControlPresentation } from './control-presentation.js';

const recordingCode = 'Demo970A';
const get = id => document.getElementById(id);
const form = get('login');
const token = get('token');
const panel = get('controls');
const status = get('status');
const reveal = form.querySelector('.login-reveal');

function indicator(id, text, state) {
  const element = get(id);
  element.textContent = text;
  element.dataset.state = state;
}

indicator('api-health', 'No disponible', 'offline');
indicator('ws-health', 'Vista local', 'neutral');
indicator('rds-health', 'No verificable', 'neutral');
status.textContent = 'Servidor no disponible · Vehículo desconectado';
status.dataset.state = 'offline';

get('access-help').textContent = 'Usa el código Demo970A para abrir la vista de grabación.';
form.autocomplete = 'off';
token.autocomplete = 'off';
form.querySelector('.remember-code').hidden = true;
form.querySelector('.landing-account').hidden = true;
form.querySelector('.access-outage').textContent = 'Vista de grabación sin conexión al servidor.';
const submit = form.querySelector('.login-connect');
submit.textContent = 'Entrar con código';
submit.disabled = false;
const useRecordingCode = document.createElement('button');
useRecordingCode.type = 'button';
useRecordingCode.className = 'subtle';
useRecordingCode.textContent = 'Usar código de grabación';
useRecordingCode.onclick = () => {
  token.value = recordingCode;
  token.setCustomValidity('');
  form.requestSubmit(submit);
};
submit.after(useRecordingCode);
token.addEventListener('input', () => token.setCustomValidity(''));
reveal.addEventListener('click', () => {
  const show = token.type === 'password';
  token.type = show ? 'text' : 'password';
  reveal.textContent = show ? 'Ocultar' : 'Mostrar';
  reveal.setAttribute('aria-pressed', String(show));
});

form.addEventListener('submit', event => {
  event.preventDefault();
  if (token.value.toUpperCase() !== recordingCode.toUpperCase()) {
    token.setCustomValidity('El código de grabación es Demo970A.');
    token.reportValidity();
    return;
  }
  form.hidden = true;
  token.value = '';
  document.querySelector('.page-heading h1').textContent = 'Control de la excavadora';
  indicator('device-status', 'Vehículo desconectado', 'offline');
  document.querySelector('.physical-warning').textContent = 'Modo de grabación';
  get('manual-hint').textContent = 'Las órdenes están deshabilitadas mientras el servidor no está disponible.';
  get('demo-mode-note').textContent = 'La ejecución requiere una conexión con el vehículo.';
  for (const control of panel.querySelectorAll('button, input, select')) control.disabled = true;
  panel.hidden = false;
  get('stop').title = 'Vehículo desconectado';
  void showModel();
});

const presentation = new ControlPresentation();
presentation.update({ execution: false, armed: false, functions: false });

async function showModel() {
  const label = get('control-model-status');
  let closed = false;
  let viewer;
  window.addEventListener('pagehide', () => { closed = true; viewer?.dispose(); }, { once: true });
  try {
    const [{ TwinViewer }, { TwinMotion }] = await Promise.all([
      import('./twin-viewer.js'), import('./twin-motion.js'),
    ]);
    if (closed) return;
    viewer = new TwinViewer(get('control-model-viewport'), new TwinMotion(), { followVehicle: true });
    const reset = get('control-model-reset');
    reset.onclick = () => viewer.view('rear');
    viewer.onRendered = () => {
      label.textContent = 'Vista 3D · Sin conexión con el vehículo';
      reset.disabled = false;
      reset.hidden = false;
      viewer.onRendered = null;
    };
    viewer.onContextLost = () => { label.textContent = 'Vista 3D pausada. Recarga la página para recuperarla.'; };
  } catch {
    label.textContent = 'El navegador no pudo abrir la vista 3D.';
  }
}
