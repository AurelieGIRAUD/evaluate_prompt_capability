import { getStore } from '@netlify/blobs';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export default async (request, context) => {
  if (request.method === 'OPTIONS') return new Response('', { status: 204, headers: CORS });
  if (request.method !== 'POST') return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: CORS });

  let score, prompt;
  try {
    ({ score, prompt } = await request.json());
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON' }), { status: 400, headers: { ...CORS, 'Content-Type': 'application/json' } });
  }

  const store = getStore({ name: 'session', context });
  let entries = [];
  try {
    const raw = await store.get('entries');
    if (raw) entries = JSON.parse(raw);
  } catch {}

  entries.push({ score: Number(score) || 0, prompt, submittedAt: Date.now() });

  try {
    await store.set('entries', JSON.stringify(entries));
  } catch (err) {
    return new Response(JSON.stringify({ error: 'Failed to save score: ' + err.message }), { status: 500, headers: { ...CORS, 'Content-Type': 'application/json' } });
  }

  return new Response(JSON.stringify(entries), {
    status: 200,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
};
