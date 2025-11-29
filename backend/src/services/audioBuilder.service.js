// src/services/audioBuilder.service.js
// import { rewriteWithMistral } from "./mistral.service.js";
// import { rewriteWithGemini } from "../services/gemini.service.js";
// import { rewriteWithDeepSeek } from "../services/deepseek.service.js";
import { rewriteWithGroq } from "../services/groq.service.js";
import { joinFragments } from "./subtitle.service.js";

import { tts } from "./tts.service.js";

// Cache đơn giản (in-memory)
const audioCache = new Map();

export async function buildAudioFromSRT(subtitles) {
  let finalBuffer = Buffer.alloc(0);
  let group = [];

  // Giới hạn nhóm tối đa 150 từ → tránh TTS quá dài
  let groupWordCount = 0;
  const MAX_WORDS = 150;

  for (let i = 0; i < subtitles.length; i++) {
    const line = subtitles[i].text.trim();
    const wordCount = line.split(/\s+/).length;

    group.push(line);
    groupWordCount += wordCount;

    const isEndOfSentence = /[.!?]$/.test(line);
    const shouldFlush =
      isEndOfSentence ||
      groupWordCount >= MAX_WORDS ||
      i === subtitles.length - 1;

    if (shouldFlush && group.length > 0) {
      const cacheKey = group.join("|||");
      let audio;

      if (audioCache.has(cacheKey)) {
        audio = audioCache.get(cacheKey);
        console.log("Cache HIT");
      } else {
        // const smooth = await rewriteWithGroq(group);
        const merged = joinFragments(group);
        const smooth = await rewriteWithGroq([merged]);

        console.log("Đọc (Groq):", smooth);
        audio = await tts(smooth);
        audioCache.set(cacheKey, audio);

        // Giới hạn cache: 50 mục
        if (audioCache.size > 50) {
          const firstKey = audioCache.keys().next().value;
          audioCache.delete(firstKey);
        }
      }

      finalBuffer = Buffer.concat([finalBuffer, audio]);

      // Silence 0.35s (tự nhiên)
      const silence = Buffer.alloc(48000 * 2 * 0.35);
      finalBuffer = Buffer.concat([finalBuffer, silence]);

      group = [];
      groupWordCount = 0;
    }
  }

  return finalBuffer;
}
