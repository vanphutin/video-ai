import asyncio
import edge_tts
import io
from pydub import AudioSegment

ssml_text = """
<speak version="1.0" xml:lang="vi-VN">
  <voice name="vi-VN-HoaiMyNeural">
    <prosody rate="0.95" pitch="+1%">
      Xin chào,<break time="500ms"/> đây là một thử nghiệm ngắt giọng.
    </prosody>
  </voice>
</speak>
"""

async def main():
    try:
        # Note: edge-tts Communicate class accepts text, but can it be raw SSML?
        # Let's test passing the SSML text.
        communicate = edge_tts.Communicate(ssml_text, "vi-VN-HoaiMyNeural")
        audio_buffer = io.BytesIO()
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                audio_buffer.write(chunk["data"])
        audio_buffer.seek(0)
        audio = AudioSegment.from_file(audio_buffer, format="mp3")
        print(f"SSML SUCCESS! Duration: {len(audio)} ms")
    except Exception as e:
        print(f"SSML FAILED: {e}")

if __name__ == "__main__":
    asyncio.run(main())
