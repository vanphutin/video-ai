import { Mistral } from "@mistralai/mistralai";
import dotenv from "dotenv";
dotenv.config();

const client = new Mistral({ apiKey: process.env.MISTRAL_API_KEY });

export async function rewriteWithMistral(lines) {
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

  const response = await client.chat.complete({
    model: "mistral-small-latest",
    messages: [{ role: "user", content: prompt }],
  });

  return response.choices[0].message.content.trim().replace(/\n/g, " ");
}
