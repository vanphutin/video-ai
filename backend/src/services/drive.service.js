import axios from "axios";

export async function listFilesInFolder(folderId) {
  const API_KEY = process.env.GOOGLE_API_KEY;
  const url = `https://www.googleapis.com/drive/v3/files?q='${folderId}' in parents&key=${API_KEY}&fields=files(id,name,mimeType)`;

  try {
    const res = await axios.get(url);
    return res.data.files || [];
  } catch (err) {
    // In ra lỗi thật của Google để debug dễ
    console.error("Google Drive API Error:", err.response?.data || err.message);
    throw err; // vẫn ném tiếp để controller bắt
  }
}
