import httpx
import asyncio
import json

srt_content = """1
00:00:01,000 --> 00:00:03,000
Now we're going to create a new docker container.

2
00:00:03,500 --> 00:00:06,000
Open the terminal and type docker compose up.
"""

async def test_flow():
    # Save test SRT
    with open("test_subs.srt", "w", encoding="utf-8") as f:
        f.write(srt_content)
    print("Created 'test_subs.srt'")

    # Send POST upload request
    url = "http://localhost:8000/api/upload"
    print(f"Sending POST to {url} with audio_only=true...")
    
    async with httpx.AsyncClient(timeout=180.0) as client:
        # Build multipart fields
        files = {
            "srt": ("test_subs.srt", open("test_subs.srt", "rb"), "text/plain")
        }
        data = {
            "audio_only": "true"
        }
        
        resp = await client.post(url, files=files, data=data)
        if resp.status_code != 200:
            print(f"Upload failed: {resp.status_code} - {resp.text}")
            return
            
        res_data = resp.json()
        job_id = res_data.get("job_id")
        print(f"Upload success! Job ID: {job_id}")

        # Connect to SSE endpoint to track progress
        events_url = f"http://localhost:8000/api/events/{job_id}"
        print(f"Connecting to SSE: {events_url}")
        
        # We need a streaming client
        async with client.stream("GET", events_url) as response:
            async for line in response.aiter_lines():
                if line.startswith("data: "):
                    event_data_str = line[6:]
                    event_data = json.loads(event_data_str)
                    progress = event_data.get("progress")
                    message = event_data.get("message")
                    status = event_data.get("status")
                    
                    # Make print safe for Windows cp1252 command line
                    safe_message = message.encode('ascii', errors='replace').decode('ascii')
                    print(f"[{status.upper()}] Progress: {progress}% - {safe_message}")
                    
                    if status in ("completed", "error"):
                        break

if __name__ == "__main__":
    asyncio.run(test_flow())
