/**
 * Extract a Google Drive file ID from a URL or return the raw ID.
 */
export function extractDriveFileId(url: string): string {
  if (!url) return ''
  if (!/[/.]/.test(url) && url.length > 15) return url
  const patterns = [
    /\/file\/d\/([a-zA-Z0-9_-]+)/,
    /\/d\/([a-zA-Z0-9_-]+)/,
    /\/folders\/([a-zA-Z0-9_-]+)/,
    /[?&]id=([a-zA-Z0-9_-]+)/,
  ]
  for (const p of patterns) {
    const m = url.match(p)
    if (m) return m[1]
  }
  return url
}

/**
 * Returns true if the MIME type is a video type (starts with "video/").
 */
export function isVideoMimeType(mimeType: string): boolean {
  return mimeType.startsWith('video/')
}

/**
 * Validates the upload form inputs.
 * Returns an array of error strings (empty array means valid).
 * Never throws, so it is safe to call with any combination of inputs.
 */
export function validateUploadForm(
  video: File | null,
  srt: File | null,
  audioOnly: boolean,
  ttsEngine: string,
): string[] {
  const errors: string[] = []

  if (srt === null) {
    errors.push('SRT file is required')
  } else if (!srt.name.endsWith('.srt')) {
    errors.push('File must be a .srt subtitle file')
  }

  if (!audioOnly) {
    if (video === null) {
      errors.push('Video file is required when not audio-only mode')
    } else if (!isVideoMimeType(video.type)) {
      errors.push('File must be a video (mp4, mkv, mov, avi)')
    }
  }

  const validEngines = ['edge', 'openai', 'azure']
  if (!validEngines.includes(ttsEngine)) {
    errors.push('Invalid TTS engine selected')
  }

  return errors
}
