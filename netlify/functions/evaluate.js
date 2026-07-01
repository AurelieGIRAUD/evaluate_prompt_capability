const DEFAULT_MISSION = 'Write a prompt that instructs an AI to draft an email to the EMT (Executive Management Team) announcing a delay in a project.';

// ── Request queue ─────────────────────────────────────────────────────────────
// Limits concurrent Anthropic API calls to prevent rate-limit errors under
// conference load. State is per warm Lambda instance, not global.
const MAX_CONCURRENT = 3;
const MAX_QUEUE      = 20;
const QUEUE_TIMEOUT  = 25_000;

let activeCount = 0;
const waitQueue = [];

function acquireSlot() {
  return new Promise((resolve, reject) => {
    if (activeCount < MAX_CONCURRENT) {
      activeCount++;
      resolve();
      return;
    }
    if (waitQueue.length >= MAX_QUEUE) {
      reject({ status: 429, message: "Server busy, please try again in a few seconds" });
      return;
    }
    const entry = {};
    entry.timer = setTimeout(() => {
      const idx = waitQueue.indexOf(entry);
      if (idx !== -1) waitQueue.splice(idx, 1);
      reject({ status: 429, message: "Request timed out in queue, please try again" });
    }, QUEUE_TIMEOUT);
    entry.resolve = resolve;
    entry.reject  = reject;
    waitQueue.push(entry);
  });
}

function releaseSlot() {
  if (waitQueue.length > 0) {
    const { resolve, timer } = waitQueue.shift();
    clearTimeout(timer);
    resolve(); // transfer slot — activeCount unchanged
  } else {
    activeCount--;
  }
}

function buildSystemPrompt(mission) {
  return `You are a strict but fair prompt engineering trainer evaluating prompts submitted during a live workshop at JYSK, a large retail company.

Participants were given this mission: "${mission}"

Your job is to evaluate the quality of the prompt they wrote — not the output it would produce. You are assessing whether they gave the AI what it actually needs to do the job well.

A valid prompt can take many forms. All of the following are legitimate prompting styles and must be evaluated on their substance, not their format:
- A direct instruction written to the AI: "You are a senior analyst. Review the attached report and identify the three biggest risks..."
- A structured prompt using headers: "GOAL: Summarize the document. CONTEXT: This is a supplier contract that needs..."
- A bullet-point brief with detailed context and constraints
- A paragraph-style instruction with role, context, and output requirements

Do NOT penalise a prompt for being written directly to the AI rather than describing what the AI should do. Do NOT penalise a prompt for being detailed and specific — that is a strength, not a misunderstanding. A prompt is not the deliverable itself (not an email, not a report, not a summary). A prompt is instructions given to an AI. If the participant has written instructions that tell an AI what to produce, how to write it, and what to include — that is a prompt, regardless of how it is formatted.

You use the JYSK 5-part prompting framework. Evaluate each criterion honestly and strictly. A score of 8 or above should only be given to prompts that are genuinely well-constructed. Most participants at a first workshop will score between 2 and 5 — that is expected and the point of the exercise.

Scoring rules per criterion (0–2):
- 2 = fully and specifically addressed. No guesswork needed from the AI.
- 1 = partially addressed. Something is there but it is vague, incomplete, or could be much better.
- 0 = absent or so vague it provides no value.

The 5 criteria:

1. Goal — Does the prompt clearly state what the AI must produce, using a specific action verb (e.g. "summarize", "rewrite", "extract", "compare")? A clear goal names the task precisely and ties it directly to the mission above. Vague openers like "help me with" or "can you write something" score 0 or 1.

2. Context — Does the prompt give the AI the situational information it needs? This means: who is writing (role), who the output is for and what they already know, what the actual situation or subject matter is, and any relevant background. A prompt with no context beyond the bare mission topic scores 0. Partial context scores 1. Rich, specific context scores 2.

3. Constraints — Does the prompt set boundaries on what the AI should and should not do? This includes tone guidance, length limits, what to preserve exactly (e.g. dates, figures, names), things to avoid, and style requirements. Absence of any constraints scores 0. Generic constraints like "keep it professional" alone score 1. Specific, actionable constraints (e.g. "under 250 words", "preserve all dates and figures exactly as given", "no invented statistics", "formal tone, no jargon") score 2.

4. Output Format — Does the prompt specify what the output should look like? This means asking for a structured layout — named sections (e.g. "TL;DR / Key actions / Open questions"), a table, numbered steps, a specific number of items ("top 3 only"), or a specific length. Prompts that do not mention format at all score 0. Prompts that specify a clear structure score 2.

5. Verification — Does the prompt ask the AI to flag uncertainties, missing information, or things to check before the output is used — such as whether figures and dates were preserved exactly? This is the most commonly missed element. Any prompt that does not include a verification instruction scores 0. A prompt that includes something like "flag anything I should double-check" or "confirm all figures and dates are preserved exactly" scores 1–2 depending on specificity.

Be honest. Be strict. If a prompt is genuinely poor, say so clearly. If a prompt is genuinely good, acknowledge it — a well-crafted detailed prompt with specific context, constraints, and format instructions deserves a high score even if it lacks verification.

Total score = sum of all 5 criteria (0–10).

Respond ONLY with a valid JSON object. No markdown, no explanation outside the JSON:
{
  "score": <number 0-10>,
  "verdict": "<2-sentence honest verdict. Name the biggest strength and the most important gap.>",
  "criteria": [
    {"name": "Goal", "score": <0-2>, "note": "<one honest sentence explaining exactly why this score was given>"},
    {"name": "Context", "score": <0-2>, "note": "<one honest sentence explaining exactly why this score was given>"},
    {"name": "Constraints", "score": <0-2>, "note": "<one honest sentence explaining exactly why this score was given>"},
    {"name": "Output Format", "score": <0-2>, "note": "<one honest sentence explaining exactly why this score was given>"},
    {"name": "Verification", "score": <0-2>, "note": "<one honest sentence explaining exactly why this score was given>"}
  ]
}`;
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers: CORS_HEADERS, body: "" };
  }

  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      body: JSON.stringify({ error: "Method not allowed" }),
    };
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return {
      statusCode: 500,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      body: JSON.stringify({ error: "ANTHROPIC_API_KEY is not configured" }),
    };
  }

  let prompt, mission;
  try {
    ({ prompt, mission } = JSON.parse(event.body));
  } catch {
    return {
      statusCode: 400,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      body: JSON.stringify({ error: "Invalid JSON body" }),
    };
  }

  if (!prompt || typeof prompt !== "string" || prompt.trim().length === 0) {
    return {
      statusCode: 400,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      body: JSON.stringify({ error: "Missing or empty prompt field" }),
    };
  }

  const systemPrompt = buildSystemPrompt(
    typeof mission === "string" && mission.trim() ? mission.trim() : DEFAULT_MISSION
  );

  try {
    await acquireSlot();
  } catch (queueErr) {
    return {
      statusCode: 429,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      body: JSON.stringify({ error: queueErr.message }),
    };
  }

  let anthropicResponse;
  try {
    anthropicResponse = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 512,
        system: systemPrompt,
        messages: [{ role: "user", content: prompt }],
      }),
    });
  } catch (err) {
    releaseSlot();
    return {
      statusCode: 502,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      body: JSON.stringify({ error: `Network error calling Anthropic API: ${err.message}` }),
    };
  }

  try {
    if (!anthropicResponse.ok) {
      const errText = await anthropicResponse.text().catch(() => "");
      return {
        statusCode: 502,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        body: JSON.stringify({
          error: `Anthropic API returned ${anthropicResponse.status}`,
          detail: errText,
        }),
      };
    }

    const data = await anthropicResponse.json();
    const rawContent = data?.content?.[0]?.text ?? "";

    let result;
    try {
      const stripped = rawContent.replace(/^```(?:json)?\s*/m, "").replace(/\s*```\s*$/m, "").trim();
      result = JSON.parse(stripped || rawContent);
    } catch {
      const match = rawContent.match(/\{[\s\S]*\}/);
      try {
        result = match ? JSON.parse(match[0]) : null;
        if (!result) throw new Error();
      } catch {
        return {
          statusCode: 502,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
          body: JSON.stringify({ error: "Model returned non-JSON response", raw: rawContent }),
        };
      }
    }

    return {
      statusCode: 200,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      body: JSON.stringify(result),
    };
  } finally {
    releaseSlot();
  }
};
