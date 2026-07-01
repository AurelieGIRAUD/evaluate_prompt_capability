# Prompt Challenge

A small web app for practicing and grading prompt-writing skills. A participant picks a mission, writes a prompt for it, and an AI grader scores the prompt (not its output) against a 5-part framework. A presenter-only Display Screen shows everyone's scores live.

There is no build step and no framework — it's a single static `index.html` (HTML/CSS/JS in one file) backed by a handful of Netlify serverless functions.

## How it works

- **Grading is an LLM, not an algorithm.** `netlify/functions/evaluate.js` sends the participant's raw prompt text to Claude with a system prompt that defines the JYSK 5-part framework (Goal, Context, Constraints, Output Format, Verification) and asks it to grade each 0–2. The "scoring rubric" is that system prompt — there's no separate scoring logic.
- **Missions are a fixed client-side list**, not server config. See the `MISSIONS` array in `index.html`. A participant can cycle through them with the "Switch to another mission" button; this is local to their browser, not shared.
- **Scores are shared via Netlify Blobs.** `submit-score.mjs` appends `{score, prompt, submittedAt}` to a blob store named `session` under the key `entries`; `get-scores.mjs` reads it back; `reset-session.mjs` clears it. The Display Screen polls `get-scores` every 3s while it's open.
- **Presenter mode** unlocks the Display Screen, a Configuration tab, and the Training tab. It's gated by a URL parameter, not a login: append `?presenter=jysk` to the URL. The secret (`jysk`) is the `PRESENTER_KEY` constant near the top of the `<script>` block in `index.html` — change it there if needed. There is no server-side enforcement of this; it only hides/shows UI.

## Project layout

```
index.html                        Entire front end: markup, styles, and JS in one file
netlify/functions/
  evaluate.js                     Grades a submitted prompt via the Anthropic API
  ideal-prompt.js                 Generates an example 10/10 prompt for the current mission
  submit-score.mjs                Appends a score to the shared session (Netlify Blobs)
  get-scores.mjs                  Reads all scores for the current session
  reset-session.mjs               Clears all scores (presenter "Reset session" button)
netlify.toml                      Netlify build/redirect/security-header config
tests/load_test.py                Load-tests the evaluate function (see tests/README.md)
```

## Local development

Requires the [Netlify CLI](https://docs.netlify.com/cli/get-started/) (`npm install -g netlify-cli`).

```bash
npm install
netlify dev
```

`netlify dev` serves `index.html` statically and runs the functions in `netlify/functions/` locally, so both the front end and the API calls work the same as in production.

## Environment variables

Set these in the Netlify project's environment variables (Site settings → Environment variables), or in a local `.env` file for `netlify dev`:

| Variable | Required by | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | `evaluate.js`, `ideal-prompt.js` | Calls the Anthropic API (`claude-haiku-4-5-20251001`) to grade prompts and generate example prompts. Without it, both functions return a 500. |

Netlify Blobs (used for score storage) needs no separate credentials — it's provisioned automatically per Netlify site.

## Deployment

The app deploys to Netlify. `netlify.toml` configures the publish directory (`.`), the functions directory, an SPA fallback redirect, and security headers (CSP, X-Frame-Options, etc.) — see the comments in that file for the CSP rationale. Pushing to the connected branch triggers a build; PRs get their own deploy preview automatically (via Netlify's GitHub integration).

## Testing

There's no unit test suite — `evaluate.js`'s output is graded by an LLM, which doesn't lend itself to deterministic assertions. What exists instead:

- `tests/load_test.py` — simulates concurrent participants hitting `evaluate` to stress-test the function, the concurrency queue inside it, and Netlify Blobs under load. See `tests/README.md` for setup and usage.
- Manual smoke testing: open the app, submit a prompt as a participant, then open `?presenter=jysk` in another tab to confirm the score shows up on the Display Screen.

## Notes for whoever picks this up

- **`evaluate.js` has an in-memory concurrency queue** (`MAX_CONCURRENT`, `MAX_QUEUE`, `QUEUE_TIMEOUT`) to avoid hammering the Anthropic API when many participants submit at once. This state resets whenever the underlying Lambda instance cycles — it's a soft protection, not a hard guarantee.
- **The frontend recomputes the total score itself** (sum of the 5 criteria) rather than trusting the `score` field the model returns, as a sanity check against arithmetic mistakes in the LLM's response.
- **This project previously included a second feature** — a Q&A chatbot ("Laila") for a live company event, backed by a knowledge base of internal event documents (attendee lists, room bookings, etc.). It was removed once the event ended, and this repository was started fresh from a clean snapshot afterward specifically so that internal/personal event data would not persist in version control. If a similar chatbot feature is needed again, it should be rebuilt rather than recovered from history.
