export function showDatabaseStatus(id, text, state = 'neutral') {
  const indicator = document.getElementById(id);
  indicator.textContent = text;
  indicator.dataset.state = state;
}

export function keepLastDatabaseReading(id) {
  const indicator = document.getElementById(id);
  if (indicator.dataset.state === 'ready') showDatabaseStatus(id, 'Última lectura confirmada');
  else if (indicator.dataset.state === 'pending') showDatabaseStatus(id, 'Consulta en espera');
}
