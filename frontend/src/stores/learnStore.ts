import { create } from 'zustand'
import type {
  LearningContent,
  QuizQuestion,
  PracticeTask,
  EvaluateRequest,
  EvaluateResponse,
  LabData,
  LabEvaluateRequest,
  LabHintRequest,
} from '../types'
import {
  getLearningContent,
  getQuiz,
  getPractice,
  evaluatePractice as apiEvaluatePractice,
  generateLab as apiGenerateLab,
  evaluateLab as apiEvaluateLab,
  getLabHint as apiGetLabHint,
} from '../api/learn'

const LAB_PROMPT_VERSION = 'scenario_lab_v2_lesson_grounded'

interface LearnState {
  content: Record<string, LearningContent>
  quiz: Record<string, QuizQuestion[]>
  practice: Record<string, PracticeTask[]>
  lab: Record<string, LabData>
  loading: Record<string, boolean>

  loadContent: (jobId: string) => Promise<void>
  loadQuiz: (jobId: string, difficulty: string) => Promise<void>
  loadPractice: (jobId: string, difficulty: string) => Promise<void>
  evaluatePractice: (req: EvaluateRequest) => Promise<EvaluateResponse>
  generateLab: (jobIds: string[]) => Promise<void>
  evaluateLab: (req: LabEvaluateRequest) => Promise<EvaluateResponse>
  getHint: (req: LabHintRequest) => Promise<{ hint: string }>
}

export const useLearnStore = create<LearnState>((set, get) => ({
  content: {},
  quiz: {},
  practice: {},
  lab: {},
  loading: {},

  async loadContent(jobId) {
    if (get().content[jobId]) return
    set((state) => ({ loading: { ...state.loading, [jobId]: true } }))
    try {
      const content = await getLearningContent(jobId)
      set((state) => ({
        content: { ...state.content, [jobId]: content },
        loading: { ...state.loading, [jobId]: false },
      }))
    } catch (err) {
      set((state) => ({ loading: { ...state.loading, [jobId]: false } }))
      throw err
    }
  },

  async loadQuiz(jobId, difficulty) {
    const key = `${jobId}_${difficulty}`
    if (get().quiz[key]) return
    set((state) => ({ loading: { ...state.loading, [key]: true } }))
    try {
      const quiz = await getQuiz(jobId, difficulty)
      set((state) => ({
        quiz: { ...state.quiz, [key]: quiz },
        loading: { ...state.loading, [key]: false },
      }))
    } catch (err) {
      set((state) => ({ loading: { ...state.loading, [key]: false } }))
      throw err
    }
  },

  async loadPractice(jobId, difficulty) {
    const key = `${jobId}_${difficulty}`
    if (get().practice[key]) return
    set((state) => ({ loading: { ...state.loading, [key]: true } }))
    try {
      const practice = await getPractice(jobId, difficulty)
      set((state) => ({
        practice: { ...state.practice, [key]: practice },
        loading: { ...state.loading, [key]: false },
      }))
    } catch (err) {
      set((state) => ({ loading: { ...state.loading, [key]: false } }))
      throw err
    }
  },

  async evaluatePractice(req) {
    return apiEvaluatePractice(req)
  },

  async generateLab(jobIds) {
    const key = jobIds.slice().sort().join(',')
    const existingLab = get().lab[key]
    if (existingLab?.metadata?.prompt_version === LAB_PROMPT_VERSION) return
    set((state) => ({ loading: { ...state.loading, [key]: true } }))
    try {
      const lab = await apiGenerateLab(jobIds)
      set((state) => ({
        lab: { ...state.lab, [key]: lab },
        loading: { ...state.loading, [key]: false },
      }))
    } catch (err) {
      set((state) => ({ loading: { ...state.loading, [key]: false } }))
      throw err
    }
  },

  async evaluateLab(req) {
    return apiEvaluateLab(req)
  },

  async getHint(req) {
    return apiGetLabHint(req)
  },
}))
