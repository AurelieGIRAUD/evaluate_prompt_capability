import asyncio
import os
import httpx
import time
import random
from dotenv import load_dotenv

load_dotenv()

# --- Config ---
BASE_URL = os.getenv("BASE_URL", "https://your-app.netlify.app")
CONCURRENT_USERS          = 50
TOTAL_SUBMISSIONS         = 200
DELAY_BETWEEN_SUBMISSIONS = 2.0  # seconds between dispatching each request

SAMPLE_PROMPTS = [
    "Write an email to the team about the project delay.",
    "Please draft a professional email announcing that our project will be delayed.",
    "Act as a project manager. Write a formal email to the EMT informing them that Project X is delayed by 3 weeks due to supplier issues. Keep it concise.",
    "Email about delay",
    "Draft an email for me",
    "I need you to write an email to the executive management team. The project is delayed. Be professional and include next steps.",
]

async def submit_prompt(client: httpx.AsyncClient, user_id: int, semaphore: asyncio.Semaphore):
    prompt = random.choice(SAMPLE_PROMPTS)
    payload = {"prompt": prompt, "participantId": f"load-test-{user_id}"}
    async with semaphore:
        start = time.perf_counter()
        try:
            response = await client.post(
                f"{BASE_URL}/.netlify/functions/evaluate",
                json=payload,
                timeout=30.0
            )
            elapsed = time.perf_counter() - start
            status = response.status_code
            return {"user_id": user_id, "status": status, "elapsed": elapsed, "ok": status == 200}
        except Exception as e:
            elapsed = time.perf_counter() - start
            return {"user_id": user_id, "status": "error", "elapsed": elapsed, "ok": False, "error": str(e)}

async def run_load_test():
    semaphore = asyncio.Semaphore(CONCURRENT_USERS)
    print(f"🚀 Firing {TOTAL_SUBMISSIONS} requests ({CONCURRENT_USERS} concurrent, {DELAY_BETWEEN_SUBMISSIONS}s between dispatches)...")
    async with httpx.AsyncClient() as client:
        wall_start = time.perf_counter()
        tasks = []
        for i in range(TOTAL_SUBMISSIONS):
            tasks.append(asyncio.create_task(submit_prompt(client, i, semaphore)))
            if i < TOTAL_SUBMISSIONS - 1:
                await asyncio.sleep(DELAY_BETWEEN_SUBMISSIONS)
        results = await asyncio.gather(*tasks)
        wall_elapsed = time.perf_counter() - wall_start

    successes = [r for r in results if r["ok"]]
    failures  = [r for r in results if not r["ok"]]
    latencies = [r["elapsed"] for r in successes]

    print(f"\n✅ Successes : {len(successes)}/{TOTAL_SUBMISSIONS}")
    print(f"❌ Failures  : {len(failures)}")
    print(f"⏱  Wall time : {wall_elapsed:.1f}s")
    if latencies:
        print(f"   Avg latency : {sum(latencies)/len(latencies):.2f}s")
        print(f"   Min latency : {min(latencies):.2f}s")
        print(f"   Max latency : {max(latencies):.2f}s")
        print(f"   p95 latency : {sorted(latencies)[int(len(latencies)*0.95)]:.2f}s")
    if failures:
        print("\n⚠️  Sample failures:")
        for f in failures[:5]:
            print(f"  User {f['user_id']}: {f.get('error', f['status'])}")

asyncio.run(run_load_test())
