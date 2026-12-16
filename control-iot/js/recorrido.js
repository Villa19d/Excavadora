// El desplazamiento solo elige un fotograma de una película local.
const tour = document.querySelector('.field-tour');
const stage = tour.querySelector('.field-stage');
const video = stage.querySelector('video');
const welcome = document.querySelector('.login-welcome');
const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const frameInterval = 1 / 24;
let visible = false;
let scheduled = 0;
let failed = false;

function render() {
  scheduled = 0;
  if (!visible || !tour.hasAttribute('data-motion') || !Number.isFinite(video.duration)) return;
  const bounds = tour.getBoundingClientRect();
  const top = scrollY + bounds.top;
  const start = Math.max(0, top - innerHeight * .84);
  const end = Math.min(top + bounds.height - innerHeight * .9,
    document.documentElement.scrollHeight - innerHeight);
  const progress = Math.min(1, Math.max(0, (scrollY - start) / Math.max(1, end - start)));
  const time = progress * Math.max(0, video.duration - frameInterval);
  stage.style.setProperty('--travel', progress);
  if (!video.seeking && Math.abs(time - video.currentTime) >= frameInterval / 2) video.currentTime = time;
}
function schedule() {
  if (visible && !scheduled) scheduled = requestAnimationFrame(render);
}
function configure() {
  const enabled = Boolean(welcome.querySelector('#login:not([hidden])')) && motion.matches && !navigator.connection?.saveData &&
    !failed && Boolean(video.canPlayType('video/webm; codecs="vp8"'));
  tour.toggleAttribute('data-motion', enabled);
  if (enabled && visible && !video.hasAttribute('src')) {
    video.preload = 'auto';
    video.src = video.dataset.src;
  } else if (!enabled && video.hasAttribute('src')) {
    stage.removeAttribute('data-frame-ready');
    video.removeAttribute('src');
    video.load();
  }
  schedule();
}
if ('IntersectionObserver' in window) {
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) tour.setAttribute('data-reveal', '');
    configure();
  }).observe(tour);
  new MutationObserver(configure).observe(welcome, { childList: true, subtree: true, attributeFilter: ['hidden'] });
  motion.addEventListener('change', configure);
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  video.addEventListener('loadeddata', () => {
    if (tour.hasAttribute('data-motion')) stage.setAttribute('data-frame-ready', '');
    schedule();
  });
  video.addEventListener('seeked', schedule);
  video.addEventListener('error', () => {
    if (!video.hasAttribute('src')) return;
    failed = true;
    configure();
  });
  configure();
}
