import { getStore } from '@netlify/blobs';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

export default async (request, context) => {
  if (request.method === 'OPTIONS') return new Response('', { status: 204, headers: CORS });

  const store = getStore({ name: 'session', context });
  let entries = [];
  try {
    const raw = await store.get('entries');
    if (raw) entries = JSON.parse(raw);
  } catch {}

  return new Response(JSON.stringify(entries), {
    status: 200,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
};
