import { Mistral } from "@mistralai/mistralai";
import dotenv from "dotenv";
dotenv.config();

const client = new Mistral({ apiKey: process.env.MISTRAL_API_KEY });
export async function rewriteWithMistral(lines) {
  const prompt = `
Bạn là giảng viên chuyên nghiệp trong lĩnh vực lập trình (React, JavaScript, Java, DevOps, Docker, spring boot,..).
Hãy viết lại các câu sau thành lời nói tự nhiên, mạch lạc, rõ ràng như đang giảng bài cho học viên.

YÊU CẦU BẮT BUỘC:
- Chỉ trả về MỘT đoạn văn duy nhất.
- Không được đưa ra nhiều phiên bản.
- Không được đưa ra lựa chọn thay thế.
- Không được viết “hoặc bạn có thể nói…”.
- Không được viết “phiên bản ngắn gọn hơn…”.
- Không được liệt kê tùy chọn.
- Không giải thích bất kỳ điều gì ngoài đoạn văn kết quả.
- Không được giữ cấu trúc dịch máy.
- Phải diễn đạt lại mềm mại, thân thiện, theo phong cách giảng viên.

Các câu cần viết lại:

${lines.map((l) => `- "${l}"`).join("\n")}

Chỉ trả về đoạn văn cuối cùng, không thêm bất kỳ ghi chú nào.
`;

  const response = await client.chat.complete({
    model: "mistral-small-latest",
    messages: [
      {
        role: "user",
        content: prompt,
      },
    ],
  });

  return response.choices[0].message.content.trim();
}
