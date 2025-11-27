const API_BASE = "http://localhost:3000/api";

async function apiScanFolder(folderId) {
  const res = await fetch(`${API_BASE}/drive/folders?folderId=${folderId}`);
  return res.json();
}

function apiDub(videoId, srtId) {
  return `${API_BASE}/dub?videoId=${videoId}&srtId=${srtId}&t=${Date.now()}`;
}
