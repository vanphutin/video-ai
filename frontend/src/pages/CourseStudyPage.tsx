import { useEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import {
  faChevronDown,
  faChevronRight,
  faCircleCheck,
  faCirclePlay,
  faClock,
  faFolder,
  faFolderOpen,
  faPlus,
  faSpinner,
  faTriangleExclamation,
} from '@fortawesome/free-solid-svg-icons'
import { TTSVoiceSelector } from '../components/TTSVoiceSelector'
import { ProgressCard } from '../components/ProgressCard'
import { QueuePanel } from '../components/QueuePanel'
import { LearningHub } from '../components/LearningHub'
import { Modal } from '../components/ui/Modal'
import { ITTermsDrawer } from '../components/learning/ITTermsDrawer'
import { useCourseStore, lessonKey } from '../stores/courseStore'
import { useJobStore } from '../stores/jobStore'
import { useLearnStore } from '../stores/learnStore'
import { useQueueStore } from '../stores/queueStore'
import { processDriveFiles } from '../api/drive'
import { getJobStatus, getTranslationPreview } from '../api/processing'
import { formatDuration as formatDurationMs } from '../utils/formatters'
import { DEFAULT_TTS_ENGINE, DEFAULT_TTS_VOICE } from '../utils/voices'
import type { ChapterInfo, LessonInfo, TranslationPreviewResponse, TTSEngine } from '../types'

interface FlatLesson {
  chapter: ChapterInfo
  lesson: LessonInfo
}

const BTN = 'rounded-lg px-3 py-2 text-sm font-semibold transition-all disabled:opacity-50'
const PANEL = { background: 'var(--bg-surface)', border: '1px solid var(--border)' }

function formatLessonDuration(ms: number | null) {
  return typeof ms === 'number' && ms >= 0 ? formatDurationMs(ms) : '--:--'
}

function storageKey(folderId: string, suffix: string) {
  return `vidlearn_course_${suffix}_${folderId}`
}

function getLastCourse(): { folderId: string; folderName?: string } | null {
  try {
    const saved = JSON.parse(localStorage.getItem('vidlearn_last_course') || '{}') as { folderId?: string; folderName?: string }
    return saved.folderId ? { folderId: saved.folderId, folderName: saved.folderName } : null
  } catch {
    return null
  }
}

export function CourseStudyPage() {
  const { folderId: routeFolderId } = useParams<{ folderId: string }>()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const course = useCourseStore()
  const jobStore = useJobStore()
  const learnStore = useLearnStore()
  const queueStore = useQueueStore()

  const audioOnly = false
  const [ttsEngine, setTtsEngine] = useState<TTSEngine>(DEFAULT_TTS_ENGINE)
  const [ttsVoice, setTtsVoice] = useState<string | null>(DEFAULT_TTS_VOICE)
  const [processingJobId, setProcessingJobId] = useState<string | null>(null)
  const [resultJobId, setResultJobId] = useState<string | null>(null)
  const [resultAudioOnly, setResultAudioOnly] = useState(false)
  const [learningOpen, setLearningOpen] = useState(false)
  const [startSessionOpen, setStartSessionOpen] = useState(false)
  const [termsDrawerOpen, setTermsDrawerOpen] = useState(false)
  const [focusMode, setFocusMode] = useState(false)
  const [changeVoiceOpen, setChangeVoiceOpen] = useState(false)
  const [voiceChanging, setVoiceChanging] = useState(false)
  const [changeEngine, setChangeEngine] = useState<TTSEngine>(DEFAULT_TTS_ENGINE)
  const [changeVoice, setChangeVoice] = useState<string | null>(DEFAULT_TTS_VOICE)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [translationPreview, setTranslationPreview] = useState<TranslationPreviewResponse | null>(null)
  const [expandedChapters, setExpandedChapters] = useState<Set<string>>(new Set())
  const [priorityPickerOpen, setPriorityPickerOpen] = useState(false)
  const [pendingPriorityChapters, setPendingPriorityChapters] = useState<ChapterInfo[]>([])
  const [priorityChapterIds, setPriorityChapterIds] = useState<string[]>([])
  const lastCourse = useMemo(() => getLastCourse(), [])
  const folderId = routeFolderId || lastCourse?.folderId || ''
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const initialFolderId = routeFolderId || lastCourse?.folderId
    if (!initialFolderId) return 420
    const saved = Number(localStorage.getItem(storageKey(initialFolderId, 'sidebar_width')))
    return Number.isFinite(saved) && saved >= 320 && saved <= 760 ? saved : 420
  })

  const completionHandled = useRef<Set<string>>(new Set())
  const folderName = params.get('name') || lastCourse?.folderName || undefined

  useEffect(() => {
    if (!routeFolderId && lastCourse?.folderId) {
      const query = lastCourse.folderName ? `?name=${encodeURIComponent(lastCourse.folderName)}` : ''
      navigate(`/course/${encodeURIComponent(lastCourse.folderId)}${query}`, { replace: true })
      return
    }
    if (folderId) course.loadCourse(folderId, folderName)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folderId, routeFolderId])

  const flatLessons = useMemo<FlatLesson[]>(
    () => course.chapters.flatMap((chapter) => chapter.lessons.map((lesson) => ({ chapter, lesson }))),
    [course.chapters],
  )

  const completedCount = useMemo(() => {
    const progress = course.progress
    if (!progress) return 0
    return flatLessons.filter(({ chapter, lesson }) => progress.lessons[lessonKey(chapter.chapter_id, lesson.video_id)]?.state === 'completed').length
  }, [course.progress, flatLessons])

  const activeQueueByLesson = useMemo(() => {
    const map = new Map<string, (typeof queueStore.queue)[number]>()
    for (const item of queueStore.queue) {
      if (item.type !== 'course' || !item.chapterId || !item.videoId) continue
      if (item.status !== 'pending' && item.status !== 'processing') continue
      map.set(lessonKey(item.chapterId, item.videoId), item)
    }
    return map
  }, [queueStore.queue])

  const active = course.activeLesson
  const activeChapter = active ? course.chapters.find((chapter) => chapter.chapter_id === active.chapterId) : null
  const activeJob = processingJobId ? jobStore.activeJobs[processingJobId] : null
  const activeProgress = active && course.progress?.lessons[lessonKey(active.chapterId, active.lesson.video_id)]
  const activeQueueItem = active ? activeQueueByLesson.get(lessonKey(active.chapterId, active.lesson.video_id)) : null
  const canProcess = !!active && !!active.lesson.srt_id && (audioOnly || !!active.lesson.video_id)
  const progressPercent = flatLessons.length ? Math.round((completedCount / flatLessons.length) * 100) : 0
  const resultUrl = resultJobId ? `/api/download/${resultJobId}` : ''
  const chapterQueueActive = course.chapterQueueRunning || Object.values(course.loadingChapterIds).some(Boolean)

  useEffect(() => {
    if (!folderId || course.chapters.length === 0) return

    let nextExpanded = new Set<string>()
    const savedExpanded = localStorage.getItem(storageKey(folderId, 'expanded_v2'))
    if (savedExpanded) {
      try {
        const parsed = JSON.parse(savedExpanded) as string[]
        nextExpanded = new Set(parsed)
      } catch {
        nextExpanded = new Set<string>()
      }
    }
    const timer = window.setTimeout(() => setExpandedChapters(nextExpanded), 0)

    if (!course.activeLesson) {
      const savedActive = localStorage.getItem(storageKey(folderId, 'active'))
      if (savedActive) {
        const match = flatLessons.find(({ chapter, lesson }) => lessonKey(chapter.chapter_id, lesson.video_id) === savedActive)
        if (match) {
          course.selectLesson(match.chapter.chapter_id, match.chapter.chapter_name, match.lesson)
          const progress = course.progress?.lessons[savedActive]
          if (progress?.job_id) void playCompletedJob(progress.job_id, match.chapter.chapter_id, match.lesson.video_id)
        }
      }
    }
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folderId, course.chapters.length, flatLessons.length])

  useEffect(() => {
    if (!folderId || course.chapters.length === 0) return
    localStorage.setItem(storageKey(folderId, 'expanded_v2'), JSON.stringify([...expandedChapters]))
  }, [expandedChapters, folderId, course.chapters.length])

  useEffect(() => {
    if (!folderId) return
    localStorage.setItem(storageKey(folderId, 'sidebar_width'), String(sidebarWidth))
  }, [folderId, sidebarWidth])

  useEffect(() => {
    if (!activeJob || !active || !processingJobId) return
    if (activeJob.status === 'cancelled' || activeJob.status === 'error') {
      const timer = window.setTimeout(() => setProcessingJobId(null), 0)
      return () => window.clearTimeout(timer)
    }
    if (activeJob.status !== 'completed' || completionHandled.current.has(processingJobId)) return

    completionHandled.current.add(processingJobId)
    course.markCompleted(active.chapterId, active.lesson.video_id, processingJobId).catch(() => {
      toast.error('Could not save lesson progress')
    })
    setResultJobId(processingJobId)
    setResultAudioOnly(activeJob.audio_only ?? audioOnly)
    setProcessingJobId(null)
  }, [activeJob, active, processingJobId, course, audioOnly])

  useEffect(() => {
    const onCompleted = (event: Event) => {
      const detail = (event as CustomEvent<{ chapterId?: string; videoId?: string; jobId?: string }>).detail
      if (!detail?.chapterId || !detail.videoId || !detail.jobId) return
      const belongsToOpenCourse = course.chapters.some((chapter) => (
        chapter.chapter_id === detail.chapterId &&
        chapter.lessons.some((lesson) => lesson.video_id === detail.videoId)
      ))
      if (!belongsToOpenCourse) return

      void course.markCompleted(detail.chapterId, detail.videoId, detail.jobId)
      if (active?.chapterId === detail.chapterId && active.lesson.video_id === detail.videoId) {
        void playCompletedJob(detail.jobId, detail.chapterId, detail.videoId)
        setLearningOpen(false)
      }
    }

    window.addEventListener('vidlearn:courseJobCompleted', onCompleted)
    return () => window.removeEventListener('vidlearn:courseJobCompleted', onCompleted)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course.chapters, active])

  function toggleChapter(chapterId: string) {
    const chapter = course.chapters.find((item) => item.chapter_id === chapterId)
    if (chapter && chapter.lessons_loaded === false) {
      void course.loadChapterLessons(chapter.chapter_id, chapter.chapter_name)
    }

    setExpandedChapters((prev) => {
      const next = new Set(prev)
      if (next.has(chapterId)) next.delete(chapterId)
      else next.add(chapterId)
      return next
    })
  }

  function expandLoadedChapters() {
    setExpandedChapters(new Set(
      course.chapters
        .filter((chapter) => chapter.lessons_loaded !== false)
        .map((chapter) => chapter.chapter_id),
    ))
  }

  function collapseAllChapters() {
    setExpandedChapters(new Set())
  }

  async function handleLoadMoreChapters() {
    const loaded = await course.loadMoreChapters()
    const currentChapters = useCourseStore.getState().chapters
    const unloadedChapters = currentChapters.filter((chapter) => chapter.lessons_loaded === false)

    if (loaded.length === 0 && unloadedChapters.length === 0) return

    setPendingPriorityChapters(unloadedChapters)
    setPriorityChapterIds(unloadedChapters.slice(0, 1).map((chapter) => chapter.chapter_id))
    setPriorityPickerOpen(true)
  }

  function togglePriorityChapter(chapterId: string) {
    setPriorityChapterIds((current) => {
      if (current.includes(chapterId)) {
        return current.filter((id) => id !== chapterId)
      }
      if (current.length >= 3) {
        toast.error('Select up to 3 priority chapters')
        return current
      }
      return [...current, chapterId]
    })
  }

  function startPriorityChapterQueue(priorityIds = priorityChapterIds) {
    if (pendingPriorityChapters.length === 0) return
    setPriorityPickerOpen(false)
    void course.loadChapterLessonsQueue(pendingPriorityChapters, priorityIds)
    setPendingPriorityChapters([])
    setPriorityChapterIds([])
  }

  function closePriorityPicker() {
    setPriorityPickerOpen(false)
    setPendingPriorityChapters([])
    setPriorityChapterIds([])
  }

  function handleSelectLesson(chapter: ChapterInfo, lesson: LessonInfo) {
    course.selectLesson(chapter.chapter_id, chapter.chapter_name, lesson)
    if (folderId) localStorage.setItem(storageKey(folderId, 'active'), lessonKey(chapter.chapter_id, lesson.video_id))
    const progress = course.progress?.lessons[lessonKey(chapter.chapter_id, lesson.video_id)]
    setLearningOpen(false)
    if (progress?.job_id) void playCompletedJob(progress.job_id, chapter.chapter_id, lesson.video_id)
    else {
      setResultJobId(null)
      setProcessingJobId(null)
    }
  }

  async function handleProcessLesson(customTerms?: string[]) {
    if (!active) return
    if (!active.lesson.srt_id) {
      toast.error('This lesson has no SRT file')
      return
    }

    try {
      const response = await processDriveFiles({
        video_id_or_url: audioOnly ? '' : active.lesson.video_id,
        srt_id_or_url: active.lesson.srt_id,
        source_type: 'explorer',
        audio_only: audioOnly,
        tts_engine: ttsEngine,
        tts_voice: ttsVoice,
        custom_preserved_terms: customTerms,
      })
      completionHandled.current.delete(response.job_id)
      jobStore.startJob(response.job_id)
      jobStore.subscribeSSE(response.job_id)
      setProcessingJobId(response.job_id)
      setResultJobId(null)
      setLearningOpen(false)
      toast.success('Lesson processing started')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not process lesson')
    }
  }

  function addLessonToQueue(chapter: ChapterInfo, lesson: LessonInfo) {
    if (!lesson.srt_id) {
      toast.error('This lesson has no SRT file')
      return
    }

    const key = lessonKey(chapter.chapter_id, lesson.video_id)
    if (activeQueueByLesson.has(key)) {
      toast.error('This lesson is already in the queue')
      return
    }

    queueStore.addToQueue({
      name: lesson.video_name,
      type: 'course',
      videoId: lesson.video_id,
      srtId: lesson.srt_id,
      chapterId: chapter.chapter_id,
      sourceType: 'explorer',
      audioOnly,
      ttsEngine,
      ttsVoice,
    })
    toast.success('Added lesson to queue')
  }

  async function playCompletedJob(jobId: string, chapterId?: string, videoId?: string) {
    try {
      const status = await getJobStatus(jobId)
      setResultAudioOnly(status.audio_only ?? false)
      setResultJobId(jobId)
    } catch {
      if (chapterId && videoId) {
        await course.removeCompleted(chapterId, videoId)
      }
      setResultAudioOnly(false)
      setResultJobId(null)
      toast.error('Converted video no longer exists')
    }
  }

  function playNextLesson() {
    if (!active) return
    const idx = flatLessons.findIndex(({ chapter, lesson }) => (
      chapter.chapter_id === active.chapterId && lesson.video_id === active.lesson.video_id
    ))
    const next = flatLessons[idx + 1]
    if (next) handleSelectLesson(next.chapter, next.lesson)
  }

  async function downloadNotes() {
    if (!resultJobId) return
    try {
      await learnStore.loadContent(resultJobId)
      const content = useLearnStore.getState().content[resultJobId]
      if (!content) throw new Error('No learning content')

      const lines = [
        `# ${active?.lesson.video_name ?? 'Lesson notes'}`,
        '',
        '## Summary',
        content.summary,
        '',
        '## Review points',
        ...content.review_points.map((item) => `- ${item}`),
        '',
        '## Highlights',
        ...content.highlights.map((item) => `- ${item}`),
        '',
        '## IT terms',
        ...content.it_terms.map((item) => `- **${item.term}**: ${item.definition}`),
      ]
      const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${active?.lesson.video_name ?? resultJobId}.md`.replace(/[\\/:*?"<>|]+/g, '_')
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)
    } catch {
      toast.error('Could not download notes')
    }
  }

  async function submitChangeVoice() {
    if (!resultJobId) return
    setVoiceChanging(true)
    try {
      completionHandled.current.delete(resultJobId)
      await jobStore.changeVoice(resultJobId, { tts_engine: changeEngine, tts_voice: changeVoice })
      jobStore.startJob(resultJobId)
      jobStore.subscribeSSE(resultJobId)
      setProcessingJobId(resultJobId)
      setResultJobId(null)
      setLearningOpen(false)
      setChangeVoiceOpen(false)
      toast.success('Voice change started')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not change voice')
    } finally {
      setVoiceChanging(false)
    }
  }

  function openChangeVoiceModal() {
    setChangeEngine(ttsEngine)
    setChangeVoice(ttsVoice)
    setChangeVoiceOpen(true)
  }

  async function openTranslationPreview(jobId?: string | null) {
    if (!jobId) return
    try {
      const preview = await getTranslationPreview(jobId)
      setTranslationPreview(preview)
      setPreviewOpen(true)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Translation preview is not available yet')
    }
  }

  async function deleteConvertedVideo() {
    if (!active || !resultJobId) return
    if (!window.confirm('Delete the converted video/audio from the server? This cannot be undone.')) return

    try {
      await jobStore.deleteJob(resultJobId)
      await course.removeCompleted(active.chapterId, active.lesson.video_id)
      setResultJobId(null)
      setLearningOpen(false)
      toast.success('Converted video deleted')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete converted video')
    }
  }

  function beginResize(event: ReactMouseEvent<HTMLDivElement>) {
    event.preventDefault()
    const startX = event.clientX
    const startWidth = sidebarWidth

    const onMove = (moveEvent: MouseEvent) => {
      const next = Math.min(760, Math.max(320, startWidth + moveEvent.clientX - startX))
      setSidebarWidth(next)
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  if (!folderId) {
    return <p className="text-sm" style={{ color: 'var(--red)' }}>Missing folder ID.</p>
  }

  if (course.loading && course.chapters.length === 0) {
    return (
      <div className="course-study-page min-h-screen p-6 space-y-6 bg-transparent">
        {/* Header Skeleton */}
        <header className="flex justify-between items-center pb-4 border-b border-white/10 animate-pulse">
          <div className="space-y-2">
            <div className="h-4 w-24 bg-white/10 rounded-full" />
            <div className="h-8 w-64 bg-white/10 rounded-lg" />
            <div className="h-3 w-40 bg-white/10 rounded-full" />
          </div>
          <div className="flex gap-2">
            <div className="h-10 w-24 bg-white/10 rounded-lg" />
            <div className="h-10 w-20 bg-white/10 rounded-lg" />
          </div>
        </header>

        {/* Layout Skeleton */}
        <div className="grid grid-cols-[360px_1fr] gap-6 flex-1 h-[calc(100vh-180px)]">
          {/* Sidebar Skeleton */}
          <aside className="rounded-xl border border-white/10 bg-white/5 p-4 space-y-4 animate-pulse">
            <div className="h-6 w-1/3 bg-white/10 rounded-lg" />
            <div className="space-y-3">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="flex items-center gap-3 p-3 rounded-lg bg-white/5 border border-white/5">
                  <div className="h-4 w-4 bg-white/10 rounded-full" />
                  <div className="h-4 w-4 bg-white/10 rounded" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-3/4 bg-white/10 rounded-full" />
                    <div className="h-2.5 w-1/2 bg-white/10 rounded-full" />
                  </div>
                </div>
              ))}
            </div>
          </aside>

          {/* Main Content Skeleton */}
          <main className="rounded-xl border border-white/10 bg-white/5 p-6 space-y-6 animate-pulse">
            <div className="space-y-3">
              <div className="h-4 w-32 bg-white/10 rounded-full" />
              <div className="h-8 w-[450px] bg-white/10 rounded-lg" />
              <div className="h-3.5 w-60 bg-white/10 rounded-full" />
            </div>

            {/* Simulated Player Box */}
            <div className="aspect-video w-full max-h-[420px] rounded-xl bg-white/5 border border-white/10 flex items-center justify-center">
              <div className="h-16 w-16 rounded-full bg-white/10 flex items-center justify-center">
                <div className="h-0 w-0 border-t-8 border-t-transparent border-l-[14px] border-l-white/40 border-b-8 border-b-transparent translate-x-0.5" />
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <div className="h-10 w-32 bg-white/10 rounded-lg" />
              <div className="h-10 w-32 bg-white/10 rounded-lg" />
              <div className="h-10 w-40 bg-white/10 rounded-lg" />
            </div>
          </main>
        </div>
      </div>
    )
  }

  return (
    <div className={`course-study-page ${focusMode ? 'course-study-focus' : ''}`}>
      <header className="course-study-header">
        <div className="min-w-0">
          <button type="button" onClick={() => navigate('/drive')} className="course-back-button">
            Back to Drive
          </button>
          <h1>{course.folderName || 'Course'}</h1>
          <p>{completedCount}/{flatLessons.length} lessons completed - {progressPercent}%</p>
        </div>
        <div className="course-header-actions">
          <button type="button" onClick={() => course.refreshCourse()} className={BTN}>
            Refresh
          </button>
          <button type="button" onClick={() => setFocusMode((value) => !value)} className={BTN}>
            {focusMode ? 'Exit focus' : 'Focus'}
          </button>
          <button type="button" onClick={() => course.resetProgress()} className={`${BTN} danger`}>
            Reset progress
          </button>
        </div>
      </header>

      <div className="course-progress-track">
        <div style={{ width: `${progressPercent}%` }} />
      </div>

      <div className="course-study-shell" style={{ gridTemplateColumns: `${sidebarWidth}px 6px minmax(0, 1fr)` }}>
        <aside className="course-sidebar">
          <section className="course-lesson-list" style={PANEL}>
            <div className="course-sidebar-toolbar">
              <button type="button" onClick={expandLoadedChapters} disabled={course.chapters.every((chapter) => chapter.lessons_loaded === false)}>
                Expand loaded
              </button>
              <button type="button" onClick={collapseAllChapters} disabled={expandedChapters.size === 0}>
                Collapse all
              </button>
            </div>
            {chapterQueueActive && (
              <button type="button" onClick={() => course.cancelChapterLessonsQueue()} className="course-cancel-chapter-queue">
                <FontAwesomeIcon icon={faSpinner} className="spin-icon" />
                Cancel chapter queue
              </button>
            )}

            {course.chapters.map((chapter) => {
              const expanded = expandedChapters.has(chapter.chapter_id)
              const lessonsLoaded = chapter.lessons_loaded !== false
              const chapterLoading = course.loadingChapterIds[chapter.chapter_id]
              const chapterDone = chapter.lessons.filter((lesson) => course.progress?.lessons[lessonKey(chapter.chapter_id, lesson.video_id)]?.state === 'completed').length
              return (
                <div key={chapter.chapter_id} className="course-chapter">
                  <button type="button" onClick={() => toggleChapter(chapter.chapter_id)} className="course-chapter-toggle">
                    <span className="chapter-chevron">
                      <FontAwesomeIcon icon={expanded ? faChevronDown : faChevronRight} />
                    </span>
                    <span className="chapter-folder">
                      <FontAwesomeIcon icon={expanded ? faFolderOpen : faFolder} />
                    </span>
                    <strong>{chapter.chapter_name}</strong>
                    <small>
                      {lessonsLoaded ? `${chapterDone}/${chapter.lessons.length}` : (
                        <>
                          <FontAwesomeIcon icon={chapterLoading ? faSpinner : faClock} className={chapterLoading ? 'spin-icon' : ''} />
                          {chapterLoading ? ' Loading' : ' Queued'}
                        </>
                      )}
                    </small>
                  </button>

                  {expanded && !lessonsLoaded && (
                    <div className="course-lesson-item" style={{ cursor: 'wait', opacity: 0.75 }}>
                      <span className="lesson-state">
                        <FontAwesomeIcon icon={chapterLoading ? faSpinner : faClock} className={chapterLoading ? 'spin-icon' : ''} />
                      </span>
                      <span className="lesson-main">
                        <span className="lesson-title">{chapterLoading ? 'Loading lessons...' : 'Queued for loading...'}</span>
                        <span className="lesson-meta">This chapter will appear as soon as Drive returns its files.</span>
                      </span>
                    </div>
                  )}

                  {expanded && chapter.lessons.map((lesson) => {
                    const key = lessonKey(chapter.chapter_id, lesson.video_id)
                    const done = course.progress?.lessons[key]?.state === 'completed'
                    const queueItem = done ? undefined : activeQueueByLesson.get(key)
                    const queued = !!queueItem
                    const selected = active?.chapterId === chapter.chapter_id && active.lesson.video_id === lesson.video_id
                    const duration = formatLessonDuration(lesson.duration_ms)
                    return (
                      <button
                        key={lesson.video_id}
                        type="button"
                        onClick={() => handleSelectLesson(chapter, lesson)}
                        className={`course-lesson-item ${selected ? 'active' : ''}`}
                      >
                        <span className={`lesson-state ${done ? 'done' : lesson.srt_id ? '' : 'missing'}`}>
                          <FontAwesomeIcon icon={done ? faCircleCheck : lesson.srt_id ? faCirclePlay : faTriangleExclamation} />
                        </span>
                        <span className="lesson-main">
                          <span className="lesson-title">{lesson.video_name}</span>
                          <span className="lesson-meta">
                            {done ? 'Completed' : queueItem ? `${queueItem.status === 'processing' ? 'Processing' : 'Queued'} - ${queueItem.message}` : lesson.srt_id ? 'Not started' : 'Missing SRT'}
                          </span>
                          {queueItem && (
                            <span className="lesson-queue-progress">
                              <span style={{ width: `${queueItem.progress}%` }} />
                            </span>
                          )}
                        </span>
                        <span className="lesson-tools">
                          <span className="lesson-lang">EN</span>
                          <span className="lesson-duration">{duration}</span>
                          {!done && (
                            <span
                              role="button"
                              tabIndex={0}
                              title={queued ? 'Already in queue' : 'Add to queue'}
                              className={`lesson-queue ${queued ? 'disabled' : ''}`}
                              onClick={(event) => {
                                event.stopPropagation()
                                if (queued) return
                                addLessonToQueue(chapter, lesson)
                              }}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter' || event.key === ' ') {
                                  event.preventDefault()
                                  event.stopPropagation()
                                  if (queued) return
                                  addLessonToQueue(chapter, lesson)
                                }
                              }}
                            >
                              <FontAwesomeIcon icon={queued ? faClock : faPlus} />
                            </span>
                          )}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )
            })}

            {course.hasMore && (
              <button type="button" onClick={() => void handleLoadMoreChapters()} disabled={course.loadingMore} className="course-load-more">
                {course.loadingMore ? 'Loading...' : 'Load more chapters'}
              </button>
            )}
          </section>

          <section className="course-sidebar-queue">
            <QueuePanel />
          </section>
        </aside>

        <div className="course-resizer" onMouseDown={beginResize} />

        <main className="course-main">
          {!active ? (
            <section className="course-welcome" style={PANEL}>
              <div className="welcome-play">&gt;</div>
              <h2>Welcome to your course</h2>
              <p>Select a lesson from the left playlist. Completed lessons play immediately, and new lessons enter the processing flow.</p>
            </section>
          ) : (
            <section className="course-workspace" style={PANEL}>
              <div className="course-workspace-header">
                <div className="min-w-0">
                  <p>{active.chapterName}</p>
                  <h2>{active.lesson.video_name}</h2>
                  <span>{active.lesson.srt_name || 'No SRT file found for this lesson'}</span>
                </div>
                <div className="course-workspace-actions">
                  {activeProgress?.job_id && (
                    <button type="button" onClick={() => void playCompletedJob(activeProgress.job_id, active.chapterId, active.lesson.video_id)} className={BTN}>
                      Play again
                    </button>
                  )}
                  <button type="button" onClick={() => activeChapter && addLessonToQueue(activeChapter, active.lesson)} disabled={!canProcess || !activeChapter || !!activeQueueItem} className={BTN}>
                    {activeQueueItem ? 'In queue' : 'Add queue'}
                  </button>
                  <button type="button" onClick={() => setStartSessionOpen(true)} disabled={!canProcess || !!processingJobId} className={`${BTN} primary`}>
                    {processingJobId ? 'Processing...' : 'Start lesson'}
                  </button>
                </div>
              </div>

              {activeJob && (
                <div className="course-progress-view">
                  <ProgressCard
                    jobId={activeJob.job_id}
                    percent={activeJob.percent}
                    message={activeJob.message}
                    status={activeJob.status}
                    audioOnly={audioOnly}
                    logs={activeJob.logs}
                    onCancel={() => jobStore.cancelJob(activeJob.job_id)}
                    onDownload={() => jobStore.downloadJob(activeJob.job_id, audioOnly)}
                    onLearn={() => setLearningOpen(true)}
                    onChangeVoice={openChangeVoiceModal}
                    onPreview={() => void openTranslationPreview(activeJob.job_id)}
                  />
                </div>
              )}

              {resultJobId ? (
                <div className={`course-player-workspace ${learningOpen ? 'with-learning' : ''}`}>
                  <div className="course-player-pane">
                    <div className="course-player-frame">
                      {resultAudioOnly ? (
                        <audio src={resultUrl} controls onEnded={playNextLesson} />
                      ) : (
                        <video src={resultUrl} controls onEnded={playNextLesson} />
                      )}
                    </div>
                    <div className="course-player-actions">
                      <button type="button" onClick={() => jobStore.downloadJob(resultJobId, resultAudioOnly)} className={BTN}>
                        Download
                      </button>
                      <button type="button" onClick={openChangeVoiceModal} className={BTN}>
                        Change voice
                      </button>
                      <button type="button" onClick={() => void openTranslationPreview(resultJobId)} className={BTN}>
                        Translation preview
                      </button>
                      <button type="button" onClick={() => void deleteConvertedVideo()} className={`${BTN} danger`}>
                        Delete video
                      </button>
                      <button type="button" onClick={() => setLearningOpen((value) => !value)} className={BTN}>
                        {learningOpen ? 'Hide learning' : 'Learning'}
                      </button>
                      <button type="button" onClick={() => void downloadNotes()} className={BTN}>
                        Notes .md
                      </button>
                      <button type="button" onClick={playNextLesson} className={`${BTN} primary`}>
                        Next lesson
                      </button>
                    </div>
                  </div>

                  {learningOpen && (
                    <aside className="course-learning-pane">
                      <LearningHub jobId={resultJobId} />
                    </aside>
                  )}
                </div>
              ) : !activeJob ? (
                <div className="course-ready-state">
                  <div>&gt;</div>
                  <p>Lesson is ready. Start processing, add it to queue, or replay it if it already has progress.</p>
                </div>
              ) : null}
            </section>
          )}
        </main>
      </div>

      <Modal open={priorityPickerOpen} onClose={closePriorityPicker} title="Prioritize chapter loading" size="md">
        <div className="space-y-4">
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            Select up to 3 unloaded chapters to load first. The remaining unloaded chapters will continue loading in the background.
          </p>

          <div className="priority-chapter-list">
            {pendingPriorityChapters.map((chapter) => {
              const selected = priorityChapterIds.includes(chapter.chapter_id)
              return (
                <button
                  key={chapter.chapter_id}
                  type="button"
                  onClick={() => togglePriorityChapter(chapter.chapter_id)}
                  className={`priority-chapter-option ${selected ? 'selected' : ''}`}
                >
                  <span className="priority-check">{selected ? <FontAwesomeIcon icon={faCircleCheck} /> : null}</span>
                  <FontAwesomeIcon icon={faFolder} className="priority-folder" />
                  <span>{chapter.chapter_name}</span>
                </button>
              )
            })}
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {priorityChapterIds.length}/3 selected
            </span>
            <div className="course-modal-actions flex gap-2">
              <button type="button" onClick={closePriorityPicker} className={BTN}>
                Cancel
              </button>
              <button type="button" onClick={() => startPriorityChapterQueue([])} className={BTN}>
                Load in default order
              </button>
              <button type="button" onClick={() => startPriorityChapterQueue()} className={`${BTN} primary`}>
                Load selected first
              </button>
            </div>
          </div>
        </div>
      </Modal>

      <Modal open={startSessionOpen && !!active} onClose={() => setStartSessionOpen(false)} title="Start session" size="md">
        <div className="space-y-4">
          {active && (
            <div className="rounded-lg p-3 text-sm" style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)' }}>
              <p className="font-semibold" style={{ color: 'var(--text-primary)' }}>{active.lesson.video_name}</p>
              <p className="mt-1" style={{ color: 'var(--text-muted)' }}>{active.chapterName}</p>
              <p className="mt-1" style={{ color: active.lesson.srt_id ? 'var(--text-muted)' : 'var(--red)' }}>
                {active.lesson.srt_name || 'Missing SRT'}
              </p>
            </div>
          )}

          <TTSVoiceSelector engine={ttsEngine} voice={ttsVoice} onEngineChange={setTtsEngine} onVoiceChange={setTtsVoice} />

          <div className="course-modal-actions flex justify-between items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setStartSessionOpen(false)
                setTermsDrawerOpen(true)
              }}
              className="rounded-lg px-3 py-2 text-sm font-semibold transition-all hover:bg-white/5 text-sky-400 border border-sky-500/20"
              disabled={!canProcess || !!processingJobId}
            >
              Review technical terms
            </button>
            <div className="flex gap-2">
              <button type="button" onClick={() => setStartSessionOpen(false)} className={BTN}>
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setStartSessionOpen(false)
                  void handleProcessLesson()
                }}
                className={`${BTN} primary`}
                disabled={!canProcess || !!processingJobId}
              >
                Start session
              </button>
            </div>
          </div>
        </div>
      </Modal>

      <Modal open={changeVoiceOpen} onClose={() => setChangeVoiceOpen(false)} title="Change voice" size="md">
        <div className="space-y-4">
          <TTSVoiceSelector engine={changeEngine} voice={changeVoice} onEngineChange={setChangeEngine} onVoiceChange={setChangeVoice} disabled={voiceChanging} />
          <div className="course-modal-actions flex justify-end gap-2">
            <button type="button" onClick={() => setChangeVoiceOpen(false)} className={BTN} disabled={voiceChanging}>
              Cancel
            </button>
            <button type="button" onClick={() => void submitChangeVoice()} className={`${BTN} primary`} disabled={voiceChanging || !resultJobId}>
              {voiceChanging ? 'Changing...' : 'Change voice'}
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={previewOpen} onClose={() => setPreviewOpen(false)} title="Translation preview" size="lg">
        <div className="space-y-3">
          {translationPreview?.metadata && (
            <div className="grid gap-2 text-xs sm:grid-cols-3" style={{ color: 'var(--text-muted)' }}>
              <span>Provider: {String(translationPreview.metadata.provider ?? '-')}</span>
              <span>Model: {String(translationPreview.metadata.model ?? '-')}</span>
              <span>Prompt: {String(translationPreview.metadata.prompt_version ?? '-')}</span>
            </div>
          )}
          <div className="space-y-2">
            {translationPreview?.preview.map((item) => (
              <div key={item.index} className="rounded-lg p-3" style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)' }}>
                <div className="mb-2 text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>#{item.index}</div>
                <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>{item.source}</p>
                <p className="mt-2 text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{item.output}</p>
              </div>
            ))}
          </div>
        </div>
      </Modal>

      {active && (
        <ITTermsDrawer
          open={termsDrawerOpen}
          onClose={() => setTermsDrawerOpen(false)}
          videoName={active.lesson.video_name}
          videoId={active.lesson.video_id}
          srtId={active.lesson.srt_id || ''}
          sourceType="explorer"
          onConfirm={(customTerms) => {
            void handleProcessLesson(customTerms)
          }}
        />
      )}
    </div>
  )
}
