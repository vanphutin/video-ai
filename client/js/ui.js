function renderFolders(folders) {
  const folderList = document.getElementById("folderList");
  folderList.innerHTML = "";

  folders.forEach((f) => {
    const div = document.createElement("div");
    div.className = "item";
    div.innerText = f.name;
    div.onclick = () => loadSubFolder(f.id);
    folderList.appendChild(div);
  });
}

function renderVideos(pairs) {
  const videoList = document.getElementById("videoList");
  videoList.innerHTML = "";

  pairs.forEach((p) => {
    const div = document.createElement("div");
    div.className = "item";
    div.innerText = p.title + " (Click để xem)";
    div.onclick = () => playDubbedVideo(p.videoId, p.srtId);
    videoList.appendChild(div);
  });
}
