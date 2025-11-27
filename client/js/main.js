function extractFolderId(link) {
  try {
    const parts = link.split("/");
    const idx = parts.indexOf("folders");
    return parts[idx + 1];
  } catch {
    return null;
  }
}

async function scanFolder() {
  const link = document.getElementById("driveLink").value;
  const folderId = extractFolderId(link);
  if (!folderId) return alert("Link Google Drive không hợp lệ!");

  const data = await apiScanFolder(folderId);
  window.currentRootFolder = folderId;

  renderFolders(data.folders);

  // Ghép cặp video + srt
  const pairs = pairVideoSrt(data.videos, data.subtitles);
  renderVideos(pairs);
}

async function loadSubFolder(folderId) {
  const data = await apiScanFolder(folderId);

  renderFolders(data.folders);

  const pairs = pairVideoSrt(data.videos, data.subtitles);
  renderVideos(pairs);
}

function pairVideoSrt(videos, subtitles) {
  const map = {};

  // Gom video
  videos.forEach((v) => {
    // Loại bỏ phần đuôi .mp4 và các ký tự đặc biệt nếu cần
    let key = v.name.replace(/\.[^.]+$/, ""); // xóa đuôi .mp4
    key = key.replace(/_vi$/, ""); // xóa đuôi _vi nếu có (chỉ ở cuối)
    key = key.trim().toLowerCase();

    if (!map[key]) map[key] = { title: v.name };
    map[key].videoId = v.id;
  });

  // Gom subtitle
  subtitles.forEach((s) => {
    let key = s.name.replace(/\.[^.]+$/, ""); // xóa đuôi .srt
    key = key.replace(/_vi$/, ""); // xóa đuôi _vi
    key = key.trim().toLowerCase();

    if (!map[key]) map[key] = { title: s.name };
    map[key].srtId = s.id;
  });

  // Chỉ giữ lại những cặp có cả video + srt
  return Object.values(map).filter((x) => x.videoId && x.srtId);
}

async function playDubbedVideo(videoId, srtId) {
  const url = `/api/dub?videoId=${videoId}&srtId=${srtId}&t=${Date.now()}`;
  const player = document.getElementById("player");
  player.src = url;
  player.load();
  player.play().catch(() => setTimeout(() => player.play(), 4000));
}
