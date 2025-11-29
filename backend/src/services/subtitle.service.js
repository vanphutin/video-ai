import fs from "fs";
import SrtParser from "srt-parser-2";

const parser = new SrtParser();

export async function loadLocalSRT(filePath) {
  const text = fs.readFileSync(filePath, "utf8");
  return parser.fromSrt(text);
}

export function joinFragments(lines) {
  let merged = "";
  for (let part of lines) {
    if (!part) continue;
    part = part.trim();

    // Nếu phần kết thúc là chữ thường → nối liền
    if (merged && /^[a-zà-ỹ]/i.test(part[0])) {
      merged += part.startsWith(",") ? part : " " + part;
    } else {
      merged += (merged ? " " : "") + part;
    }
  }

  return merged.trim();
}
