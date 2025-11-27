import { rewriteWithMistral } from "./mistral.service.js";
import { tts } from "./tts.service.js";

export async function buildAudioFromSRT(subtitles) {
  let finalBuffer = Buffer.alloc(0);
  let group = [];

  for (let i = 0; i < subtitles.length; i++) {
    const line = subtitles[i].text.trim();
    group.push(line);

    // Khi kết thúc câu hoặc đủ 3 câu
    const end = /[.!?]$/.test(line);

    if (end || group.length >= 3 || i === subtitles.length - 1) {
      const smooth = await rewriteWithMistral(group);
      console.log("👄 Đang đọc (Mistral):", smooth);

      const audio = await tts(smooth);
      finalBuffer = Buffer.concat([finalBuffer, audio]);

      // Thêm silence 0.4s
      const silence = Buffer.alloc(48000 * 2 * 1 * 0.4);
      finalBuffer = Buffer.concat([finalBuffer, silence]);

      group = [];
    }
  }

  return finalBuffer;
}

// export async function buildAudioFromSRT(subtitles) {
//   let finalBuffer = Buffer.alloc(0);

//   for (const sub of subtitles) {
//     console.log("Đang lồng tiếng:", sub.text);

//     // audio là RAW PCM 48kHz
//     const audio = await tts(sub.text);

//     // nối trực tiếp
//     finalBuffer = Buffer.concat([finalBuffer, audio]);

//     // thêm silence 0.3 giây
//     const silence = Buffer.alloc(48000 * 2 * 1 * 0.3);
//     finalBuffer = Buffer.concat([finalBuffer, silence]);
//   }

//   return finalBuffer;
// }
