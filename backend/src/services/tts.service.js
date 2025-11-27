import speechSdk from "microsoft-cognitiveservices-speech-sdk";

export async function tts(text) {
  const AZURE_KEY = process.env.AZURE_SPEECH_KEY;
  const AZURE_REGION = process.env.AZURE_SPEECH_REGION;

  return new Promise((resolve, reject) => {
    const speechConfig = speechSdk.SpeechConfig.fromSubscription(
      AZURE_KEY,
      AZURE_REGION
    );

    // Giọng nói
    speechConfig.speechSynthesisVoiceName = "vi-VN-NamMinhNeural";

    // Xuất WAV 48kHz PCM Mono
    speechConfig.speechSynthesisOutputFormat =
      speechSdk.SpeechSynthesisOutputFormat.Raw48Khz16BitMonoPcm;

    // ⭐ Create NEW synthesizer each call (FIX DEADLOCK)
    const synthesizer = new speechSdk.SpeechSynthesizer(speechConfig, null);

    synthesizer.speakTextAsync(
      text,
      (result) => {
        if (
          result.reason === speechSdk.ResultReason.SynthesizingAudioCompleted
        ) {
          resolve(Buffer.from(result.audioData));
        } else {
          reject(new Error("TTS failed: " + result.errorDetails));
        }
        synthesizer.close();
      },
      (error) => {
        synthesizer.close();
        reject(error);
      }
    );
  });
}
