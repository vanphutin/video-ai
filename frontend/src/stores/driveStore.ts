import { create } from 'zustand'
import toast from 'react-hot-toast'
import type {
  DriveStatusResponse,
  DriveFileInfo,
  ChapterInfo,
  DriveProcessRequest,
} from '../types'
import {
  getDriveStatus,
  getDriveAuthUrl,
  driveLogout,
  listDriveFiles,
  processDriveFiles as apiProcessDriveFiles,
  scanCourse as apiScanCourse,
} from '../api/drive'

interface BreadcrumbEntry {
  id: string
  name: string
}

interface DriveState {
  status: DriveStatusResponse | null
  currentFolderId: string
  breadcrumbs: BreadcrumbEntry[]
  files: DriveFileInfo[]
  loading: boolean
  error: string | null

  // Course scan
  chapters: ChapterInfo[]
  totalChapters: number
  hasMore: boolean
  nextOffset: number
  scanLoading: boolean

  // Actions
  checkStatus: () => Promise<void>
  getAuthUrl: () => Promise<string>
  logout: () => Promise<void>
  navigateTo: (folderId: string, name: string) => Promise<void>
  navigateBack: () => Promise<void>
  processDriveFiles: (req: DriveProcessRequest) => Promise<string>
  scanCourse: (folderId: string) => Promise<void>
  loadMoreChapters: () => Promise<void>
}

const ROOT_FOLDER: BreadcrumbEntry = { id: 'root', name: 'My Drive' }

export const useDriveStore = create<DriveState>((set, get) => ({
  status: null,
  currentFolderId: 'root',
  breadcrumbs: [ROOT_FOLDER],
  files: [],
  loading: false,
  error: null,

  chapters: [],
  totalChapters: 0,
  hasMore: false,
  nextOffset: 0,
  scanLoading: false,

  async checkStatus() {
    try {
      const status = await getDriveStatus()
      set({ status })
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to get drive status'
      set({ error: msg })
    }
  },

  async getAuthUrl() {
    return getDriveAuthUrl()
  },

  async logout() {
    await driveLogout()
    set({ status: { has_credentials: false, authenticated: false } })
  },

  async navigateTo(folderId, name) {
    set({ loading: true, error: null })

    // Append breadcrumb optimistically
    const prevBreadcrumbs = get().breadcrumbs
    set((state) => ({
      breadcrumbs: [...state.breadcrumbs, { id: folderId, name }],
      currentFolderId: folderId,
    }))

    try {
      const response = await listDriveFiles(folderId)
      set({ files: response.files, loading: false })
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load folder'
      toast.error('Failed to load folder: ' + msg)
      // Rollback breadcrumb on failure
      set({
        breadcrumbs: prevBreadcrumbs,
        currentFolderId: prevBreadcrumbs[prevBreadcrumbs.length - 1].id,
        loading: false,
        error: msg,
      })
    }
  },

  async navigateBack() {
    const { breadcrumbs } = get()
    if (breadcrumbs.length <= 1) return

    // Pop last breadcrumb
    const newBreadcrumbs = breadcrumbs.slice(0, -1)
    const parent = newBreadcrumbs[newBreadcrumbs.length - 1]

    set({
      breadcrumbs: newBreadcrumbs,
      currentFolderId: parent.id,
      loading: true,
      error: null,
    })

    try {
      const response = await listDriveFiles(parent.id)
      set({ files: response.files, loading: false })
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load folder'
      toast.error('Failed to load folder: ' + msg)
      set({ loading: false, error: msg })
    }
  },

  async processDriveFiles(req) {
    const response = await apiProcessDriveFiles(req)
    return response.job_id
  },

  async scanCourse(folderId) {
    set({
      scanLoading: true,
      chapters: [],
      totalChapters: 0,
      hasMore: false,
      nextOffset: 0,
    })

    try {
      const result = await apiScanCourse(folderId, 0, 3)
      set({
        chapters: result.chapters,
        totalChapters: result.total_chapters,
        hasMore: result.has_more,
        nextOffset: result.next_offset,
        scanLoading: false,
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to scan course'
      toast.error('Failed to scan course: ' + msg)
      set({ scanLoading: false })
    }
  },

  async loadMoreChapters() {
    const { currentFolderId, nextOffset, hasMore, scanLoading } = get()
    if (!hasMore || scanLoading) return

    set({ scanLoading: true })

    try {
      const result = await apiScanCourse(currentFolderId, nextOffset, 3)
      set((state) => ({
        chapters: [...state.chapters, ...result.chapters],
        totalChapters: result.total_chapters,
        hasMore: result.has_more,
        nextOffset: result.next_offset,
        scanLoading: false,
      }))
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load more chapters'
      toast.error('Failed to load more chapters: ' + msg)
      set({ scanLoading: false })
    }
  },
}))
