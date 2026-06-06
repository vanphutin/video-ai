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
  correct: boolean
  feedback: string
}

export interface LabStep {
  instruction: string
  expected_answer: string
  hint: string
  alternative_approaches: string[]
}

export interface LabData {
  scenario_title: string
  scenario_description: string
  steps: LabStep[]
}

export interface LabEvaluateRequest {
  step_instruction: string
  expected_answer: string
  user_input: string
}

export interface LabHintRequest {
  step_instruction: string
  current_hint_level: number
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
    GROQ_API_KEY: KeysStatus
    GEMINI_API_KEY: KeysStatus
  }
}

export interface KeysUpdateRequest {
  OPENAI_API_KEY?: string
  GROQ_API_KEY?: string
  GEMINI_API_KEY?: string
}

// --- KV Store ---
export type KVStore = Record<string, string>
