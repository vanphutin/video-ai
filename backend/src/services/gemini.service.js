import dotenv from "dotenv";
import { GoogleGenerativeAI } from "@google/generative-ai";

dotenv.config();

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash-lite" });

export async function rewriteWithGemini(lines) {
  const combined = lines.join(" ");

  const prompt = `
Bạn là công cụ sửa thuật ngữ IT.
Nhiệm vụ: *SỬA CÁC THUẬT NGỮ IT VỀ NGHĨA GỐC CỦA CHÚNG*.

YÊU CẦU:
- Không tự ý xuống dòng.
- Không viết lại.
- Không diễn đạt lại.
- Không thêm từ mới.
- Không rút gọn.
- Không thêm giải thích.
- Không phân tích.
- Không đổi cấu trúc câu.

Đoạn cần sửa:
${combined}

Chỉ trả về đúng MỘT câu duy nhất, không có dòng trống, không có gạch đầu dòng.
`;

  const result = await model.generateContent(prompt);
  return result.response.text().trim().replace(/\n/g, " ");
}
