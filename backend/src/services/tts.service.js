import speechSdk from "microsoft-cognitiveservices-speech-sdk";
import { spawn } from "child_process";

export async function tts(text) {
  const AZURE_KEY = process.env.AZURE_SPEECH_KEY;
  const AZURE_REGION = process.env.AZURE_SPEECH_REGION;

  return new Promise((resolve, reject) => {
    const speechConfig = speechSdk.SpeechConfig.fromSubscription(
      AZURE_KEY,
      AZURE_REGION
    );

    speechConfig.speechSynthesisVoiceName = "vi-VN-NamMinhNeural";

    // Xuất WAV chứ KHÔNG xuất RAW (quan trọng)
    speechConfig.speechSynthesisOutputFormat =
      speechSdk.SpeechSynthesisOutputFormat.Riff48Khz16BitMonoPcm;

    const synthesizer = new speechSdk.SpeechSynthesizer(speechConfig, null);

    synthesizer.speakTextAsync(
      text,
      async (result) => {
        synthesizer.close();

        if (
          result.reason !== speechSdk.ResultReason.SynthesizingAudioCompleted
        ) {
          return reject(new Error(result.errorDetails));
        }

        const wavBuffer = Buffer.from(result.audioData);

        try {
          const pcm = await convertWavToPcm(wavBuffer);
          resolve(pcm);
        } catch (err) {
          reject(err);
        }
      },
      (error) => {
        synthesizer.close();
        reject(error);
      }
    );
  });
}

// -------- Convert WAV → Pure PCM (ffmpeg) ----------
function convertWavToPcm(wavBuffer) {
  return new Promise((resolve, reject) => {
    const ff = spawn("ffmpeg", [
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      "pipe:0",
      "-f",
      "s16le",
      "-ar",
      "48000",
      "-ac",
      "1",
      "pipe:1",
    ]);

    let data = [];

    ff.stdout.on("data", (c) => data.push(c));
    ff.on("close", () => resolve(Buffer.concat(data)));
    ff.on("error", reject);

    ff.stdin.write(wavBuffer);
    ff.stdin.end();
  });
}
