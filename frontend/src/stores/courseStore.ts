import { create } from 'zustand'
import toast from 'react-hot-toast'
import type { ChapterInfo, LessonInfo } from '../types'
import { scanChapterLessons as apiScanChapterLessons, scanCourse as apiScanCourse } from '../api/drive'
import { deleteKV, getKV, setKV } from '../api/processing'

interface CourseLessonProgress {
  state: 'completed'
  job_id: string
  completedAt: string
}

interface CourseProgressData {
  version: 1
  folderId: string
  lessons: Record<string, CourseLessonProgress>
}

interface ActiveCourseLesson {
  chapterId: string
  chapterName: string
  lesson: LessonInfo
}

interface CourseCacheData {
  version: 1
  folderId: string
  folderName: string
  chapters: ChapterInfo[]
  totalChapters: number
  hasMore: boolean
  nextOffset: number
  savedAt: string
}

interface CourseState {
  folderId: string | null
  folderName: string
  chapters: ChapterInfo[]
  totalChapters: number
  hasMore: boolean
  nextOffset: number
  loading: boolean
  loadingMore: boolean
  loadingChapterIds: Record<string, boolean>
  chapterQueueRunning: boolean
  activeLesson: ActiveCourseLesson | null
  progress: CourseProgressData | null

  loadCourse: (folderId: string, folderName?: string, forceRefresh?: boolean) => Promise<void>
  refreshCourse: () => Promise<void>
  loadMoreChapters: () => Promise<ChapterInfo[]>
  loadChapterLessonsQueue: (chapters: ChapterInfo[], priorityChapterIds?: string[]) => Promise<void>
  cancelChapterLessonsQueue: () => void
  loadChapterLessons: (chapterId: string, chapterName: string, signal?: AbortSignal) => Promise<void>
  selectLesson: (chapterId: string, chapterName: string, lesson: LessonInfo) => void
  markCompleted: (chapterId: string, videoId: string, jobId: string) => Promise<void>
  removeCompleted: (chapterId: string, videoId: string) => Promise<void>
  resetProgress: () => Promise<void>
}

const PAGE_SIZE = 3
const LAST_COURSE_KEY = 'vidlearn_last_course'
let chapterQueueController: AbortController | null = null

function courseCacheKey(folderId: string) {
  return `vidlearn_course_cache_${folderId}`
}

export function lessonKey(chapterId: string, videoId: string): string {
  return `${chapterId}_${videoId}`
}

function emptyProgress(folderId: string): CourseProgressData {
  return { version: 1, folderId, lessons: {} }
}

function getSavedCourseName(folderId: string): string | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(LAST_COURSE_KEY) || '{}') as { folderId?: string; folderName?: string }
    return saved.folderId === folderId ? saved.folderName : undefined
  } catch {
    return undefined
  }
}

function saveLastCourse(folderId: string, folderName: string) {
  try {
    localStorage.setItem(LAST_COURSE_KEY, JSON.stringify({ folderId, folderName }))
  } catch {
    /* ignore */
  }
}

async function loadProgress(folderId: string): Promise<CourseProgressData> {
  try {
    const kv = await getKV()
    const raw = kv[`vidlearn_progress_${folderId}`]
    if (!raw) return emptyProgress(folderId)

    const parsed = JSON.parse(raw) as CourseProgressData
    if (parsed.version !== 1 || parsed.folderId !== folderId || !parsed.lessons) {
      return emptyProgress(folderId)
    }
    return parsed
  } catch {
    return emptyProgress(folderId)
  }
}

async function saveProgress(progress: CourseProgressData): Promise<void> {
  await setKV(`vidlearn_progress_${progress.folderId}`, JSON.stringify(progress))
}

function loadCourseCache(folderId: string): CourseCacheData | null {
  try {
    const raw = localStorage.getItem(courseCacheKey(folderId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as CourseCacheData
    if (
      parsed.version !== 1 ||
      parsed.folderId !== folderId ||
      !Array.isArray(parsed.chapters)
    ) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

function saveCourseCache(data: CourseCacheData) {
  try {
    localStorage.setItem(courseCacheKey(data.folderId), JSON.stringify(data))
  } catch {
    /* ignore local cache write failures */
  }
  void setKV(courseCacheKey(data.folderId), JSON.stringify(data)).catch(() => {})
}

async function clearCourseCache(folderId: string) {
  try {
    localStorage.removeItem(courseCacheKey(folderId))
  } catch {
    /* ignore local cache delete failures */
  }
  await deleteKV(courseCacheKey(folderId)).catch(() => {})
}

function cacheFromState(state: CourseState): CourseCacheData | null {
  if (!state.folderId) return null
  return {
    version: 1,
    folderId: state.folderId,
    folderName: state.folderName,
    chapters: state.chapters,
    totalChapters: state.totalChapters,
    hasMore: state.hasMore,
    nextOffset: state.nextOffset,
    savedAt: new Date().toISOString(),
  }
}

function persistCurrentCourse(getState: () => CourseState) {
  const cache = cacheFromState(getState())
  if (cache) saveCourseCache(cache)
}

async function loadCourseCacheFromKV(folderId: string): Promise<CourseCacheData | null> {
  try {
    const kv = await getKV()
    const raw = kv[courseCacheKey(folderId)]
    if (!raw) return null
    const parsed = JSON.parse(raw) as CourseCacheData
    if (parsed.version !== 1 || parsed.folderId !== folderId || !Array.isArray(parsed.chapters)) return null
    saveCourseCache(parsed)
    return parsed
  } catch {
    return null
  }
}

export const useCourseStore = create<CourseState>((set, get) => ({
  folderId: null,
  folderName: '',
  chapters: [],
  totalChapters: 0,
  hasMore: false,
  nextOffset: 0,
  loading: false,
  loadingMore: false,
  loadingChapterIds: {},
  chapterQueueRunning: false,
  activeLesson: null,
  progress: null,

  async loadCourse(folderId, folderName, forceRefresh = false) {
    if (forceRefresh) {
      await clearCourseCache(folderId)
    }

    const cached = forceRefresh ? null : loadCourseCache(folderId)
    const resolvedFolderName = folderName || cached?.folderName || getSavedCourseName(folderId) || 'Course'

    set({
      folderId,
      folderName: resolvedFolderName,
      chapters: cached?.chapters ?? [],
      totalChapters: cached?.totalChapters ?? 0,
      hasMore: cached?.hasMore ?? false,
      nextOffset: cached?.nextOffset ?? 0,
      activeLesson: null,
      loadingChapterIds: {},
      loading: !cached,
    })

    try {
      const progress = await loadProgress(folderId)

      if (cached) {
        set({ progress, loading: false })
        saveLastCourse(folderId, resolvedFolderName)
        void Promise.resolve().then(async () => {
          await get().loadChapterLessonsQueue(cached.chapters.filter((chapter) => chapter.lessons_loaded === false))
        })
        return
      }

      const kvCache = forceRefresh ? null : await loadCourseCacheFromKV(folderId)
      if (kvCache) {
        set({
          folderName: folderName || kvCache.folderName || resolvedFolderName,
          chapters: kvCache.chapters,
          totalChapters: kvCache.totalChapters,
          hasMore: kvCache.hasMore,
          nextOffset: kvCache.nextOffset,
          progress,
          loading: false,
        })
        saveLastCourse(folderId, folderName || kvCache.folderName || resolvedFolderName)
        void Promise.resolve().then(async () => {
          await get().loadChapterLessonsQueue(kvCache.chapters.filter((chapter) => chapter.lessons_loaded === false))
        })
        return
      }

      const scan = await apiScanCourse(folderId, 0, PAGE_SIZE, false)

      set({
        chapters: scan.chapters,
        totalChapters: scan.total_chapters,
        hasMore: scan.has_more,
        nextOffset: scan.next_offset,
        progress,
        loading: false,
      })
      saveLastCourse(folderId, resolvedFolderName)
      persistCurrentCourse(get)
      void Promise.resolve().then(async () => {
        await get().loadChapterLessonsQueue(scan.chapters)
      })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not load course')
      set({ loading: false })
    }
  },

  async refreshCourse() {
    const { folderId, folderName } = get()
    if (!folderId) return
    await get().loadCourse(folderId, folderName, true)
  },

  async loadMoreChapters() {
    const { folderId, hasMore, nextOffset, loadingMore } = get()
    if (!folderId || !hasMore || loadingMore) return []

    set({ loadingMore: true })
    try {
      const scan = await apiScanCourse(folderId, nextOffset, PAGE_SIZE, false)
      set((state) => ({
        chapters: [...state.chapters, ...scan.chapters],
        totalChapters: scan.total_chapters,
        hasMore: scan.has_more,
        nextOffset: scan.next_offset,
        loadingMore: false,
      }))
      persistCurrentCourse(get)
      return scan.chapters
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not load more chapters')
      set({ loadingMore: false })
      return []
    }
  },

  async loadChapterLessonsQueue(chapters, priorityChapterIds = []) {
    chapterQueueController?.abort()
    chapterQueueController = new AbortController()
    const signal = chapterQueueController.signal

    const prioritySet = new Set(priorityChapterIds.slice(0, 3))
    const ordered = [
      ...chapters.filter((chapter) => prioritySet.has(chapter.chapter_id)),
      ...chapters.filter((chapter) => !prioritySet.has(chapter.chapter_id)),
    ]

    set({ chapterQueueRunning: ordered.length > 0 })

    try {
      for (const chapter of ordered) {
        if (signal.aborted) break
        await get().loadChapterLessons(chapter.chapter_id, chapter.chapter_name, signal)
      }
    } finally {
      if (chapterQueueController?.signal === signal) {
        chapterQueueController = null
      }
      set({ chapterQueueRunning: false })
    }
  },

  cancelChapterLessonsQueue() {
    chapterQueueController?.abort()
    chapterQueueController = null
    set((prev) => ({
      chapterQueueRunning: false,
      loadingChapterIds: Object.fromEntries(
        Object.entries(prev.loadingChapterIds).map(([chapterId]) => [chapterId, false]),
      ),
    }))
  },

  async loadChapterLessons(chapterId, chapterName, signal) {
    const state = get()
    const current = state.chapters.find((chapter) => chapter.chapter_id === chapterId)
    if (!current || current.lessons_loaded || state.loadingChapterIds[chapterId]) return

    set((prev) => ({
      loadingChapterIds: { ...prev.loadingChapterIds, [chapterId]: true },
    }))

    try {
      const loaded = await apiScanChapterLessons(chapterId, chapterName, signal)
      if (signal?.aborted) return
      set((prev) => ({
        chapters: prev.chapters.map((chapter) => chapter.chapter_id === chapterId ? loaded : chapter),
        loadingChapterIds: { ...prev.loadingChapterIds, [chapterId]: false },
      }))
      persistCurrentCourse(get)
    } catch (err) {
      if (signal?.aborted) {
        set((prev) => ({
          loadingChapterIds: { ...prev.loadingChapterIds, [chapterId]: false },
        }))
        return
      }
      toast.error(err instanceof Error ? err.message : 'Could not load chapter lessons')
      set((prev) => ({
        chapters: prev.chapters.map((chapter) => chapter.chapter_id === chapterId ? { ...chapter, lessons_loaded: true } : chapter),
        loadingChapterIds: { ...prev.loadingChapterIds, [chapterId]: false },
      }))
      persistCurrentCourse(get)
    }
  },

  selectLesson(chapterId, chapterName, lesson) {
    set({ activeLesson: { chapterId, chapterName, lesson } })
  },

  async markCompleted(chapterId, videoId, jobId) {
    const folderId = get().folderId
    if (!folderId) return

    const current = get().progress ?? emptyProgress(folderId)
    const next: CourseProgressData = {
      ...current,
      lessons: {
        ...current.lessons,
        [lessonKey(chapterId, videoId)]: {
          state: 'completed',
          job_id: jobId,
          completedAt: new Date().toISOString(),
        },
      },
    }

    set({ progress: next })
    await saveProgress(next)
  },

  async removeCompleted(chapterId, videoId) {
    const folderId = get().folderId
    if (!folderId) return

    const current = get().progress ?? emptyProgress(folderId)
    const lessons = { ...current.lessons }
    delete lessons[lessonKey(chapterId, videoId)]

    const next: CourseProgressData = { ...current, lessons }
    set({ progress: next })
    await saveProgress(next)
  },

  async resetProgress() {
    const folderId = get().folderId
    if (!folderId) return
    await deleteKV(`vidlearn_progress_${folderId}`)
    set({ progress: emptyProgress(folderId) })
  },
}))
