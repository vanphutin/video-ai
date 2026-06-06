import asyncio
import edge_tts
import io
from pydub import AudioSegment

async def get_tts_audio(text: str, voice: str = "vi-VN-HoaiMyNeural") -> AudioSegment:
    communicate = edge_tts.Communicate(text, voice)
    audio_buffer = io.BytesIO()
    
    async for chunk in communicate.stream():
        if chunk["type"] == "audio":
            audio_buffer.write(chunk["data"])
            
    audio_buffer.seek(0)
    audio = AudioSegment.from_file(audio_buffer, format="mp3")
    return audio

async def main():
    try:
        print("Testing edge-tts...")
        audio = await get_tts_audio("Xin chào, đây là tính năng lồng tiếng bằng edge-tts.")
        print(f"SUCCESS! Generated AudioSegment with duration: {len(audio)} ms")
    except Exception as e:
        print(f"FAILED: {e}")

if __name__ == "__main__":
    asyncio.run(main())
