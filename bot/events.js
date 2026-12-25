// Розклад івентів за київським часом.
// random: true означає, що івент стартує у випадкову хвилину цієї години, точний початок невідомий.
const hours = (from, step) => Array.from({ length: Math.ceil((24 - from) / step) }, (_, i) => from + i * step);
const at = (list, minute) => list.map((h) => `${String(h).padStart(2, '0')}:${String(minute).padStart(2, '0')}`);
const ALL = hours(0, 1),
  ODD = hours(1, 2),
  EVEN = hours(0, 2);

export const EVENTS = [
  { id: 'case', name: '💼 Утримання кейсу', times: at(hours(1, 4), 40), start: true },
  { id: 'van', name: '🚚 Утримання фургону', times: at([12, 15, 18, 21], 5), start: true },
  { id: 'ufo', name: '🛸 Пошук уламків НЛО', times: at([12, 17, 22], 15), start: true },
  { id: 'graffiti', name: '🎨 Війна за графіті', times: at([15, 21], 30), start: true },
  { id: 'drift', name: '🏎 Дріфт змагання', times: at(ODD, 0), random: true },
  { id: 'skate', name: '🛹 Змагання на скейті', times: at(EVEN, 0), random: true },
  { id: 'airdrop', name: '📦 Війна за аірдроп', times: at(ODD, 0), random: true },
  { id: 'dm', name: '🔫 DM зона', times: at(hours(1, 1), 0), random: true },
  { id: 'gungame', name: '🎯 Гангейм', times: at(ODD, 20) },
  { id: 'trash', name: '🗑 Цінний смітник', times: at(ODD, 30) },
  { id: 'lottery', name: '🎟 Лотерея', times: at(ALL, 0) },
  { id: 'race', name: '🏁 Перегони', times: at(ALL, 2) },
  { id: 'restart', name: '🔄 Рестарт сервера', times: ['05:15'] },
];

const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Kiev',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
export const kyivTime = (ms) => clock.format(ms);
export const startingAt = (time) => EVENTS.filter((e) => e.times.includes(time));
export const message = (e, time) =>
  e.random
    ? `🟡 ${e.name}: старт у випадкову хвилину з ${time} до ${time.slice(0, 2)}:59`
    : `🟢 ${e.name}: почалося!`;
