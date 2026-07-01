# Load Testing

## Purpose
Simulates concurrent participants submitting prompts to stress-test the Netlify
serverless function, Netlify Blobs, and the Anthropic API under realistic conference load.

## Setup
pip install httpx python-dotenv

Create a `.env` file at the project root (it is gitignored):
```
BASE_URL=https://jysk-strategy-kickoff-fy27.netlify.app
```

## Configuration
- `BASE_URL` — set in `.env` (falls back to the placeholder if not set)
- `CONCURRENT_USERS` — edit in `load_test.py` to control parallelism
- `TOTAL_SUBMISSIONS` — edit in `load_test.py` to control total request count

## Recommended ramp-up sequence
| Run | CONCURRENT_USERS | TOTAL_SUBMISSIONS | What you're testing |
|-----|-----------------|-------------------|---------------------|
| 1   | 5               | 20                | Basic sanity        |
| 2   | 20              | 50                | Light load          |
| 3   | 50              | 100               | Moderate load       |
| 4   | 100             | 200               | Full conference load|

## Running
python tests/load_test.py

## Warning
Each run makes real Anthropic API calls and writes to Netlify Blobs.
Remember to reset the session from the Display screen after each test run.
