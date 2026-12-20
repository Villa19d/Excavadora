const recording = location.pathname.endsWith('/grabacion.html') ||
  new URLSearchParams(location.search).get('grabacion') === '1';
if (recording) {
  await import('./control-recording.js');
} else {
  await import('./app.js');
}
