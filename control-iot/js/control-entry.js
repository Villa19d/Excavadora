const recording = new URLSearchParams(location.search).get('grabacion') === '1';
if (recording) {
  await import('./control-recording.js');
} else {
  await import('./app.js');
}
