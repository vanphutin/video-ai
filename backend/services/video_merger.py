import subprocess

def merge_audio_video(video_path: str, audio_path: str, output_path: str):
    """Merge audio and video using FFmpeg"""
    
    print(f"[VIDEO MERGER] Merging {video_path} + {audio_path}")
    
    cmd = [
        "ffmpeg",
        "-i", video_path,
        "-i", audio_path,
        "-map", "0:v",
        "-map", "1:a",
        "-c:v", "copy",
        "-c:a", "aac",
        "-b:a", "192k",
        "-shortest",
        "-y",
        output_path
    ]
    
    result = subprocess.run(cmd, capture_output=True, text=True)
    
    if result.returncode != 0:
        print(f"[ERROR] FFmpeg failed: {result.stderr}")
        raise Exception(f"FFmpeg error: {result.stderr}")
    
    print(f"[VIDEO MERGER] Success: {output_path}")