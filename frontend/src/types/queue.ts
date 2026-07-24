import type { FileSourceType, TTSEngine } from './index'

export type QueueItemStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled'
export type QueueItemType = 'upload' | 'drive' | 'course'

export interface QueueItem {
  id: string
  name: string
  type: QueueItemType
  status: QueueItemStatus
  progress: number
  message: string
  videoId?: string | null
  srtId?: string | null
  sourceType?: FileSourceType
  audioOnly: boolean
  ttsEngine: TTSEngine
  ttsVoice: string | null
  bgVolume?: number
  jobId?: string | null
  chapterId?: string | null
  // fileData is NOT serialized to storage
  fileData?: { videoFile: File | null; srtFile: File } | null
}

export interface QueueSettings {
  audioOnly: boolean
  ttsEngine: TTSEngine
  ttsVoice: string | null
  bgVolume: number
}
