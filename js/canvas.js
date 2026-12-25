// Готові локації малюємо на одному полотні. Понад тисяча окремих елементів гальмувала рух карти.
const PlaceLayer = L.Renderer.extend({
  options: { pane: 'places', padding: 0.25 },
  items: [],
  labels: false,

  setItems(items, labels) {
    // Нижчі на карті значки лягають поверх вищих
    this.items = [...items].sort((a, b) => a.y - b.y);
    this.labels = labels;
    this._draw();
  },
  // Найближча до точки локація. На сенсорному екрані влучити важче, тому запас більший
  find(p, r) {
    let best = null,
      min = r * r;
    const { s, o } = this._view();
    this.items.forEach((m) => {
      const d = (m.x * s - o.x - p.x) ** 2 + (m.y * s - o.y - p.y) ** 2;
      if (d <= min) {
        min = d;
        best = m;
      }
    });
    return best;
  },

  getEvents() {
    return { ...L.Renderer.prototype.getEvents.call(this), move: this._onMove };
  },
  // Якщо тягнуть далеко, домальовуємо, щойно видно край полотна
  _onMove() {
    const map = this._map;
    if (map._animatingZoom || map.getZoom() !== this._zoom) return;
    const a = map.containerPointToLayerPoint([0, 0]);
    if (!this._bounds.contains(L.bounds(a, a.add(map.getSize())))) this._update();
  },
  _initContainer() {
    this._container = document.createElement('canvas');
    this._ctx = this._container.getContext('2d');
    this._icons = {};
  },
  _destroyContainer() {
    this._container.remove();
    this._container = this._ctx = null;
  },
  _updatePaths() {},
  _update() {
    if (this._map._animatingZoom && this._bounds) return;
    L.Renderer.prototype._update.call(this);
    const c = this._container,
      size = this._bounds.getSize(),
      k = (this._k = Math.min(devicePixelRatio, 2)),
      w = Math.round(size.x * k),
      h = Math.round(size.y * k);
    L.DomUtil.setPosition(c, this._bounds.min);
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
      c.style.width = size.x + 'px';
      c.style.height = size.y + 'px';
    }
    this._draw();
  },
  _view() {
    return { s: 2 ** (this._map.getZoom() - Z), o: this._map.getPixelOrigin() };
  },
  // Значок разом із тінню готуємо один раз, далі лише копіюємо
  _icon(u) {
    const key = u + this._k;
    if (key in this._icons) return this._icons[key];
    this._icons[key] = null;
    const i = new Image(),
      k = this._k;
    i.onload = () => {
      const c = document.createElement('canvas'),
        g = c.getContext('2d');
      c.width = c.height = 40 * k;
      g.shadowColor = '#000b';
      g.shadowBlur = 4 * k;
      g.shadowOffsetY = k;
      g.drawImage(i, 4 * k, 4 * k, 32 * k, 32 * k);
      this._icons[key] = c;
      this._soon();
    };
    i.src = u;
    return null;
  },
  _soon() {
    this._raf ||= requestAnimationFrame(() => {
      this._raf = 0;
      this._draw();
    });
  },
  _draw() {
    // Під час зміни масштабу полотно розтягує Leaflet, а перемалюємо в кінці
    if (!this._ctx || !this._bounds || this._map._animatingZoom || this._map.getZoom() !== this._zoom) return;
    const g = this._ctx,
      { min } = this._bounds,
      size = this._bounds.getSize(),
      { s, o } = this._view(),
      seen = [];
    g.setTransform(this._k, 0, 0, this._k, 0, 0);
    g.clearRect(0, 0, size.x, size.y);
    this.items.forEach((m) => {
      const x = Math.round(m.x * s - o.x - min.x),
        y = Math.round(m.y * s - o.y - min.y);
      if (x < -120 || y < -20 || x > size.x + 120 || y > size.y + 50) return;
      const i = this._icon(m.icon);
      if (i) g.drawImage(i, x - 20, y - 20, 40, 40);
      seen.push([m, x, y]);
    });
    if (!this.labels) return;
    g.font = "13px system-ui, 'Segoe UI', sans-serif";
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    seen.forEach(([m, x, y]) => {
      const w = g.measureText(m.name).width + 14;
      g.fillStyle = '#110d2af2';
      g.beginPath();
      g.roundRect(x - w / 2, y - 45, w, 24, 4);
      g.fill();
      g.fillStyle = '#fff';
      g.fillText(m.name, x, y - 33);
    });
  },
});
