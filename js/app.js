const KEY = 'quant-map-marks',
  Z = 7,
  W = 16128,
  H = 24320,
  HOST = 'https://quantfun.com.ua/static/';
const COL = {
  '#e5484d': 'Червоний',
  '#f58f2a': 'Помаранчевий',
  '#ffd23f': 'Жовтий',
  '#3fbf6b': 'Зелений',
  '#3d9bff': 'Синій',
  '#b06cf0': 'Фіолетовий',
  '#ffffff': 'Білий',
};
const $ = (i) => document.getElementById(i);
const map = L.map('map', {
  crs: L.CRS.Simple,
  minZoom: 1,
  maxZoom: 7,
  fadeAnimation: false,
  attributionControl: false,
});
const ll = (x, y) => map.unproject([x, y], Z),
  xy = (p) => {
    const a = map.project(p, Z);
    return [Math.round(a.x), Math.round(a.y)];
  };
const B = L.latLngBounds(ll(0, H), ll(W, 0));
const hd = devicePixelRatio > 1;
const opt = {
  bounds: B,
  tileSize: hd ? 128 : 256,
  zoomOffset: hd ? 1 : 0,
  maxNativeZoom: hd ? 6 : 7,
  minZoom: 1,
  maxZoom: 7,
  noWrap: true,
};
const game = L.tileLayer(HOST + 'mapg/{z}/{x}/{y}.jpg', opt).addTo(map),
  sat = L.tileLayer(HOST + 'map/{z}/{x}/{y}.jpg', opt);
L.control.layers({ Гра: game, Супутник: sat }, null, { collapsed: false }).addTo(map);
map.fitBounds(B);
map.setMaxBounds(B.pad(0.6));
let ok = false,
  bad = 0;
const say = (t) => {
  $('err').textContent = t;
  $('err').style.display = t ? 'block' : 'none';
};
[game, sat].forEach((l) => {
  l.on('tileload', () => {
    if (!ok) {
      ok = true;
      say('');
    }
  });
  l.on('tileerror', () => {
    if (!ok && ++bad > 5)
      say(
        'Карта не завантажилась. Перевір інтернет і відкрий цей файл у звичайному браузері (Chrome, Edge, Firefox).',
      );
  });
});
const clean = (a) =>
  (Array.isArray(a) ? a : [])
    .filter((m) => m && Number.isFinite(m.x) && Number.isFinite(m.y))
    .map((m) => ({
      x: m.x,
      y: m.y,
      name: String(m.name || 'Мітка').slice(0, 60),
      note: String(m.note || '').slice(0, 1000),
      color: COL[m.color] ? m.color : '#e5484d',
      gift: !!m.gift,
      pic: okPic(m.pic),
      ...(m.type && { type: String(m.type).trim().slice(0, 30) }),
    }));
function okPic(p) {
  return typeof p === 'string' && (Object.hasOwn(PHOTOS, p) || /^data:image\/jpeg;base64,[\w+\/=]+$/.test(p))
    ? p
    : '';
}
const src = (m) => PHOTOS[m.pic] || m.pic;
// Мітки зі спільної бази. Поки база не налаштована, показуємо початкові.
let marks = FIREBASE ? [] : clean(GIFTS),
  canEdit = false,
  db = null,
  dirty = false,
  dragging = false;
const PO = { autoPanPaddingTopLeft: [8, innerWidth <= 640 ? 82 : 8], autoPanPaddingBottomRight: [8, 8] };
// Тип мітки задає редактор. Без типу: подарунки окремо, решта в «Інше»
const typeOf = (m) => m.type || (m.gift ? 'Подарунки' : 'Інше');
const allTypes = () => [...new Set(marks.map(typeOf))].sort((a, b) => a.localeCompare(b, 'uk', { numeric: true }));
// Памʼятаємо сховані типи, тож нові типи видно одразу
let off = new Set();
try {
  off = new Set(JSON.parse(localStorage.getItem(KEY + '-off')) || []);
} catch (e) {}
const shown = () => marks.filter((m) => !off.has(typeOf(m)));
function setOff(types) {
  off = new Set(types);
  try {
    localStorage.setItem(KEY + '-off', JSON.stringify([...off]));
  } catch (e) {}
}
let last = '#e5484d',
  lastType = '',
  lastGift = false,
  lay = new Map();
const data = ({ id, ...m }) => m;
const fail = (e) => {
  console.error(e);
  say(
    e.code === 'permission-denied'
      ? 'Немає доступу до редагування. Зміни не збережено.'
      : 'Не вдалося зберегти зміни. Перевір інтернет і спробуй ще раз.',
  );
};
// Після запису база сама надсилає оновлення всім, хто відкрив карту
const save = (m) => {
  const c = db.collection('marks');
  return (m.id ? c.doc(m.id) : c.doc()).set(data(m)).then(() => say(''), fail);
};
const icon = (c, g) =>
  L.divIcon({
    className: 'pin',
    iconSize: [28, 36],
    iconAnchor: [14, 35],
    popupAnchor: [0, -32],
    tooltipAnchor: [0, -34],
    html: `<svg width="28" height="36" viewBox="0 0 28 36"><path d="M14 35C14 35 26 21 26 13A12 12 0 0 0 2 13C2 21 14 35 14 35Z" fill="${c}" stroke="#111" stroke-width="1.5"/>${g ? '<path d="M7.5 9.5h13v3.5h-13zM8.5 14h11v6h-11z" fill="#fff"/><path d="M12.8 9.5h2.4V20h-2.4z" fill="#1c8a45"/><path d="M14 9.5C10 9.5 9.500 5.500 11.500 5.500S14 9.500 14 9.500 14.500 5.500 16.500 5.500 18 9.500 14 9.500Z" fill="none" stroke="#fff" stroke-width="1.500"/>' : '<circle cx="14" cy="13" r="4.5" fill="#111"/>'}</svg>`,
  });
function zoom(u, t) {
  const d = $('zoom');
  d.querySelector('img').src = u;
  d.querySelector('img').alt = t;
  d.showModal();
}
$('zoom').onclick = () => $('zoom').close();
function card(m) {
  const d = document.createElement('div'),
    add = (tag, cls, text) => {
      const e = document.createElement(tag);
      e.className = cls;
      e.textContent = text;
      d.append(e);
      return e;
    };
  d.className = 'card';
  if (m.pic) {
    const b = add('button', 'ph', ''),
      i = document.createElement('img');
    b.setAttribute('aria-label', 'Збільшити фото');
    i.alt = '';
    i.src = src(m);
    b.append(i);
    b.onclick = () => zoom(src(m), m.name);
  }
  add('b', '', m.name);
  if (m.note) add('div', 'note', m.note);
  add('div', 'co', `Координати: ${m.x}, ${m.y}`);
  return d;
}
function form(m, isNew, done) {
  const f = document.createElement('form');
  f.innerHTML = `<button type="button" class="ph" aria-label="Збільшити фото"><img alt=""></button><input name="name" maxlength="60" placeholder="Назва" aria-label="Назва"><textarea name="note" rows="2" maxlength="1000" placeholder="Нотатка" aria-label="Нотатка"></textarea><input name="type" maxlength="30" list="typelist" autocomplete="off" placeholder="Тип, наприклад: Магазини" aria-label="Тип мітки"><div class="cols">${Object.keys(
    COL,
  )
    .map(
      (c) =>
        `<label title="${COL[c]}"><input type="radio" name="color" value="${c}" aria-label="${COL[c]}"><span style="background:${c}"></span></label>`,
    )
    .join(
      '',
    )}</div><button type="button" class="addp"></button><input type="file" name="pf" accept="image/*" hidden><label class="co"><input type="checkbox" name="gift" style="width:auto"> Це подарунок</label><div class="co">Координати: ${m.x}, ${m.y}</div><div class="row"><button class="pri">${isNew ? 'Поставити' : 'Зберегти'}</button>${isNew ? '' : '<button type="button" class="del">Видалити</button>'}</div>`;
  f.elements.name.value = m.name;
  f.elements.note.value = m.note;
  f.elements.color.value = m.color;
  f.elements.type.value = m.type || '';
  f.elements.gift.checked = !!m.gift;
  let sent = false,
    pic = m.pic || '';
  const show = () => {
    const b = f.querySelector('.ph');
    b.hidden = !pic;
    if (pic) b.firstChild.src = src({ pic });
    f.querySelector('.addp').textContent = pic ? 'Змінити фото' : 'Додати фото';
  };
  show();
  f.querySelector('.ph').onclick = () => zoom(src({ pic }), f.elements.name.value);
  f.querySelector('.addp').onclick = () => f.elements.pf.click();
  f.elements.pf.onchange = async (e) => {
    const x = e.target.files[0];
    if (!x) return;
    try {
      const b = await createImageBitmap(x),
        k = Math.min(1, 900 / Math.max(b.width, b.height)),
        c = document.createElement('canvas');
      c.width = Math.round(b.width * k);
      c.height = Math.round(b.height * k);
      c.getContext('2d').drawImage(b, 0, 0, c.width, c.height);
      let u = '';
      for (const q of [0.75, 0.5, 0.3]) if ((u = c.toDataURL('image/jpeg', q)).length <= 900000) break;
      pic = u;
      show();
    } catch (_) {
      say('Не вдалося відкрити це фото. Спробуй PNG або JPG.');
    }
  };
  f.onsubmit = (e) => {
    e.preventDefault();
    if (sent) return;
    sent = true;
    m.name = f.elements.name.value.trim() || 'Мітка';
    m.note = f.elements.note.value.trim();
    m.pic = pic;
    last = m.color = f.elements.color.value;
    lastGift = m.gift = f.elements.gift.checked;
    const t = f.elements.type.value.trim();
    // «магазини» і «Магазини» це один тип
    lastType = t && (allTypes().find((k) => k.toLowerCase() === t.toLowerCase()) || t);
    if (lastType) m.type = lastType;
    else delete m.type;
    // Щойно збережена мітка не має зникнути через фільтр
    if (off.has(typeOf(m))) setOff([...off].filter((k) => k !== typeOf(m)));
    done();
  };
  if (!isNew)
    f.querySelector('.del').onclick = () => {
      if (!confirm(`Видалити мітку «${m.name}» для всіх?`)) return;
      map.closePopup();
      db.collection('marks')
        .doc(m.id)
        .delete()
        .then(() => say(''), fail);
    };
  return f;
}
// Не перемальовуємо, поки людина читає чи редагує мітку або тягне її
function refresh() {
  dirty = dragging || !!map._popup?.isOpen();
  if (!dirty) draw();
}
map.on('popupclose', () => setTimeout(() => dirty && refresh()));
function draw() {
  lay.forEach((l) => l.remove());
  lay.clear();
  const perm = $('names').checked;
  shown().forEach((m) => {
    const k = L.marker(ll(m.x, m.y), { icon: icon(m.color, m.gift), draggable: canEdit, alt: m.name }).addTo(
      map,
    );
    const s = document.createElement('span');
    s.textContent = m.name + (m.note && !perm ? ': ' + m.note : '');
    k.bindTooltip(s, { permanent: perm, direction: 'top' });
    k.bindPopup(
      () =>
        canEdit
          ? form(m, false, () => {
              map.closePopup();
              save(m);
            })
          : card(m),
      PO,
    );
    k.on('dragstart', () => (dragging = true));
    k.on('dragend', () => {
      dragging = false;
      [m.x, m.y] = xy(k.getLatLng());
      save(m).then(refresh);
    });
    lay.set(m, k);
  });
  list();
  types();
}
function types() {
  const all = allTypes(),
    on = all.filter((t) => !off.has(t)).length,
    u = $('types').querySelector('ul'),
    had = u.contains(document.activeElement) && document.activeElement.value;
  $('types').querySelector('summary').textContent = on < all.length ? `Типи: ${on} з ${all.length}` : 'Типи';
  u.textContent = '';
  $('typelist').textContent = '';
  all.forEach((t) => {
    const li = document.createElement('li'),
      l = document.createElement('label'),
      c = document.createElement('input'),
      s = document.createElement('span'),
      n = document.createElement('small');
    c.type = 'checkbox';
    c.value = t;
    c.checked = !off.has(t);
    c.onchange = () => pickTypes(c.checked ? [...off].filter((k) => k !== t) : [...off, t]);
    s.textContent = t;
    n.textContent = marks.filter((m) => typeOf(m) === t).length;
    l.append(c, s, n);
    li.append(l);
    u.append(li);
    if (had === t) c.focus();
    $('typelist').append(new Option(t));
  });
}
function pickTypes(hidden) {
  setOff(hidden);
  map.closePopup();
  draw();
}
$('tall').onclick = () => pickTypes([]);
$('tnone').onclick = () => pickTypes(allTypes());
document.addEventListener('pointerdown', (e) => {
  if (!$('types').contains(e.target)) $('types').open = false;
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') $('types').open = false;
});
function list() {
  const q = $('q').value.trim().toLowerCase(),
    u = $('list');
  u.textContent = '';
  const vis = shown();
  $('n').textContent = marks.length
    ? `(${vis.length < marks.length ? vis.length + ' з ' : ''}${marks.length})`
    : '';
  vis
    .filter((m) => (m.name + ' ' + m.note).toLowerCase().includes(q))
    .forEach((m) => {
      const li = document.createElement('li'),
        b = document.createElement('button'),
        d = document.createElement('span'),
        t = document.createElement('span');
      d.className = 'dot';
      d.style.background = m.color;
      t.textContent = m.name;
      b.append(d, t);
      b.onclick = () => {
        map.setView(ll(m.x, m.y), Math.max(map.getZoom(), 5), { animate: false });
        lay.get(m).openPopup();
      };
      li.append(b);
      u.append(li);
    });
}
map.on('click', (e) => {
  if (!canEdit || !B.contains(e.latlng)) return;
  const [x, y] = xy(e.latlng),
    m = { x, y, name: '', note: '', color: last, gift: lastGift, pic: '', type: lastType };
  const f = form(m, true, () => {
    map.closePopup();
    save(m);
  });
  L.popup(PO).setLatLng(e.latlng).setContent(f).openOn(map);
  f.elements.name.focus({ preventScroll: true });
});
map.on('mousemove', (e) => ($('xy').textContent = xy(e.latlng).join(', ')));
$('q').oninput = list;
$('names').onchange = draw;
$('tog').onclick = () => {
  document.body.classList.toggle('hid');
  map.invalidateSize();
};
$('exp').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(marks.map(data), null, 1)], { type: 'application/json' }));
  a.download = 'mitky.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
// Додає мітки до бази, пропускаючи ті, що вже є
async function addAll(a) {
  const key = (m) => JSON.stringify([m.x, m.y, m.name]),
    have = new Set(marks.map(key)),
    near = new Set(marks.map((m) => m.x + ',' + m.y));
  try {
    await Promise.all(
      a
        .filter((m) => !have.has(key(m)) && !(m.gift && near.has(m.x + ',' + m.y)))
        .map((m) => db.collection('marks').add(m)),
    );
    say('');
    return true;
  } catch (e) {
    fail(e);
  }
}
$('imp').onclick = () => $('file').click();
$('file').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    if (!Array.isArray(j)) throw 0;
    await addAll(clean(j));
  } catch (_) {
    say('Це не файл міток. Вибери файл mitky.json, збережений з цієї карти.');
  }
};
if (innerWidth <= 640) {
  document.body.classList.add('hid');
  map.invalidateSize();
  map.fitBounds(B);
}
draw();
