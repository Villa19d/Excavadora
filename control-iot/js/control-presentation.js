const get = id => document.getElementById(id);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

export class ControlPresentation {
  constructor() {
    this.page = document.body;
    this.controls = get('controls');
    this.mode = get('operation-mode');
    this.switch = this.controls.querySelector('.operation-switch');
    this.banner = this.controls.querySelector('.practice-banner');
    this.progress = this.controls.querySelector('.demo-progress');
    this.feedback = this.controls.querySelector('.function-feedback');
    this.timers = new Map();
    this.meters = new Map(['vehicle-stick', 'bucket-stick'].map(id => {
      const stick = get(id);
      const readout = stick.closest('.stick-card').querySelector('.input-readout');
      return [stick, { readout, value: readout.querySelector('.input-value'), current: 0, target: 0 }];
    }));
    for (const button of this.switch.querySelectorAll('button')) {
      button.addEventListener('click', () => {
        if (this.mode.disabled || this.mode.value === button.dataset.operation) return;
        this.mode.value = button.dataset.operation;
        this.mode.dispatchEvent(new Event('change', { bubbles: true }));
        if (this.mode.value === 'physical') this.flash('risk', 700);
      });
    }
    this.mode.hidden = true;
    this.switch.hidden = false;
    this.functions = [...this.controls.querySelectorAll('[data-code]')].map((button, index) => {
      const tile = document.createElement('div');
      tile.className = 'function-tile';
      tile.style.setProperty('--tile', index);
      button.before(tile);
      tile.append(button);
      tile.addEventListener('click', () => this.explain(button, tile));
      tile.addEventListener('keydown', event => {
        if (event.target === tile && event.key === 'Enter') {
          event.preventDefault();
          event.stopPropagation();
          this.explain(button, tile);
        }
      });
      return [button, tile];
    });
    get('stop').addEventListener('click', () => this.flash('stop', 640));
    this.tabs = this.controls.querySelector('.mode-buttons');
    this.indicator = document.createElement('span');
    this.indicator.className = 'method-notch';
    this.indicator.setAttribute('aria-hidden', 'true');
    this.tabs.append(this.indicator);
    new ResizeObserver(() => this.placeNotch()).observe(this.tabs);
    new MutationObserver(() => this.placeNotch()).observe(this.tabs, {
      subtree: true, attributeFilter: ['aria-current'],
    });
    new MutationObserver(() => {
      if (!this.controls.hidden) this.flash('entry', 1200);
    }).observe(this.controls, { attributeFilter: ['hidden'] });
    this.onFrame = time => this.paint(time);
  }

  flash(name, duration) {
    clearTimeout(this.timers.get(name));
    const attribute = 'data-panel-' + name;
    this.page.removeAttribute(attribute);
    if (reduced.matches) return;
    this.page.setAttribute(attribute, '');
    this.timers.set(name, setTimeout(() => this.page.removeAttribute(attribute), duration));
  }

  placeNotch() {
    const selected = this.tabs.querySelector('[aria-current="true"]');
    if (!selected || !this.tabs.clientWidth) return;
    this.indicator.style.setProperty('--tab-x', selected.offsetLeft + 'px');
    this.indicator.style.setProperty('--tab-y', (selected.offsetTop + selected.offsetHeight - 3) + 'px');
    this.indicator.style.setProperty('--tab-width', selected.offsetWidth + 'px');
  }

  update({ execution, armed, functions, commands }) {
    this.switch.dataset.operation = this.mode.value;
    for (const button of this.switch.querySelectorAll('button')) {
      button.disabled = this.mode.disabled;
      button.setAttribute('aria-pressed', String(button.dataset.operation === this.mode.value));
    }
    this.banner.hidden = this.mode.value !== 'rest';
    this.page.toggleAttribute('data-panel-demo', Boolean(execution));
    this.progress.hidden = !execution;
    if (!execution) this.demoStep(null);
    for (const [button, tile] of this.functions) {
      let reason = '';
      if (button.disabled) {
        if (!commands?.has(Number(button.dataset.code))) reason = 'Comando no disponible en el catálogo.';
        else if (!armed) reason = 'Activa Manual para usar esta función.';
        else if (!functions) reason = 'Detén Cámara para usar esta función.';
      }
      tile.dataset.reason = reason;
      tile.tabIndex = reason ? 0 : -1;
      if (reason) tile.setAttribute('aria-label', button.getAttribute('aria-label') + '. ' + reason);
      else tile.removeAttribute('aria-label');
    }
  }

  explain(button, tile) {
    this.feedback.textContent = button.disabled && tile.dataset.reason
      ? button.getAttribute('aria-label') + '. ' + tile.dataset.reason : '';
    if (this.feedback.textContent && !reduced.matches) {
      tile.animate([{ transform: 'translateX(-2px)' }, { transform: 'translateX(2px)' }, { transform: 'none' }],
        { duration: 180, iterations: 2 });
    }
  }

  demoStep(step) {
    const text = Number.isInteger(step) ? 'Demo en curso · Paso ' + step : 'Demo en curso';
    const label = this.progress.querySelector('span');
    if (label.textContent !== text) label.textContent = text;
  }

  stick(stick, x, y, code) {
    const meter = this.meters.get(stick);
    if (!meter) return;
    const horizontal = Math.abs(x) > Math.abs(y);
    const axis = horizontal ? x : y;
    const directions = horizontal ? ['west', 'east'] : ['north', 'south'];
    const direction = code ? directions[Number(axis > 0)] : '';
    if (stick.dataset.direction !== direction) stick.dataset.direction = direction;
    const target = code ? Math.min(1, Math.abs(axis)) * 100 : 0;
    if (target === meter.target) return;
    meter.target = target;
    if (reduced.matches) {
      meter.current = target;
      this.drawMeter(meter);
    } else if (!this.frame) {
      this.lastPaint = performance.now();
      this.frame = requestAnimationFrame(this.onFrame);
    }
  }

  drawMeter(meter) {
    const reading = Math.round(meter.current) + '%';
    if (meter.value.textContent !== reading) meter.value.textContent = reading;
    meter.readout.style.setProperty('--input-fill', reading);
    meter.readout.closest('.stick-card').style.setProperty('--stick-power', meter.current / 100);
  }

  paint(now) {
    this.frame = 0;
    const fraction = reduced.matches ? 1 : 1 - Math.exp(-(now - this.lastPaint) / 46);
    this.lastPaint = now;
    let moving = false;
    for (const meter of this.meters.values()) {
      if (meter.current === meter.target) continue;
      meter.current += (meter.target - meter.current) * fraction;
      if (Math.abs(meter.target - meter.current) < .5) meter.current = meter.target;
      else moving = true;
      this.drawMeter(meter);
    }
    if (moving) this.frame = requestAnimationFrame(this.onFrame);
  }
}
