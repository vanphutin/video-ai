(() => {
  'use strict'

  const ROOT_ID = 'vsa-vietnamese-audio'
  const DEFAULTS = {
    apiBase: 'http://127.0.0.1:8000',
    engine: 'azure',
    voice: 'vi-VN-NamMinhNeural',
  }

  const VOICES = {
    azure: [
      ['vi-VN-NamMinhNeural', 'Nam Minh'],
      ['vi-VN-HoaiMyNeural', 'Hoài My'],
    ],
    edge: [
      ['vi-VN-NamMinhNeural', 'Nam Minh'],
      ['vi-VN-HoaiMyNeural', 'Hoài My'],
    ],
    openai: [
      ['alloy', 'Alloy'],
      ['echo', 'Echo'],
      ['fable', 'Fable'],
      ['onyx', 'Onyx'],
      ['nova', 'Nova'],
      ['shimmer', 'Shimmer'],
    ],
  }

  let currentVideoId = null
  let jobId = null
  let pollTimer = null
  let syncTimer = null
  let audio = null
  let dubbed = false
  let sourceVideo = null
  let originalMuted = false

  const $ = (selector, root = document) => root.querySelector(selector)

  function videoIdFromUrl() {
    const url = new URL(location.href)
    return url.pathname === '/watch' ? url.searchParams.get('v') : null
  }

  function cleanApiBase(value) {
    const base = String(value || DEFAULTS.apiBase).trim().replace(/\/+$/, '')
    if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(base)) {
      throw new Error('Backend phải là địa chỉ localhost hoặc 127.0.0.1')
    }
    return base
  }

  async function getSettings() {
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime?.id && chrome.storage?.local) {
        return await chrome.storage.local.get(DEFAULTS)
      }
    } catch (_) {}
    return { ...DEFAULTS }
  }

  async function saveSettings(data) {
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime?.id && chrome.storage?.local) {
        await chrome.storage.local.set(data)
      }
    } catch (_) {}
  }

  async function api(path, options = {}) {
    const settings = await getSettings()
    const response = await fetch(cleanApiBase(settings.apiBase) + path, options)
    if (!response.ok) {
      let message = `HTTP ${response.status}`
      try {
        const body = await response.json()
        message = body.detail || body.error || message
      } catch (_) {}
      throw new Error(message)
    }
    return response
  }

  function setStatus(message, kind = '') {
    const root = document.getElementById(ROOT_ID)
    const status = root && $('.vsa-status', root)
    if (!status) return
    status.textContent = message
    status.dataset.kind = kind
  }

  function setProgress(percent) {
    const root = document.getElementById(ROOT_ID)
    const bar = root && $('.vsa-progress-bar', root)
    if (bar) bar.style.width = `${Math.max(0, Math.min(100, Number(percent) || 0))}%`
  }

  function updateButtons(processing = false) {
    const root = document.getElementById(ROOT_ID)
    if (!root) return
    const create = $('.vsa-create', root)
    const toggle = $('.vsa-toggle', root)
    if (create) create.disabled = processing
    if (toggle) {
      toggle.hidden = !audio
      toggle.textContent = dubbed ? 'Tắt audio Việt' : 'Bật audio Việt'
    }
  }

  function stopPolling() {
    if (pollTimer) clearTimeout(pollTimer)
    pollTimer = null
  }

  function stopDub({ removeAudio = false } = {}) {
    dubbed = false
    if (audio) audio.pause()
    if (sourceVideo) sourceVideo.muted = originalMuted
    if (syncTimer) clearInterval(syncTimer)
    syncTimer = null
    if (removeAudio && audio) {
      audio.remove()
      audio = null
    }
    sourceVideo = null
    updateButtons(false)
  }

  function syncNow(force = false) {
    if (!dubbed || !audio || !sourceVideo) return
    const drift = Math.abs(audio.currentTime - sourceVideo.currentTime)
    if (force || drift > 0.3) audio.currentTime = sourceVideo.currentTime
    audio.playbackRate = sourceVideo.playbackRate
    if (sourceVideo.paused || sourceVideo.ended) {
      audio.pause()
    } else if (audio.paused) {
      void audio.play().catch(() => setStatus('Trình duyệt chặn phát audio. Hãy bấm Bật audio Việt.', 'error'))
    }
  }

  async function enableDub() {
    const video = $('video.html5-main-video') || $('video')
    if (!video || !audio) throw new Error('Chưa tìm thấy YouTube player')
    sourceVideo = video
    originalMuted = video.muted
    dubbed = true
    video.muted = true
    audio.currentTime = video.currentTime
    audio.playbackRate = video.playbackRate
    if (!video.paused) await audio.play()
    syncTimer = setInterval(syncNow, 400)
    setStatus('Đang phát audio tiếng Việt', 'success')
    updateButtons(false)
  }

  async function toggleDub() {
    try {
      if (dubbed) {
        stopDub()
        setStatus('Đã tắt audio tiếng Việt')
      } else {
        await enableDub()
      }
    } catch (error) {
      stopDub()
      setStatus(error.message, 'error')
    }
  }

  async function loadAudio() {
    const response = await api(`/api/download/${encodeURIComponent(jobId)}`)
    const blob = await response.blob()
    if (audio) URL.revokeObjectURL(audio.src)
    audio = new Audio(URL.createObjectURL(blob))
    audio.preload = 'auto'
    audio.addEventListener('ended', () => {
      if (sourceVideo && !sourceVideo.ended) syncNow(true)
    })
    setProgress(100)
    setStatus('Audio tiếng Việt đã sẵn sàng', 'success')
    updateButtons(false)
    await enableDub()
  }

  async function pollStatus() {
    try {
      const response = await api(`/api/status/${encodeURIComponent(jobId)}`)
      const progress = await response.json()
      setProgress(progress.percent)
      setStatus(progress.message || `Đang xử lý ${progress.percent || 0}%`)
      if (progress.status === 'completed') {
        stopPolling()
        await loadAudio()
        return
      }
      if (progress.status === 'error' || progress.status === 'cancelled') {
        stopPolling()
        updateButtons(false)
        setStatus(progress.message || 'Không thể tạo audio', 'error')
        return
      }
      pollTimer = setTimeout(pollStatus, 1500)
    } catch (error) {
      setStatus(`Không kết nối được backend: ${error.message}`, 'error')
      updateButtons(false)
    }
  }

  async function createAudio() {
    const root = document.getElementById(ROOT_ID)
    try {
      stopPolling()
      stopDub({ removeAudio: true })
      const settings = await getSettings()
      const apiBase = cleanApiBase($('.vsa-api', root).value)
      const engine = $('.vsa-engine', root).value
      const voice = $('.vsa-voice', root).value
      await saveSettings({ apiBase, engine, voice })
      updateButtons(true)
      setProgress(1)
      setStatus('Đang gửi video tới backend...')
      const response = await api('/api/youtube/process', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: location.href,
          audio_only: true,
          online_mode: true,
          tts_engine: engine,
          tts_voice: voice,
          bg_volume: 0,
        }),
      })
      const result = await response.json()
      jobId = result.job_id
      await pollStatus()
    } catch (error) {
      updateButtons(false)
      setStatus(error.message, 'error')
    }
  }

  async function render() {
    if (document.getElementById(ROOT_ID) || !videoIdFromUrl()) return
    const settings = await getSettings()
    const root = document.createElement('section')
    root.id = ROOT_ID
    root.innerHTML = `
      <div class="vsa-head">
        <div><strong>Audio tiếng Việt</strong><span>Local · video-sub-ai</span></div>
        <button class="vsa-collapse" type="button" title="Thu gọn">−</button>
      </div>
      <div class="vsa-body">
        <label>Dịch vụ TTS
          <select class="vsa-engine">
            <option value="azure">Azure TTS</option>
            <option value="edge">Edge TTS</option>
            <option value="openai">OpenAI TTS</option>
          </select>
        </label>
        <label>Giọng đọc
          <select class="vsa-voice"></select>
        </label>
        <details>
          <summary>Cấu hình backend</summary>
          <label>Địa chỉ API<input class="vsa-api" type="url" spellcheck="false"></label>
        </details>
        <div class="vsa-actions">
          <button class="vsa-create" type="button">Tạo audio Việt</button>
          <button class="vsa-toggle" type="button" hidden>Bật audio Việt</button>
        </div>
        <div class="vsa-progress"><i class="vsa-progress-bar"></i></div>
        <p class="vsa-status">Sẵn sàng tạo audio cho video này</p>
      </div>`
    $('.vsa-api', root).value = settings.apiBase
    $('.vsa-engine', root).value = VOICES[settings.engine] ? settings.engine : DEFAULTS.engine
    const refreshVoices = (preferredVoice) => {
      const engine = $('.vsa-engine', root).value
      const voiceSelect = $('.vsa-voice', root)
      voiceSelect.replaceChildren(...VOICES[engine].map(([value, label]) => {
        const option = document.createElement('option')
        option.value = value
        option.textContent = label
        return option
      }))
      if (VOICES[engine].some(([value]) => value === preferredVoice)) voiceSelect.value = preferredVoice
    }
    refreshVoices(settings.voice)
    $('.vsa-engine', root).addEventListener('change', () => refreshVoices(null))
    $('.vsa-create', root).addEventListener('click', createAudio)
    $('.vsa-toggle', root).addEventListener('click', toggleDub)
    $('.vsa-collapse', root).addEventListener('click', () => {
      root.classList.toggle('is-collapsed')
      $('.vsa-collapse', root).textContent = root.classList.contains('is-collapsed') ? '+' : '−'
    })
    document.documentElement.appendChild(root)
  }

  function handleNavigation() {
    const nextId = videoIdFromUrl()
    if (nextId === currentVideoId) return
    currentVideoId = nextId
    stopPolling()
    stopDub({ removeAudio: true })
    jobId = null
    document.getElementById(ROOT_ID)?.remove()
    if (nextId) void render()
  }

  document.addEventListener('yt-navigate-finish', handleNavigation)
  const navTimer = setInterval(() => {
    if (typeof chrome !== 'undefined' && !chrome.runtime?.id) {
      clearInterval(navTimer)
      return
    }
    handleNavigation()
  }, 1000)
  handleNavigation()
})()
