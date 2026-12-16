const page = document.body;
const access = document.querySelector('.landing-access');
const form = document.getElementById('login');
const controls = document.getElementById('controls');
const viewport = document.querySelector('.landing-model');
const landingHealth = document.querySelector('.landing-health');
const health = document.querySelector('.connection-strip');
const apiHealth = document.getElementById('api-health');
const outage = form.querySelector('.access-outage');
const healthPosition = document.createComment('Conectividad del panel');
health.before(healthPosition);
const footer = document.querySelector('.site-footer');
const footerPosition = document.createComment('Pie de página');
footer.before(footerPosition);
const mobileOptions = document.querySelector('#control-options .options-navigation');

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const mobile = matchMedia('(max-width: 680px)');
const scale = mobile.matches ? .7 : 1;
let introStart;
let introTimer;
let visited = false;
let scene;
let loadingScene = false;

function finishIntro() {
  introStart = undefined;
  clearTimeout(introTimer);
  delete page.dataset.landingIntro;
  scene?.refresh();
}

function startIntro() {
  if (reducedMotion.matches || document.activeElement !== page) return;
  let index = 0;
  for (const line of document.querySelectorAll('.landing-title > span')) {
    line.replaceChildren(...Array.from(line.textContent, letter => {
      const character = document.createElement('i');
      character.textContent = letter;
      character.style.setProperty('--letter', index++);
      return character;
    }));
  }
  introStart = performance.now();
  page.dataset.landingIntro = '';
  introTimer = setTimeout(finishIntro, 2000 * scale);
}

const visible = () => access.contains(form) && !form.hidden;
const introTime = now => introStart === undefined ? Infinity : (now - introStart) / scale;

function syncFooter() {
  const inOptions = !visible() && page.hasAttribute('data-mobile-control');
  if (inOptions && footer.parentElement !== mobileOptions) mobileOptions.append(footer);
  if (!inOptions && footer.parentElement !== page) footerPosition.after(footer);
}

function syncOutage() {
  outage.hidden = apiHealth.dataset.state !== 'offline';
}

async function syncLanding() {
  syncFooter();
  if (!visible()) {
    finishIntro();
    if (!controls.hidden && !page.hasAttribute('data-mobile-control')) landingHealth.append(health);
    else healthPosition.after(health);
    scene?.dispose();
    scene = undefined;
    return;
  }
  landingHealth.append(health);
  if (!visited) {
    visited = true;
    startIntro();
  }
  if (loadingScene || scene) return;
  loadingScene = true;
  try {
    const { mountLandingScene } = await import('./landing-scene.js');
    if (visible()) scene = mountLandingScene(viewport, reducedMotion, introTime);
  } catch {
    // El formulario y la imagen de respaldo siguen disponibles sin WebGL.
    viewport.dataset.fallback = '';
  } finally {
    loadingScene = false;
  }
}

const observer = new MutationObserver(syncLanding);
observer.observe(access, { childList: true });
observer.observe(form, { attributeFilter: ['hidden'] });
observer.observe(controls, { attributeFilter: ['hidden'] });
observer.observe(page, { attributeFilter: ['data-mobile-control'] });
const footerObserver = new MutationObserver(syncFooter);
footerObserver.observe(page, { attributeFilter: ['data-mobile-control'] });
footerObserver.observe(mobileOptions, { childList: true });
new MutationObserver(syncOutage).observe(apiHealth, { attributeFilter: ['data-state'] });
for (const event of ['pointerdown', 'click', 'focusin']) {
  document.addEventListener(event, () => {
    if (introStart !== undefined) finishIntro();
  }, { capture: true });
}
reducedMotion.addEventListener('change', finishIntro);
void syncLanding();
