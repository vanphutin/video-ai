import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { validateUploadForm, isVideoMimeType } from './validators'

/**
 * Property 1: validateUploadForm never throws
 * Validates: Requirements 2.20, 2.13, 2.14, 2.15, 2.16
 *
 * Property 2: validateUploadForm returns empty array for valid inputs
 * Validates: Requirements 2.20
 */

// Helpers to create minimal File-like objects
function makeFile(name: string, type: string): File {
  return new File(['content'], name, { type })
}

describe('isVideoMimeType', () => {
  it('returns true for video/mp4', () => {
    expect(isVideoMimeType('video/mp4')).toBe(true)
  })

  it('returns true for video/x-matroska', () => {
    expect(isVideoMimeType('video/x-matroska')).toBe(true)
  })

  it('returns false for image/png', () => {
    expect(isVideoMimeType('image/png')).toBe(false)
  })

  it('returns false for empty string', () => {
    expect(isVideoMimeType('')).toBe(false)
  })
})

describe('validateUploadForm', () => {
  describe('unit tests', () => {
    it('returns errors when srt is null', () => {
      const errors = validateUploadForm(null, null, false, 'edge')
      expect(errors).toContain('SRT file is required')
    })

    it('returns error when srt has wrong extension', () => {
      const srt = makeFile('subtitle.txt', 'text/plain')
      const errors = validateUploadForm(null, srt, false, 'edge')
      expect(errors).toContain('File must be a .srt subtitle file')
    })

    it('returns error when video is missing and not audio-only', () => {
      const srt = makeFile('subtitle.srt', 'text/plain')
      const errors = validateUploadForm(null, srt, false, 'edge')
      expect(errors).toContain('Video file is required when not audio-only mode')
    })

    it('returns error when video has invalid mime type', () => {
      const srt = makeFile('subtitle.srt', 'text/plain')
      const video = makeFile('document.pdf', 'application/pdf')
      const errors = validateUploadForm(video, srt, false, 'edge')
      expect(errors).toContain('File must be a video (mp4, mkv, mov, avi)')
    })

    it('returns error for invalid tts engine', () => {
      const srt = makeFile('subtitle.srt', 'text/plain')
      const video = makeFile('video.mp4', 'video/mp4')
      const errors = validateUploadForm(video, srt, false, 'invalid-engine')
      expect(errors).toContain('Invalid TTS engine selected')
    })

    it('returns empty array for valid inputs (not audio-only)', () => {
      const srt = makeFile('subtitle.srt', 'text/plain')
      const video = makeFile('video.mp4', 'video/mp4')
      const errors = validateUploadForm(video, srt, false, 'edge')
      expect(errors).toEqual([])
    })

    it('returns empty array for valid inputs (audio-only, no video needed)', () => {
      const srt = makeFile('subtitle.srt', 'text/plain')
      const errors = validateUploadForm(null, srt, true, 'openai')
      expect(errors).toEqual([])
    })

    it('accepts all valid tts engines', () => {
      const srt = makeFile('subtitle.srt', 'text/plain')
      const video = makeFile('video.mp4', 'video/mp4')
      for (const engine of ['edge', 'openai', 'azure']) {
        const errors = validateUploadForm(video, srt, false, engine)
        expect(errors).toEqual([])
      }
    })
  })

  describe('Property 1: validateUploadForm never throws', () => {
    // Validates: Requirements 2.20, 2.13, 2.14, 2.15, 2.16
    it('never throws for any combination of inputs', () => {
      const fileArb = fc.oneof(
        fc.constant(null),
        fc.record({
          name: fc.string({ minLength: 1, maxLength: 50 }),
          type: fc.string({ minLength: 0, maxLength: 50 }),
        }).map(({ name, type }) => makeFile(name, type))
      )

      const engineArb = fc.oneof(
        fc.constant('edge'),
        fc.constant('openai'),
        fc.constant('azure'),
        fc.string({ minLength: 0, maxLength: 20 })
      )

      fc.assert(
        fc.property(
          fileArb, fileArb, fc.boolean(), engineArb,
          (video, srt, audioOnly, ttsEngine) => {
            const result = validateUploadForm(
              video as File | null,
              srt as File | null,
              audioOnly,
              ttsEngine
            )
            expect(Array.isArray(result)).toBe(true)
            for (const err of result) {
              expect(typeof err).toBe('string')
            }
          }
        ),
        { numRuns: 50 }
      )
    })
  })

  describe('Property 2: validateUploadForm returns empty array for valid inputs', () => {
    // Validates: Requirements 2.20
    it('returns empty array for all valid input combinations', () => {
      const validEngines = ['edge', 'openai', 'azure'] as const
      const validVideoTypes = ['video/mp4', 'video/x-matroska', 'video/quicktime', 'video/avi']

      const validVideoArb = fc.oneof(
        ...validVideoTypes.map(type =>
          fc.string({ minLength: 1, maxLength: 30 }).map(name => makeFile(name + '.mp4', type))
        )
      )
      const validSrtArb = fc.string({ minLength: 1, maxLength: 30 }).map(
        name => makeFile(name + '.srt', 'text/plain')
      )
      const validEngineArb = fc.constantFrom(...validEngines)

      // Case 1: not audio-only
      fc.assert(
        fc.property(validVideoArb, validSrtArb, validEngineArb, (video, srt, engine) => {
          expect(validateUploadForm(video, srt, false, engine)).toEqual([])
        }),
        { numRuns: 25 }
      )

      // Case 2: audio-only
      fc.assert(
        fc.property(validSrtArb, validEngineArb, (srt, engine) => {
          expect(validateUploadForm(null, srt, true, engine)).toEqual([])
        }),
        { numRuns: 25 }
      )
    })
  })
})
