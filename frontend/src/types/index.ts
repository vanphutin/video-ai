
// --- Jobs ---

export type JobStatus = 'pending' | 'processing' | 'completed' | 'error' | 'cancelled'
export type TTSEngine = 'edge' | 'openai' | 'azure'
export type FileSourceType = 'link' | 'explorer'

export interface JobProgress {
  job_id: string
  percent: number
  message: string
  status: JobStatus
  audio_only?: boolean
  logs?: string[]
}

export interface JobHistoryRow {
  id: string
  status: JobStatus
  progress: number
  message: string
  name: string
  date: string
  audio_only: boolean
  tts_engine: string
  tts_voice: string | null
}

export interface ProcessResponse {
  job_id: string
  status: string
}

export interface ChangeVoiceRequest {
  tts_engine: string
  tts_voice: string | null
}

export interface TranslationPreviewItem {
  index: number
  source: string
  output: string
}

export interface TranslationPreviewResponse {
  metadata: Record<string, unknown>
  preview: TranslationPreviewItem[]
}

// --- Drive ---

export interface DriveFileInfo {
  id: string
  name: string
  mimeType: string
  modifiedTime?: string
  videoMediaMetadata?: Record<string, unknown>
  shortcutDetails?: { targetId: string; targetMimeType: string }
}

export interface DriveListResponse {
  files: DriveFileInfo[]
}

export interface DriveStatusResponse {
  has_credentials: boolean
  authenticated: boolean
}

export interface DriveProcessRequest {
  video_id_or_url: string
  srt_id_or_url: string
  source_type: FileSourceType
  audio_only: boolean
  tts_engine: TTSEngine
  tts_voice: string | null
  bg_volume?: number
  custom_preserved_terms?: string[]
}

export interface LessonInfo {
  video_id: string
  video_name: string
  srt_id: string | null
  srt_name: string | null
  duration_ms: number | null
}

export interface ChapterInfo {
  chapter_id: string
  chapter_name: string
  lesson_count: number
  lessons: LessonInfo[]
  lessons_loaded?: boolean
}

export interface ScanCourseResponse {
  chapters: ChapterInfo[]
  total_chapters: number
  has_more: boolean
  next_offset: number
}

// --- Learning ---

export interface LearningContent {
  summary: string
  review_points: string[]
  highlights: string[]
  it_terms: Array<{ term: string; definition: string }>
  interview_questions: Record<string, string[]>
}

export interface QuizQuestion {
  question: string
  options: string[]
  correct_index: number
  explanation: string
}

export interface PracticeTask {
  instruction: string
  expected_answer: string
  hint: string
}

export interface EvaluateRequest {
  question: string
  expected_answer: string
  user_input: string
}

export interface EvaluateResponse {
  correct?: boolean
  passed?: boolean
  score?: number
  feedback: string
  mentor_tip?: string
}

export interface LabStep {
  title?: string
  learning_objective?: string
  instruction: string
  expected_answer: string
  hint: string
  alternative_approaches: string[]
}

export interface LabData {
  title?: string
  scenario?: string
  scenario_title?: string
  scenario_description?: string
  metadata?: {
    prompt_version?: string
    job_ids?: string[]
    lesson_titles?: string[]
    detected_topic?: string
    [key: string]: unknown
  }
  steps: LabStep[]
}

export interface LabEvaluateRequest {
  instruction: string
  expected_answer: string
  user_input: string
  alternative_approaches?: string[]
  attempt_count?: number
}

export interface LabHintRequest {
  instruction: string
  expected_answer: string
  hint: string
  attempt_count?: number
}

// --- Token Manager ---

export interface KeysStatus {
  is_configured: boolean
  masked: string
}

export interface TokenStatsResponse {
  stats: Record<string, unknown>
  keys_status: {
    OPENAI_API_KEY: KeysStatus
    OPENAI_ADMIN_KEY?: KeysStatus
    GROQ_API_KEY: KeysStatus
    GEMINI_API_KEY: KeysStatus
  }
}

export interface KeysUpdateRequest {
  OPENAI_API_KEY?: string
  OPENAI_ADMIN_KEY?: string
  GROQ_API_KEY?: string
  GEMINI_API_KEY?: string
}

// --- KV Store ---
export type KVStore = Record<string, string>
