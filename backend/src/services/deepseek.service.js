import axios from "axios";
import dotenv from "dotenv";
dotenv.config();

export async function rewriteWithDeepSeek(lines) {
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

  const response = await axios.post(
    "https://api.deepseek.com/v1/chat/completions",
    {
      model: "deepseek-chat",
      messages: [{ role: "user", content: prompt }],
    },
    {
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}`,
      },
    }
  );

  let text = response.data.choices[0].message.content.trim();

  // ép về 1 dòng
  return text.replace(/\n+/g, " ");
}
