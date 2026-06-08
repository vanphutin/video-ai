import { useEffect, useRef, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faChevronDown, faChevronRight, faExclamationTriangle } from '@fortawesome/free-solid-svg-icons'
import { useDriveStore } from '../stores/driveStore'
import { Spinner } from './ui/Spinner'
import { Tooltip } from './ui/Tooltip'
import { formatDuration } from '../utils/formatters'
import type { LessonInfo, ChapterInfo } from '../types'

interface CourseScanPanelProps {
  folderId: string
  onSelectLesson: (lesson: LessonInfo, chapter: ChapterInfo) => void
}

export function CourseScanPanel({ folderId, onSelectLesson }: CourseScanPanelProps) {
  const { chapters, hasMore, scanLoading, scanCourse, loadMoreChapters } = useDriveStore()
  const [openChapters, setOpenChapters] = useState<Set<string>>(new Set())
  const lessonRefs = useRef<Map<string, HTMLButtonElement>>(new Map())

  useEffect(() => {
    scanCourse(folderId)
  }, [folderId, scanCourse])

  function toggleChapter(id: string) {
    setOpenChapters((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function handleLessonKeyDown(
    e: React.KeyboardEvent<HTMLButtonElement>,
    lesson: LessonInfo,
    chapter: ChapterInfo,
    allLessons: { lesson: LessonInfo; chapter: ChapterInfo }[],
    idx: number,
  ) {
    if (e.key === 'Enter') {
      e.preventDefault()
      onSelectLesson(lesson, chapter)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      const next = allLessons[idx + 1]
      if (next) lessonRefs.current.get(next.lesson.video_id)?.focus()
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      const prev = allLessons[idx - 1]
      if (prev) lessonRefs.current.get(prev.lesson.video_id)?.focus()
    }
  }

  const allLessons = chapters
    .filter((ch) => openChapters.has(ch.chapter_id))
    .flatMap((ch) => ch.lessons.map((l) => ({ lesson: l, chapter: ch })))

  if (scanLoading && chapters.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <Spinner />
        <p className="mt-3 text-sm" style={{ color: 'var(--text-muted)' }}>Scanning course...</p>
      </div>
    )
  }

  if (!scanLoading && chapters.length === 0) {
    return (
      <div className="rounded-xl py-8 text-center text-sm surface-panel" style={{ color: 'var(--text-muted)' }}>
        No course structure found in this folder.
      </div>
    )
  }

  return (
    <div className="space-y-2">
      {chapters.map((chapter) => {
        const isOpen = openChapters.has(chapter.chapter_id)
        return (
          <div key={chapter.chapter_id} className="overflow-hidden rounded-lg surface-panel">
            <button
              type="button"
              onClick={() => toggleChapter(chapter.chapter_id)}
              className="flex w-full items-center justify-between px-4 py-3 text-left"
              aria-expanded={isOpen}
            >
              <span className="min-w-0 truncate font-medium" style={{ color: 'var(--text-primary)' }}>{chapter.chapter_name}</span>
              <div className="flex shrink-0 items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                <span>{chapter.lesson_count} lessons</span>
                <FontAwesomeIcon icon={isOpen ? faChevronDown : faChevronRight} className="h-3 w-3" />
              </div>
            </button>

            {isOpen && (
              <ul style={{ borderTop: '1px solid var(--border)' }}>
                {chapter.lessons.map((lesson) => {
                  const flatIdx = allLessons.findIndex((l) => l.lesson.video_id === lesson.video_id)
                  return (
                    <li key={lesson.video_id}>
                      <button
                        ref={(el) => {
                          if (el) lessonRefs.current.set(lesson.video_id, el)
                          else lessonRefs.current.delete(lesson.video_id)
                        }}
                        type="button"
                        onClick={() => onSelectLesson(lesson, chapter)}
                        onKeyDown={(e) => handleLessonKeyDown(e, lesson, chapter, allLessons, flatIdx)}
                        className="flex w-full items-center justify-between px-4 py-2 text-left text-sm"
                      >
                        <span className="flex min-w-0 items-center gap-2 truncate" style={{ color: 'var(--text-secondary)' }}>
                          <span className="truncate">{lesson.video_name}</span>
                          {!lesson.srt_id && (
                            <Tooltip title="No SRT subtitle file found for this lesson">
                              <FontAwesomeIcon icon={faExclamationTriangle} className="h-3 w-3 shrink-0" style={{ color: 'var(--yellow)' }} />
                            </Tooltip>
                          )}
                        </span>
                        <span className="ml-2 shrink-0 text-xs" style={{ color: 'var(--text-muted)' }}>
                          {lesson.duration_ms != null ? formatDuration(lesson.duration_ms) : '--:--'}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )
      })}

      {hasMore && (
        <button
          type="button"
          onClick={loadMoreChapters}
          disabled={scanLoading}
          className="w-full rounded-lg border border-dashed py-3 text-sm disabled:cursor-not-allowed disabled:opacity-50"
          style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
        >
          {scanLoading ? 'Loading...' : 'Load more chapters'}
        </button>
      )}
    </div>
  )
}
