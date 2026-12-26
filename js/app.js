const KEY = 'quant-map-marks',
  Z = 7,
  W = 16128,
  H = 24320;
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
  // Плитки є до рівня 7. На екранах з високою щільністю беремо на рівень чіткіші
  maxNativeZoom: hd ? 6 : 7,
  minZoom: 1,
  maxZoom: 7,
  noWrap: true,
};
const game = L.tileLayer('img/map/road/{z}/{x}/{y}.webp', opt).addTo(map),
  sat = L.tileLayer('img/map/satellite/{z}/{x}/{y}.webp', opt);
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
const PO = {
  autoPanPaddingTopLeft: [8, innerWidth <= 640 ? 82 : 8],
  autoPanPaddingBottomRight: [8, 8],
  // Висока форма на низькому екрані прокручується, а не ховається за край
  get maxHeight() {
    return Math.max(180, innerHeight - (innerWidth <= 640 ? 130 : 60));
  },
};
// Тип мітки задає редактор. Без типу: маєток упізнаємо за назвою, подарунки окремо, решта в «Інше»
const HOME = 'Маєток';
const typeOf = (m) => m.type || (/^маєток/i.test(m.name) ? HOME : m.gift ? 'Подарунки' : 'Інше');
// Мітки з бази разом із готовими локаціями з places.js
const all = () => [...marks, ...PLACES];
const allTypes = () => [...new Set(all().map(typeOf))].sort((a, b) => a.localeCompare(b, 'uk', { numeric: true }));
// При вході на сайт увімкнено лише маєток. Вибір живе, поки відкрита вкладка: оновлення сторінки його не скидає
let on = new Set([HOME]);
try {
  on = new Set(JSON.parse(sessionStorage.getItem(KEY + '-on')) || [HOME]);
} catch (e) {}
const shown = () => all().filter((m) => on.has(typeOf(m)));
function setOn(types) {
  on = new Set(types);
  try {
    sessionStorage.setItem(KEY + '-on', JSON.stringify([...on]));
  } catch (e) {}
}
map.createPane('places').style.cssText = 'z-index:590;pointer-events:none';
const places = new PlaceLayer().addTo(map);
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
// Маєток: більший значок із будинком і золотим сяйвом
const homeIcon = (c) =>
  L.divIcon({
    className: 'pin home',
    iconSize: [46, 58],
    iconAnchor: [23, 57],
    popupAnchor: [0, -54],
    tooltipAnchor: [0, -56],
    html: `<svg width="46" height="58" viewBox="0 0 46 58"><path d="M23 56C23 56 43 35 43 22A20 20 0 0 0 3 22C3 35 23 56 23 56Z" fill="${c}" stroke="#ffc94d" stroke-width="3"/><circle cx="23" cy="22" r="15.5" fill="#1b2326" stroke="#ffc94d"/><g fill="#ffc94d"><path d="M23 9.500 36 17.500H10Z"/><path d="M12 19h22v2H12zM13 22h3v7h-3zM18 22h2.500v7H18zM25.500 22H28v7h-2.500zM30 22h3v7h-3zM11 30h24v2.500H11z"/></g><circle cx="23" cy="14.700" r="1.500" fill="#1b2326"/><path d="M21.500 29v-4a1.500 1.500 0 0 1 3 0v4z" fill="#fff"/></svg>`,
  });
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
    setOn([...on, typeOf(m)]);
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
// Локації на полотні не мають власних елементів, тому підказку й картку відкриваємо самі
const tip = L.tooltip({ direction: 'top', offset: [0, -16] }),
  hover = matchMedia('(hover: hover)');
function openPlace(m) {
  tip.remove();
  L.popup({ ...PO, offset: [0, -7] })
    .setLatLng(ll(m.x, m.y))
    .setContent(card(m))
    .openOn(map);
}
const placeAt = (e) => places.find(e.layerPoint, matchMedia('(pointer: coarse)').matches ? 22 : 16);
let over = null;
function setOver(m) {
  if (m === over) return;
  over = m;
  $('map').classList.toggle('hit', !!m);
  tip.remove();
  if (!m || places.labels) return;
  const s = document.createElement('span');
  s.textContent = m.name + (m.note ? ': ' + m.note : '');
  tip.setLatLng(ll(m.x, m.y)).setContent(s).addTo(map);
}
map.on('mousemove', (e) => {
  if (!hover.matches || map.dragging.moving()) return;
  const own = e.originalEvent.target.closest?.('.leaflet-marker-icon, .leaflet-popup, .leaflet-control');
  setOver(own ? null : placeAt(e));
});
map.on('mouseout zoomstart', () => setOver(null));
// Поки карта рухається, фон завмирає і не забирає в неї кадри
map.on('movestart', () => (spaceHold = true));
map.on('moveend', () => (spaceHold = false));
function draw() {
  lay.forEach((l) => l.remove());
  lay.clear();
  const perm = $('names').checked;
  const vis = shown();
  tip.remove();
  places.setItems(
    vis.filter((m) => m.fixed),
    perm,
  );
  vis.forEach((m) => {
    if (m.fixed) return;
    const home = typeOf(m) === HOME;
    const k = L.marker(ll(m.x, m.y), {
      icon: home ? homeIcon(m.color) : icon(m.color, m.gift),
      zIndexOffset: home ? 1000 : 500,
      draggable: canEdit,
      alt: m.name,
    }).addTo(map);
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
  const names = allTypes(),
    num = names.filter((t) => on.has(t)).length,
    u = $('types').querySelector('ul'),
    had = u.contains(document.activeElement) && document.activeElement.value,
    top = u.scrollTop,
    count = {},
    groups = new Map();
  all().forEach((m) => (count[typeOf(m)] = (count[typeOf(m)] || 0) + 1));
  // Спершу типи наших міток, далі розділи готових локацій
  const ready = new Map(PLACE_TYPES.map(([s, t, i]) => [t, { s, i }]));
  [...names.filter((t) => !ready.has(t)), ...ready.keys()].forEach((t) => {
    const s = ready.get(t)?.s || 'Наші мітки';
    groups.set(s, [...(groups.get(s) || []), t]);
  });
  $('types').querySelector('summary').textContent = num < names.length ? `Типи: ${num} з ${names.length}` : 'Типи';
  u.textContent = '';
  $('typelist').textContent = '';
  const row = (value, text, checked, change) => {
    const li = document.createElement('li'),
      l = document.createElement('label'),
      c = document.createElement('input'),
      s = document.createElement('span'),
      n = document.createElement('small');
    c.type = 'checkbox';
    c.value = value;
    c.checked = checked;
    c.onchange = () => change(c.checked);
    s.textContent = text;
    l.append(c, s, n);
    li.append(l);
    u.append(li);
    if (had === value) c.focus({ preventScroll: true });
    return { li, c, s, n };
  };
  groups.forEach((list, name) => {
    const some = list.filter((t) => on.has(t)).length,
      head = row('розділ:' + name, name, some === list.length, (yes) =>
        pickTypes(yes ? [...on, ...list] : [...on].filter((k) => !list.includes(k))),
      );
    head.li.className = 'sec';
    head.c.indeterminate = some > 0 && some < list.length;
    list.forEach((t) => {
      const r = row(t, t, on.has(t), (yes) => pickTypes(yes ? [...on, t] : [...on].filter((k) => k !== t)));
      r.n.textContent = count[t];
      if (ready.has(t)) r.s.before(img(ready.get(t).i));
      $('typelist').append(new Option(t));
    });
  });
  u.scrollTop = top;
}
function img(u) {
  const i = document.createElement('img');
  i.className = 'ic';
  i.alt = '';
  i.src = u;
  return i;
}
function pickTypes(types) {
  setOn(types);
  map.closePopup();
  draw();
}
$('tall').onclick = () => pickTypes(allTypes());
$('tnone').onclick = () => pickTypes([]);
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
  const vis = shown(),
    total = all().length;
  $('n').textContent = `(${vis.length < total ? vis.length + ' з ' : ''}${total})`;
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
      b.append(m.fixed ? img(m.icon) : d, t);
      b.onclick = () => {
        // На телефоні список закриває карту, тому ховаємо його
        if (innerWidth <= 640) document.body.classList.add('hid');
        map.setView(ll(m.x, m.y), Math.max(map.getZoom(), 5), { animate: false });
        if (m.fixed) openPlace(m);
        else lay.get(m).openPopup();
      };
      li.append(b);
      u.append(li);
    });
  if (vis.length < total) {
    const li = document.createElement('li'),
      b = document.createElement('button');
    b.className = 'more';
    b.textContent = `Сховано міток: ${total - vis.length}. Вибрати типи`;
    b.onclick = () => {
      if (innerWidth <= 640) document.body.classList.add('hid');
      $('types').open = true;
    };
    li.append(b);
    u.append(li);
  }
}
map.on('click', (e) => {
  const place = placeAt(e);
  if (place) return openPlace(place);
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
// Прибирає старі подарунки й ставить нові одним записом: або все вдалося, або нічого не змінилося
async function replaceGifts(a) {
  const c = db.collection('marks'),
    b = db.batch();
  marks.filter((m) => m.gift).forEach((m) => b.delete(c.doc(m.id)));
  a.forEach((m) => b.set(c.doc(), m));
  try {
    await b.commit();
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
    const a = clean(j),
      gifts = a.filter((m) => m.gift),
      old = marks.filter((m) => m.gift).length;
    if (
      gifts.length &&
      old &&
      confirm(
        `Замінити подарунки на карті?\n\nOK: прибрати старі (${old}) і поставити нові (${gifts.length}).\nСкасувати: лише додати нові, старі залишаться.`,
      )
    ) {
      if (await replaceGifts(gifts)) await addAll(a.filter((m) => !m.gift));
    } else await addAll(a);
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
