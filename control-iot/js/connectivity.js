import config from '../config.js';
import { keepLastDatabaseReading, showDatabaseStatus } from './database-status.js';

export class Connectivity {
  constructor(api, vehicleId) {
    this.vehicleId = vehicleId;
    this.api = api;
    api.addEventListener('online', () => this.socket('Conectada', 'ready'));
    api.addEventListener('disconnect', () => {
      this.socket('Desconectada', 'offline');
      if (!config.comercial) keepLastDatabaseReading('rds-health');
    });
    const check = () => { if (!document.hidden) void this.check(); };
    const timer = setInterval(check, 30000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('pagehide', () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    }, { once: true });
    check();
  }

  socket(message, state) {
    const element = document.querySelector('#ws-health');
    element.dataset.state = state;
    element.textContent = state === 'neutral' ? 'Sin sesión' : message === 'Sin conexión' ? 'Desconectada' : message;
  }

  async check() {
    if (this.checking) return;
    this.checking = true;
    const indicator = document.querySelector('#api-health');
    indicator.textContent = 'Comprobando…';
    indicator.dataset.state = 'pending';
    try {
      if (config.comercial) {
        const salud = await this.api.get('/salud');
        if (salud.api !== 'disponible') throw new Error('Estado desconocido');
        if (salud.rds === 'disponible') showDatabaseStatus('rds-health', 'Disponible', 'ready');
        else showDatabaseStatus('rds-health', 'No disponible', 'offline');
      } else if (this.api.token) {
        const status = await this.api.get('/vehiculos/' + this.vehicleId + '/dispositivo');
        if (typeof status?.conectado !== 'boolean') throw new Error('Estado desconocido');
      } else {
        const contract = await this.api.get('/openapi.json');
        if (!contract?.openapi || !contract.paths?.['/vehiculos/{id_vehiculo}/historial']) {
          throw new Error('Contrato desconocido');
        }
      }
      indicator.textContent = 'Disponible';
      indicator.dataset.state = 'ready';
    } catch {
      if (config.comercial) showDatabaseStatus('rds-health', 'Sin respuesta del servidor');
      indicator.textContent = 'No disponible';
      indicator.dataset.state = 'offline';
    } finally { this.checking = false; }
  }
}
