import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { formatDuration, formatFileSize, formatDate } from './formatters'

/**
 * Property 18: Formatter.formatDuration is total for all non-negative integers
 * Validates: Requirements 12.1, 12.3, 12.4
 */
describe('formatDuration', () => {
  it('returns "00:00" for 0ms', () => {
    expect(formatDuration(0)).toBe('00:00')
  })

  it('returns "01:01" for 61000ms', () => {
    expect(formatDuration(61000)).toBe('01:01')
  })

  it('returns "00:30" for 30000ms', () => {
    expect(formatDuration(30000)).toBe('00:30')
  })

  it('returns "10:00" for 600000ms', () => {
    expect(formatDuration(600000)).toBe('10:00')
  })

  it('Property 18: formatDuration returns mm:ss pattern for all non-negative integers', () => {
    // Validates: Requirements 12.1, 12.3, 12.4
    fc.assert(
      fc.property(
        fc.nat({ max: 1_000_000_000 }), // non-negative integers up to ~277 hours
        (ms) => {
          let result: string
          // Must never throw
          expect(() => {
            result = formatDuration(ms)
          }).not.toThrow()

          result = formatDuration(ms)

          // Must match mm:ss pattern (mm can be more than 2 digits for very long durations)
          expect(result).toMatch(/^\d{2,}:\d{2}$/)

          // Seconds component must always be 00-59
          const parts = result.split(':')
          const seconds = parseInt(parts[1], 10)
          expect(seconds).toBeGreaterThanOrEqual(0)
          expect(seconds).toBeLessThanOrEqual(59)
        }
      )
    )
  })
})

describe('formatFileSize', () => {
  it('returns "500 B" for 500 bytes', () => {
    expect(formatFileSize(500)).toBe('500 B')
  })

  it('returns "1 KB" for 1024 bytes', () => {
    expect(formatFileSize(1024)).toBe('1 KB')
  })

  it('returns "1.5 KB" for 1536 bytes', () => {
    expect(formatFileSize(1536)).toBe('1.5 KB')
  })

  it('returns "1 MB" for 1048576 bytes', () => {
    expect(formatFileSize(1048576)).toBe('1 MB')
  })

  it('returns "1.2 MB" for ~1.2MB', () => {
    expect(formatFileSize(1258291)).toBe('1.2 MB')
  })

  it('never throws for non-negative byte values', () => {
    fc.assert(
      fc.property(
        fc.nat({ max: 10_000_000_000 }),
        (bytes) => {
          expect(() => formatFileSize(bytes)).not.toThrow()
          const result = formatFileSize(bytes)
          expect(typeof result).toBe('string')
          expect(result.length).toBeGreaterThan(0)
        }
      )
    )
  })
})

describe('formatDate', () => {
  it('formats a valid ISO date string', () => {
    const result = formatDate('2024-01-15T10:30:00Z')
    expect(result).toContain('2024')
    expect(result).toContain('15')
  })

  it('returns original string for invalid date', () => {
    expect(formatDate('not-a-date')).toBe('not-a-date')
  })
})
