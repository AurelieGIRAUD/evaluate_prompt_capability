const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: CORS, body: '' };
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers: CORS, body: JSON.stringify({ error: 'Method not allowed' }) };

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return { statusCode: 500, headers: CORS, body: JSON.stringify({ error: 'ANTHROPIC_API_KEY not configured' }) };

  let mission;
  try {
    ({ mission } = JSON.parse(event.body));
  } catch {
    return { statusCode: 400, headers: { ...CORS, 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'Invalid JSON' }) };
  }

  const systemPrompt = `You are a prompt engineering expert who writes exemplary prompts following the JYSK 5-part framework (Goal, Context, Constraints, Output Format, Verification). Write a single ideal prompt that would score 10/10 on all five criteria. The prompt should be realistic and specific — something a skilled JYSK employee would actually write. Return ONLY the prompt text, no explanation, no preamble, no markdown formatting.`;

  const userMsg = `Write an ideal 10/10 prompt for this mission: "${mission}"`;

  let response;
  try {
    response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 1024,
        system: systemPrompt,
        messages: [{ role: 'user', content: userMsg }],
      }),
    });
  } catch (err) {
    return { statusCode: 502, headers: { ...CORS, 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'Network error: ' + err.message }) };
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    return { statusCode: 502, headers: { ...CORS, 'Content-Type': 'application/json' }, body: JSON.stringify({ error: `Anthropic API error ${response.status}`, detail: text }) };
  }

  const data = await response.json();
  const prompt = data?.content?.[0]?.text ?? '';

  return {
    statusCode: 200,
    headers: { ...CORS, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt }),
  };
};
