const svgNamespace = 'http://www.w3.org/2000/svg';
const get = id => document.getElementById(id);

function svgElement(name, attributes, label) {
  const element = document.createElementNS(svgNamespace, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if (label) element.textContent = label;
  return element;
}

export class MonitorActivity {
  constructor() {
    this.chart = get('monitor-activity-chart');
    this.count = get('monitor-order-count');
    this.caption = get('monitor-activity-caption');
    this.details = get('monitor-activity-data');
    this.list = get('monitor-activity-list');
    this.buckets = [];
    new ResizeObserver(() => this.draw()).observe(this.chart);
  }

  pending() {
    this.buckets = [];
    this.count.textContent = '—';
    this.caption.textContent = 'Esperando el historial…';
    this.chart.setAttribute('hidden', '');
    this.details.hidden = true;
  }

  stale() {
    this.caption.textContent = this.buckets.length
      ? 'Última muestra disponible · sin actualizar.'
      : 'Historial sin actualizar.';
  }

  update(hours, count) {
    const grouped = new Map();
    for (const hour of hours) grouped.set(hour, (grouped.get(hour) ?? 0) + 1);
    this.buckets = [...grouped].sort(([a], [b]) => a.localeCompare(b)).map(([hour, total]) => {
      const [date, time] = hour.split('T');
      const [year, month, day] = date.split('-');
      return { short: `${day}/${month}`, date: `${day}/${month}/${year}`, time: time + ':00', total };
    });
    this.count.textContent = count;
    this.caption.textContent = this.buckets.length
      ? 'Horas con órdenes, según la fecha y hora que muestra el historial.'
      : count ? 'Las órdenes disponibles no tienen una hora legible.' : 'Todavía no hay órdenes guardadas.';
    this.chart.toggleAttribute('hidden', !this.buckets.length);
    this.details.hidden = !this.buckets.length;
    this.list.replaceChildren(...this.buckets.map(bucket => {
      const entry = document.createElement('li');
      entry.textContent = this.description(bucket);
      return entry;
    }));
    this.draw();
  }

  description({ date, time, total }) {
    return `${date} · ${time} · ${total} ${total === 1 ? 'orden' : 'órdenes'}`;
  }

  draw() {
    const width = this.chart.clientWidth;
    if (!width || !this.buckets.length) return;
    const height = 180, left = 25, right = width - 21, top = 16, baseline = height - 37;
    const max = Math.max(...this.buckets.map(bucket => bucket.total));
    const step = Math.max(1, Math.ceil(max / 4));
    const ceiling = Math.ceil(max / step) * step;
    this.chart.setAttribute('viewBox', `0 0 ${width} ${height}`);
    const gradient = svgElement('linearGradient', { id: 'monitor-activity-fill', x2: '0%', y2: '100%' });
    gradient.append(svgElement('stop', { 'stop-color': '#f2a81d', 'stop-opacity': .28 }),
      svgElement('stop', { offset: '100%', 'stop-color': '#f2a81d', 'stop-opacity': .02 }));
    const grid = svgElement('g', { class: 'activity-grid' });
    for (let tick = 0; tick <= ceiling; tick += step) {
      const y = baseline - tick / ceiling * (baseline - top);
      grid.append(svgElement('line', { x1: left, x2: right, y1: y, y2: y }),
        svgElement('text', { x: left - 7, y, 'text-anchor': 'end', 'dominant-baseline': 'middle' }, String(tick)));
    }
    const points = this.buckets.map(({ total }, i) => ({
      x: this.buckets.length === 1 ? (left + right) / 2 : left + (right - left) * i / (this.buckets.length - 1),
      y: baseline - total / ceiling * (baseline - top),
    }));
    const line = points.map(({ x, y }, i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' ');
    const days = new Set(this.buckets.map(bucket => bucket.date));
    const labels = svgElement('g', { class: 'activity-labels' });
    const marks = svgElement('g', { class: 'activity-marks' });
    const labelCount = Math.min(points.length, width < 390 ? 4 : 5);
    const labelPositions = new Set(Array.from({ length: labelCount }, (_, index) =>
      Math.round(index * (points.length - 1) / Math.max(1, labelCount - 1))));
    points.forEach(({ x, y }, i) => {
      const bucket = this.buckets[i];
      const mark = svgElement('circle', { cx: x, cy: y, r: 4 });
      mark.append(svgElement('title', {}, this.description(bucket)));
      marks.append(mark);
      if (!labelPositions.has(i)) return;
      const anchor = points.length === 1 ? 'middle' : i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle';
      labels.append(svgElement('text', { x, y: baseline + 16, 'text-anchor': anchor }, bucket.time));
      if (days.size > 1) labels.append(svgElement('text', { x, y: baseline + 32, 'text-anchor': anchor }, bucket.short));
    });
    const layers = [gradient, grid];
    if (points.length > 1) {
      layers.push(svgElement('path', { d: `${line} L${points.at(-1).x} ${baseline} L${points[0].x} ${baseline} Z`, fill: 'url(#monitor-activity-fill)' }),
        svgElement('path', { d: line, class: 'activity-line' }));
    }
    this.chart.replaceChildren(...layers, marks, labels);
  }
}
