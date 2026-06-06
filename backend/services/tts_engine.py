import os
from openai import OpenAI
from pydub import AudioSegment
import io
import asyncio
import edge_tts
from services.speech_utils import normalize_spoken_vi, inject_ssml_pauses, format_edge_rate, format_edge_pitch
from services.tts_ssml import build_ssml


def detect_language(text: str) -> str:
    """Detect if text is primarily Vietnamese or English"""
    vietnamese_chars = "àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ"
    viet_count = sum(1 for c in text.lower() if c in vietnamese_chars)
    total_alpha = sum(1 for c in text if c.isalpha())
    if total_alpha == 0:
        return "vi"
    return "vi" if (viet_count / total_alpha) > 0.1 else "en"


async def generate_speech_openai(text: str, voice: str = "alloy") -> AudioSegment:
    """Generate speech using OpenAI's TTS API."""
    openai_key = os.getenv("OPENAI_API_KEY", "").strip()
    if not openai_key:
        raise ValueError("OPENAI_API_KEY is not configured for OpenAI TTS")

    client = OpenAI(api_key=openai_key)
    spoken = normalize_spoken_vi(text)

    def _call():
        response = client.audio.speech.create(
            model="tts-1",
            voice=voice,
            input=spoken
        )
        return response.content

    audio_bytes = await asyncio.to_thread(_call)
    
    # Track TTS cost (15$ per 1M characters)
    try:
        from utils.cost_tracker import track_usage
        track_usage(
            provider="openai",
            model="tts-1",
            prompt_tokens=len(spoken),
            completion_tokens=0,
            feature_name="Tạo giọng nói AI (TTS)"
        )
    except Exception as e:
        print(f"[TTS COST TRACKING ERROR] {e}")

    audio = AudioSegment.from_file(io.BytesIO(audio_bytes), format="mp3")
    return audio


async def generate_speech_edge(text: str, voice: str) -> AudioSegment:
    """Generate speech using Microsoft Edge's free TTS."""
    spoken = normalize_spoken_vi(text)
    
    use_ssml = os.getenv("TTS_USE_SSML", "true").lower() == "true"
    if use_ssml:
        lang_code = "vi-VN" if detect_language(spoken) == "vi" else "en-US"
        paused_text = inject_ssml_pauses(spoken)
        ssml_text = build_ssml(paused_text, lang=lang_code, voice=voice)
        communicate = edge_tts.Communicate(ssml_text, voice)
    else:
        communicate = edge_tts.Communicate(spoken, voice)
        
    audio_buffer = io.BytesIO()
    
    async for chunk in communicate.stream():
        if chunk["type"] == "audio":
            audio_buffer.write(chunk["data"])
            
    audio_buffer.seek(0)
    audio = AudioSegment.from_file(audio_buffer, format="mp3")
    return audio


async def generate_speech_azure(text: str, voice: str = "vi-VN-HoaiMyNeural") -> AudioSegment:
    """Generate speech using Azure Cognitive Services Speech SDK."""
    azure_key = os.getenv("AZURE_SPEECH_KEY", "").strip()
    azure_region = os.getenv("AZURE_SPEECH_REGION", "eastasia").strip()
    if not azure_key:
        raise ValueError("AZURE_SPEECH_KEY is not configured for Azure TTS")

    spoken = normalize_spoken_vi(text)
    use_ssml = os.getenv("TTS_USE_SSML", "true").lower() == "true"
    
    if use_ssml:
        lang_code = "vi-VN" if detect_language(spoken) == "vi" else "en-US"
        paused_text = inject_ssml_pauses(spoken)
        ssml_text = build_ssml(paused_text, lang=lang_code, voice=voice)
    else:
        ssml_text = None

    def _call():
        import azure.cognitiveservices.speech as speechsdk
        speech_config = speechsdk.SpeechConfig(subscription=azure_key, region=azure_region)
        speech_config.speech_synthesis_voice_name = voice
        
        # Synthesis to memory stream
        synthesizer = speechsdk.SpeechSynthesizer(speech_config=speech_config, audio_config=None)
        if use_ssml:
            result = synthesizer.speak_ssml_async(ssml_text).get()
        else:
            result = synthesizer.speak_text_async(spoken).get()
            
        if result.reason == speechsdk.ResultReason.SynthesizingAudioCompleted:
            return result.audio_data
        else:
            cancellation_details = result.cancellation_details
            error_msg = f"Azure TTS synthesis failed: {result.reason}"
            if cancellation_details:
                error_msg += f" (Details: {cancellation_details.error_details})"
            raise Exception(error_msg)

    audio_bytes = await asyncio.to_thread(_call)
    
    # Track TTS cost
    try:
        from utils.cost_tracker import track_usage
        track_usage(
            provider="azure",
            model="azure-tts",
            prompt_tokens=len(spoken),
            completion_tokens=0,
            feature_name="Tạo giọng nói AI (TTS Azure)"
        )
    except Exception as e:
        print(f"[TTS AZURE COST TRACKING ERROR] {e}")

    audio = AudioSegment.from_file(io.BytesIO(audio_bytes))
    return audio


async def generate_speech(text: str, cache, tts_engine: str = "edge", tts_voice: str = None) -> AudioSegment:
    """Generate speech using specified engine, with fallback."""
    import hashlib
    from pathlib import Path

    # Detect language
    lang_code = detect_language(text)
    
    # Determine the voice to use
    voice_to_use = tts_voice
    
    if tts_engine == "openai":
        if not voice_to_use:
            voice_to_use = os.getenv("OPENAI_TTS_VOICE", "alloy").strip() or "alloy"
    elif tts_engine == "azure":
        if not voice_to_use:
            voice_to_use = "vi-VN-HoaiMyNeural" if lang_code == "vi" else "en-US-EmmaNeural"
    else: # edge
        if not voice_to_use:
            voice_to_use = "vi-VN-HoaiMyNeural" if lang_code == "vi" else "en-US-EmmaNeural"

    # RAM cache lookup with composite key
    cache_key = f"{text}:{tts_engine}:{voice_to_use}"
    cached = cache.get(cache_key)
    if cached:
        safe_text = text[:30].encode('ascii', errors='replace').decode('ascii')
        print(f"[TTS RAM CACHE HIT] {safe_text}...")
        return cached

    # Disk cache lookup
    key_hash = hashlib.md5(cache_key.encode("utf-8")).hexdigest()
    disk_cache_dir = Path("data/tts_cache")
    disk_cache_dir.mkdir(exist_ok=True, parents=True)
    disk_cache_file = disk_cache_dir / f"{key_hash}.mp3"

    if disk_cache_file.exists():
        try:
            audio = AudioSegment.from_file(str(disk_cache_file), format="mp3")
            # Save to RAM cache for future fast access
            cache.set(cache_key, audio)
            safe_text = text[:30].encode('ascii', errors='replace').decode('ascii')
            print(f"[TTS DISK CACHE HIT] {safe_text}...")
            return audio
        except Exception as disk_err:
            print(f"[TTS DISK CACHE ERROR] Failed to load disk cached file: {disk_err}")

    safe_text = text[:30].encode('ascii', errors='replace').decode('ascii')
    print(f"[TTS GENERATING] (Engine: {tts_engine}, Voice: {voice_to_use}) {safe_text}...")

    audio = None
    
    # Fallback default voices
    default_edge_voice = "vi-VN-HoaiMyNeural" if lang_code == "vi" else "en-US-EmmaNeural"
    default_openai_voice = "alloy"
    default_azure_voice = "vi-VN-HoaiMyNeural" if lang_code == "vi" else "en-US-EmmaNeural"

    if tts_engine == "openai":
        try:
            audio = await generate_speech_openai(text, voice_to_use)
            print("[TTS SUCCESS] OpenAI TTS generated audio successfully.")
        except Exception as openai_err:
            print(f"[TTS INFO] OpenAI TTS failed ({openai_err}). Falling back to edge-tts...")
            try:
                audio = await generate_speech_edge(text, default_edge_voice)
                print("[TTS SUCCESS] edge-tts fallback generated audio successfully.")
            except Exception as edge_err:
                print(f"[TTS ERROR] edge-tts fallback failed: {edge_err}")
                raise edge_err
                
    elif tts_engine == "azure":
        try:
            audio = await generate_speech_azure(text, voice_to_use)
            print("[TTS SUCCESS] Azure TTS generated audio successfully.")
        except Exception as azure_err:
            print(f"[TTS INFO] Azure TTS failed ({azure_err}). Falling back to edge-tts...")
            try:
                audio = await generate_speech_edge(text, default_edge_voice)
                print("[TTS SUCCESS] edge-tts fallback generated audio successfully.")
            except Exception as edge_err:
                print(f"[TTS ERROR] edge-tts fallback failed: {edge_err}")
                raise edge_err
                
    else: # default to edge
        try:
            audio = await generate_speech_edge(text, voice_to_use)
            print("[TTS SUCCESS] edge-tts generated audio successfully.")
        except Exception as edge_err:
            print(f"[TTS INFO] edge-tts failed ({edge_err}). Trying Azure TTS as fallback...")
            try:
                audio = await generate_speech_azure(text, default_azure_voice)
                print("[TTS SUCCESS] Azure TTS fallback generated audio successfully.")
            except Exception as azure_err:
                print(f"[TTS INFO] Azure TTS fallback failed ({azure_err}). Trying OpenAI TTS as fallback...")
                try:
                    audio = await generate_speech_openai(text, default_openai_voice)
                    print("[TTS SUCCESS] OpenAI TTS fallback generated audio successfully.")
                except Exception as openai_err:
                    print(f"[TTS ERROR] All TTS backends failed.")
                    raise openai_err

    if audio:
        cache.set(cache_key, audio)
        try:
            audio.export(str(disk_cache_file), format="mp3")
            print(f"[TTS DISK CACHE SAVED] Saved to {disk_cache_file}")
        except Exception as export_err:
            print(f"[TTS DISK CACHE SAVE ERROR] Failed to export audio to disk cache: {export_err}")

    return audio


