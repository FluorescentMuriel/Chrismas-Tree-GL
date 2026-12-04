const PAGE_SIZE = 24;
const HOUR = 3600000;
const colors = new Set(['cyan', 'blue', 'white', 'red', 'gold', 'purple']);
const shapes = new Set(['ball', 'gift', 'gem', 'spark']);

function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function rateKey(request, env, now) {
  const address = request.headers.get('cf-connecting-ip') || 'unknown';
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw', encoder.encode(env.TREE_RATE_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const bytes = await crypto.subtle.sign(
    'HMAC', key, encoder.encode(Math.floor(now / (HOUR * 24)) + ':' + address)
  );
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function readWishes(url, env) {
  const requestedPage = Number(url.searchParams.get('page') || 1);
  const safePage = Number.isSafeInteger(requestedPage) ? Math.min(1000000, Math.max(1, requestedPage)) : 1;
  const list = env.DB.prepare(
    'SELECT id, name, wish, color, shape FROM wishes WHERE hidden = 0 ORDER BY slot DESC LIMIT ? OFFSET ?'
  );
  const [count, requestedRows] = await env.DB.batch([
    env.DB.prepare('SELECT COUNT(*) AS total FROM wishes WHERE hidden = 0'),
    list.bind(PAGE_SIZE, (safePage - 1) * PAGE_SIZE),
  ]);
  const total = count.results[0].total;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(pages, safePage);
  const rows = page === safePage ? requestedRows : await list.bind(PAGE_SIZE, (page - 1) * PAGE_SIZE).all();
  return json({ wishes: rows.results, total, page, pages });
}

function validId(value) {
  return typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);
}

async function addWish(request, env) {
  if (!env.TREE_RATE_SECRET) return json({ error: 'The tree is temporarily unavailable.' }, 503);
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    return json({ error: 'Please send a wish from the page.' }, 415);
  }
  const reader = request.body?.getReader();
  if (!reader) return json({ error: 'Please enter a wish.' }, 400);
  const decoder = new TextDecoder();
  let bytes = 0;
  let raw = '';
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    bytes += chunk.value.byteLength;
    if (bytes > 2048) {
      await reader.cancel();
      return json({ error: 'That wish is too long.' }, 413);
    }
    raw += decoder.decode(chunk.value, { stream: true });
  }
  raw += decoder.decode();
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return json({ error: 'Could not read that wish.' }, 400);
  }
  const name = (typeof data?.name === 'string' && data.name.trim()) || 'Anonymous';
  const wish = typeof data?.wish === 'string' ? data.wish.trim() : '';
  const color = data?.color;
  const shape = data?.shape ?? 'gem';
  if (!validId(data?.id) || !name || name.length > 30 || !wish || wish.length > 180 || !colors.has(color) || !shapes.has(shape)) {
    return json({ error: 'Enter a display name and a wish of up to 180 characters.' }, 400);
  }

  const now = Date.now();
  const sender = await rateKey(request, env, now);
  const result = await env.DB.prepare(
    'INSERT INTO wishes (id, name, wish, color, shape, created_at, rate_key) ' +
    'SELECT ?, ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM wishes WHERE rate_key = ? AND created_at >= ?) < 6 ' +
    'ON CONFLICT(id) DO NOTHING'
  ).bind(data.id, name, wish, color, shape, now, sender, sender, now - HOUR).run();
  if (result.meta.changes) return json({ id: data.id }, 201);
  const existing = await env.DB.prepare(
    'SELECT name, wish, color, shape, hidden FROM wishes WHERE id = ?'
  ).bind(data.id).first();
  if (existing && !existing.hidden && existing.name === name && existing.wish === wish && existing.color === color && existing.shape === shape) {
    return json({ id: data.id });
  }
  return json({ error: 'You’ve reached the wish limit. Try again in an hour.' }, 429);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/wishes') return json({ error: 'Not found.' }, 404);
    const origin = request.headers.get('Origin');
    const allowed = Boolean(env.TREE_PAGE_ORIGIN && origin === env.TREE_PAGE_ORIGIN);
    if ((origin && !allowed) || (request.method !== 'GET' && !allowed)) {
      return json({ error: 'Use the published tree to access this API.' }, 403);
    }
    const headers = {
      'Vary': 'Origin',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };
    if (allowed) headers['Access-Control-Allow-Origin'] = origin;
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });

    let response;
    try {
      if (request.method === 'GET') response = await readWishes(url, env);
      else if (request.method === 'POST') response = await addWish(request, env);
      else response = json({ error: 'Method not allowed.' }, 405);
    } catch (error) {
      console.error('Tree API failed', error.message);
      response = json({ error: 'The tree is temporarily unavailable.' }, 503);
    }
    for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
    return response;
  },
};
