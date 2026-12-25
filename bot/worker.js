import { EVENTS, kyivTime, message, startingAt } from './events.js';

// На безкоштовному тарифі Cloudflare один запуск може надіслати до 50 запитів, тому є межа.
// Група рахується як один чат, скільки б людей у ній не було.
const MAX_CHATS = 45;

const tg = async (env, method, body) => {
  const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return r.json();
};
// Секрет для вебхука робимо з токена, щоб не зберігати ще один пароль
const secret = async (env) => {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('webhook:' + env.BOT_TOKEN));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
};
const sql = (env, q, ...args) => env.DB.prepare(q).bind(...args);

const chosen = async (env, chat) =>
  new Set((await sql(env, 'SELECT event FROM subs WHERE chat = ?', chat).all()).results.map((r) => r.event));
const keyboard = (on) => ({
  inline_keyboard: [
    ...EVENTS.map((e) => [{ text: `${on.has(e.id) ? '✅' : '⬜️'} ${e.name}`, callback_data: e.id }]),
    [
      { text: 'Увімкнути всі', callback_data: '*all' },
      { text: 'Вимкнути всі', callback_data: '*none' },
    ],
  ],
});
const forget = (env, chat) =>
  env.DB.batch([sql(env, 'DELETE FROM subs WHERE chat = ?', chat), sql(env, 'DELETE FROM chats WHERE id = ?', chat)]);

async function menu(env, chat) {
  const known = await sql(env, 'SELECT id FROM chats WHERE id = ?', chat).first();
  if (!known) {
    const { n } = await sql(env, 'SELECT COUNT(*) AS n FROM chats').first();
    if (n >= MAX_CHATS)
      return tg(env, 'sendMessage', { chat_id: chat, text: 'Вільних місць поки немає. Напиши власнику бота.' });
    await env.DB.batch([
      sql(env, 'INSERT OR IGNORE INTO chats (id) VALUES (?)', chat),
      ...EVENTS.filter((e) => e.start).map((e) =>
        sql(env, 'INSERT OR IGNORE INTO subs (chat, event) VALUES (?, ?)', chat, e.id),
      ),
    ]);
  }
  return tg(env, 'sendMessage', {
    chat_id: chat,
    text:
      'Вибери івенти, і я напишу, щойно вони почнуться.\n\n' +
      'Дріфт, скейт, аірдроп і DM зона стартують у випадкову хвилину, тому про них я пишу на початку години.\n\n' +
      '/events – змінити вибір\n/stop – вимкнути все',
    reply_markup: keyboard(await chosen(env, chat)),
  });
}

// У групі налаштування змінюють лише адміни
async function allowed(env, chat, user) {
  if (chat.type === 'private') return true;
  const r = await tg(env, 'getChatMember', { chat_id: chat.id, user_id: user.id });
  return ['creator', 'administrator'].includes(r.result?.status);
}

async function update(env, u) {
  const q = u.callback_query;
  if (q?.message) {
    const { chat, message_id } = q.message;
    if (!(await allowed(env, chat, q.from)))
      return tg(env, 'answerCallbackQuery', { callback_query_id: q.id, text: 'Це можуть змінювати лише адміни групи.' });
    if (!(await sql(env, 'SELECT id FROM chats WHERE id = ?', chat.id).first()))
      return tg(env, 'answerCallbackQuery', { callback_query_id: q.id, text: 'Спершу надішли /start' });
    const add = (id) => sql(env, 'INSERT OR IGNORE INTO subs (chat, event) VALUES (?, ?)', chat.id, id);
    if (q.data === '*all') await env.DB.batch(EVENTS.map((e) => add(e.id)));
    else if (q.data === '*none') await sql(env, 'DELETE FROM subs WHERE chat = ?', chat.id).run();
    else if (EVENTS.some((e) => e.id === q.data)) {
      const del = await sql(env, 'DELETE FROM subs WHERE chat = ? AND event = ?', chat.id, q.data).run();
      if (!del.meta.changes) await add(q.data).run();
    }
    await tg(env, 'editMessageReplyMarkup', {
      chat_id: chat.id,
      message_id,
      reply_markup: keyboard(await chosen(env, chat.id)),
    });
    return tg(env, 'answerCallbackQuery', { callback_query_id: q.id });
  }
  const m = u.message,
    cmd = m?.text?.match(/^\/(start|events|stop)(?:@\w+)?(?:\s|$)/)?.[1];
  if (!cmd || !m.from || !(await allowed(env, m.chat, m.from))) return;
  if (cmd !== 'stop') return menu(env, m.chat.id);
  await forget(env, m.chat.id);
  return tg(env, 'sendMessage', { chat_id: m.chat.id, text: 'Сповіщення вимкнено. Повернути: /start' });
}

// Кілька івентів в одну хвилину приходять одним повідомленням
async function notify(env, ms) {
  const time = kyivTime(ms),
    now = startingAt(time);
  if (!now.length) return;
  const { results } = await sql(
    env,
    `SELECT chat, event FROM subs WHERE event IN (${now.map(() => '?').join()})`,
    ...now.map((e) => e.id),
  ).all();
  const chats = new Map();
  results.forEach((r) => chats.set(r.chat, (chats.get(r.chat) || new Set()).add(r.event)));
  await Promise.all(
    [...chats].map(async ([chat, ids]) => {
      try {
        const r = await tg(env, 'sendMessage', {
          chat_id: chat,
          text: now
            .filter((e) => ids.has(e.id))
            .map((e) => message(e, time))
            .join('\n'),
        });
        // Людина заблокувала бота або групу видалено
        if (r.error_code === 403) await forget(env, chat);
        else if (!r.ok) console.error('Telegram', r.error_code, r.description);
      } catch (e) {
        console.error('Не надіслано', e.message);
      }
    }),
  );
}

export default {
  async fetch(req, env) {
    const { pathname, origin } = new URL(req.url);
    if (pathname === '/setup') {
      await env.DB.batch([
        env.DB.prepare('CREATE TABLE IF NOT EXISTS chats (id INTEGER PRIMARY KEY)'),
        env.DB.prepare('CREATE TABLE IF NOT EXISTS subs (chat INTEGER, event TEXT, PRIMARY KEY (chat, event))'),
      ]);
      const hook = await tg(env, 'setWebhook', {
        url: origin + '/telegram',
        secret_token: await secret(env),
        allowed_updates: ['message', 'callback_query'],
      });
      await tg(env, 'setMyCommands', {
        commands: [
          { command: 'events', description: 'Вибрати івенти' },
          { command: 'stop', description: 'Вимкнути сповіщення' },
        ],
      });
      return new Response(hook.ok ? 'Бот готовий. Напиши йому /start' : 'Помилка: перевір токен бота');
    }
    if (pathname === '/telegram' && req.method === 'POST') {
      if (req.headers.get('x-telegram-bot-api-secret-token') !== (await secret(env)))
        return new Response('Ні', { status: 403 });
      try {
        await update(env, await req.json());
      } catch (e) {
        console.error(e.message);
      }
      return new Response('ok');
    }
    return new Response('Не знайдено', { status: 404 });
  },
  scheduled: (event, env) => notify(env, event.scheduledTime),
};
