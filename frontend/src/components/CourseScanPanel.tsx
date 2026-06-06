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
      if (next) {
        const key = next.lesson.video_id
        lessonRefs.current.get(key)?.focus()
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      const prev = allLessons[idx - 1]
      if (prev) {
        const key = prev.lesson.video_id
        lessonRefs.current.get(key)?.focus()
      }
    }
  }

  // Flatten all lessons for arrow-key navigation
  const allLessons = chapters
    .filter((ch) => openChapters.has(ch.chapter_id))
    .flatMap((ch) => ch.lessons.map((l) => ({ lesson: l, chapter: ch })))

  if (scanLoading && chapters.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <Spinner />
        <p className="mt-3 text-sm text-gray-500">Scanning course...</p>
      </div>
    )
  }

  if (!scanLoading && chapters.length === 0) {
    return (
      <div className="py-8 text-center text-sm text-gray-500">
        No course structure found in this folder.
      </div>
    )
  }

  return (
    <div className="space-y-2">
      {chapters.map((chapter) => {
        const isOpen = openChapters.has(chapter.chapter_id)
        return (
          <div key={chapter.chapter_id} className="rounded-lg border border-gray-200 bg-white">
            {/* Chapter header */}
            <button
              type="button"
              onClick={() => toggleChapter(chapter.chapter_id)}
              className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-indigo-500"
              aria-expanded={isOpen}
            >
              <span className="font-medium text-gray-900">{chapter.chapter_name}</span>
              <div className="flex items-center gap-2 text-xs text-gray-500">
                <span>{chapter.lesson_count} lessons</span>
                <FontAwesomeIcon
                  icon={isOpen ? faChevronDown : faChevronRight}
                  className="h-3 w-3"
                />
              </div>
            </button>

            {/* Lessons */}
            {isOpen && (
              <ul className="border-t border-gray-100">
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
                        className="flex w-full items-center justify-between px-4 py-2 text-left text-sm hover:bg-indigo-50 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-indigo-500"
                      >
                        <span className="flex items-center gap-2 truncate text-gray-700">
                          {lesson.video_name}
                          {!lesson.srt_id && (
                            <Tooltip title="No SRT subtitle file found for this lesson">
                              <FontAwesomeIcon
                                icon={faExclamationTriangle}
                                className="h-3 w-3 text-yellow-500 shrink-0"
                              />
                            </Tooltip>
                          )}
                        </span>
                        {lesson.duration_ms != null && (
                          <span className="ml-2 shrink-0 text-xs text-gray-400">
                            {formatDuration(lesson.duration_ms)}
                          </span>
                        )}
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )
      })}

      {/* Load more */}
      {hasMore && (
        <button
          type="button"
          onClick={loadMoreChapters}
          disabled={scanLoading}
          className="w-full rounded-lg border border-dashed border-gray-300 py-3 text-sm text-gray-500 hover:border-indigo-400 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {scanLoading ? 'Loading...' : 'Load more chapters'}
        </button>
      )}
    </div>
  )
}
