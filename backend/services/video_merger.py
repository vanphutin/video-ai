import asyncio
import os

async def merge_audio_video_async(video_path: str, audio_path: str, output_path: str):
    """Merge audio and video using FFmpeg asynchronously, supports cancellation"""
    
    print(f"[VIDEO MERGER] Merging {video_path} + {audio_path}")
    
    cmd = [
        "-i", video_path,
        "-i", audio_path,
        "-map", "0:v",
        "-map", "1:a",
        "-c:v", "copy",
        "-c:a", "aac",
        "-b:a", "192k",
        "-y",
        output_path
    ]
    
    process = None
    try:
        process = await asyncio.create_subprocess_exec(
            "ffmpeg", *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE
        )
        
        stdout, stderr = await process.communicate()
        
        if process.returncode != 0:
            err_msg = stderr.decode('utf-8', errors='replace')
            print(f"[ERROR] FFmpeg failed: {err_msg}")
            raise Exception(f"FFmpeg error: {err_msg}")
            
        print(f"[VIDEO MERGER] Success: {output_path}")
        
    except asyncio.CancelledError:
        print("[VIDEO MERGER] Merge task cancelled. Terminating FFmpeg subprocess...")
        if process:
            try:
                process.terminate()
                try:
                    await asyncio.wait_for(process.wait(), timeout=2.0)
                except asyncio.TimeoutError:
                    process.kill()
                    await process.wait()
            except Exception as kill_err:
                print(f"[VIDEO MERGER] Error terminating FFmpeg process: {kill_err}")
        raise