import Groq from "groq-sdk";
import dotenv from "dotenv";
dotenv.config();

const client = new Groq({ apiKey: process.env.GROQ_API_KEY });

export async function rewriteWithGroq(lines) {
  const combined = lines.join(" ").trim();

  if (!combined || combined.length < 8) {
    return combined; // hoặc return "";
  }
  const prompt = `
Bạn là công cụ sửa thuật ngữ IT.
Nhiệm vụ: *SỬA CÁC THUẬT NGỮ IT VỀ NGHĨA GỐC CỦA CHÚNG - đặc biệt không thêm hoặc xoá các script*.
Đoạn cần sửa:
${combined}

Chỉ trả về đúng MỘT câu duy nhất, không có dòng trống, không có gạch đầu dòng.
`;

  const response = await client.chat.completions.create({
    model: "openai/gpt-oss-120b", // FREE + rất nhanh
    messages: [{ role: "user", content: prompt }],
    temperature: 0.1, // ít sáng tạo, không viết thêm
    max_tokens: 512,
  });

  let text = response.choices[0].message.content.trim();
  return text.replace(/\n+/g, " "); // ép về 1 dòng
}
