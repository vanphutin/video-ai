def build_ssml(text: str, lang: str = "vi-VN", voice: str = "vi-VN-HoaiMyNeural") -> str:
    if not text:
        text = ""

    import os
    import re

    # Load rate and pitch from environment variables
    rate = os.getenv("TTS_PROSODY_RATE", "0.95").strip()
    pitch = os.getenv("TTS_PROSODY_PITCH", "default").strip()
    if pitch in ["+0%", "0%", "+0Hz", "0Hz", "0"]:
        pitch = "default"

    # Escape XML, but preserve <break .../> tags if they are present.
    breaks = re.findall(r'<break[^>]*/>', text)
    temp_text = text
    for i, br in enumerate(breaks):
        temp_text = temp_text.replace(br, f"__BREAK_PLACEHOLDER_{i}__")
    
    temp_text = (
        temp_text.replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
    )
    
    for i, br in enumerate(breaks):
        temp_text = temp_text.replace(f"__BREAK_PLACEHOLDER_{i}__", br)
    text = temp_text

    return f"""
<speak version="1.0" xml:lang="{lang}">
  <voice name="{voice}">
    <prosody rate="{rate}" pitch="{pitch}">
      {text}
    </prosody>
  </voice>
</speak>
""".strip()

