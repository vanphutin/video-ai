import azure.cognitiveservices.speech as speechsdk
import sys
import os

keys = [
    os.getenv("AZURE_SPEECH_KEY", "YOUR_AZURE_SPEECH_KEY")
]
regions = [
    os.getenv("AZURE_SPEECH_REGION", "eastasia")
]

print("Testing Azure TTS config combinations across all regions...")
for key in keys:
    for region in regions:
        print(f"Testing key={key} region={region}")
        try:
            speech_config = speechsdk.SpeechConfig(subscription=key, region=region)
            speech_config.speech_synthesis_voice_name = "vi-VN-HoaiMyNeural"
            synthesizer = speechsdk.SpeechSynthesizer(speech_config=speech_config, audio_config=None)
            result = synthesizer.speak_text_async("Xin chào").get()
            if result.reason == speechsdk.ResultReason.SynthesizingAudioCompleted:
                print("SUCCESS!")
                print(f"Working key: {key}")
                print(f"Working region: {region}")
                sys.exit(0)
        except Exception as e:
            print(f"ERROR: {e}")
print("Done, no working combination found.")
