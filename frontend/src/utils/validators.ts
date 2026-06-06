/**
 * Returns true if the MIME type is a video type (starts with "video/").
 */
export function isVideoMimeType(mimeType: string): boolean {
  return mimeType.startsWith('video/')
}

/**
 * Validates the upload form inputs.
 * Returns an array of error strings (empty array means valid).
 * Never throws — safe to call with any combination of inputs.
 */
export function validateUploadForm(
  video: File | null,
  srt: File | null,
  audioOnly: boolean,
  ttsEngine: string,
): string[] {
  const errors: string[] = []

  // SRT file validation
  if (srt === null) {
    errors.push('SRT file is required')
  } else if (!srt.name.endsWith('.srt')) {
    errors.push('File must be a .srt subtitle file')
  }

  // Video file validation (only required when not audio-only)
  if (!audioOnly) {
    if (video === null) {
      errors.push('Video file is required when not audio-only mode')
    } else if (!isVideoMimeType(video.type)) {
      errors.push('File must be a video (mp4, mkv, mov, avi)')
    }
  }

  // TTS engine validation
  const validEngines = ['edge', 'openai', 'azure']
  if (!validEngines.includes(ttsEngine)) {
    errors.push('Invalid TTS engine selected')
  }

  return errors
}
