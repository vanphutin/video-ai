import { GoogleGenerativeAI } from "@google/generative-ai";

export async function rewriteWithGemini(lines) {
  const apiKey = process.env.GEMINI_API_KEY;
  const genAI = new GoogleGenerativeAI({ apiKey });
  console.log(apiKey);
  // Model Gemini 2.0 Flash
  const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });

  const prompt = `
Hãy kết hợp các câu sau thành một đoạn nói tự nhiên, rõ ràng, đúng văn cảnh.
Không thêm nội dung mới, không làm dài câu quá mức.
Giữ nghĩa giống 100%.

Các câu:
${lines.map((l) => `- "${l}"`).join("\n")}

Kết quả cuối: chỉ trả về câu đã làm mượt, không thêm giải thích.
  `;

  const response = await model.generateContent(prompt);
  return response.response.text().trim();
}
