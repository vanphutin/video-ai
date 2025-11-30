import os
import azure.cognitiveservices.speech as speechsdk
from pydub import AudioSegment
import io
import asyncio

async def generate_speech(text: str, cache) -> AudioSegment:
    """Generate speech using Azure TTS with caching"""
    
    # Check cache
    cached = cache.get(text)
    if cached:
        print(f"[TTS CACHE HIT] {text[:30]}...")
        return cached
    
    print(f"[TTS GENERATING] {text[:30]}...")
    
    # Azure TTS
    speech_config = speechsdk.SpeechConfig(
        subscription=os.getenv("AZURE_SPEECH_KEY"),
        region=os.getenv("AZURE_SPEECH_REGION")
    )
    
    speech_config.speech_synthesis_voice_name = "vi-VN-NamMinhNeural"
    speech_config.set_speech_synthesis_output_format(
        speechsdk.SpeechSynthesisOutputFormat.Riff48Khz16BitMonoPcm
    )
    
    synthesizer = speechsdk.SpeechSynthesizer(speech_config=speech_config, audio_config=None)
    
    # Run in thread pool
    result = await asyncio.to_thread(
        lambda: synthesizer.speak_text_async(text).get()
    )
    
    if result.reason != speechsdk.ResultReason.SynthesizingAudioCompleted:
        detail = result.cancellation_details
        error = getattr(detail, "error_details", "No error details")
        raise Exception(f"TTS failed: {detail.reason} - {error}")

    
    # Convert to AudioSegment
    audio = AudioSegment.from_wav(io.BytesIO(result.audio_data))
    
    # Cache it
    cache.set(text, audio)
    
    return audio