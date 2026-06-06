import { apiFetch } from './client'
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

export async function getLearningContent(jobId: string): Promise<LearningContent> {
  return apiFetch<LearningContent>('/api/learn/' + jobId)
}

export async function getQuiz(jobId: string, difficulty: string): Promise<QuizQuestion[]> {
  return apiFetch<QuizQuestion[]>(
    '/api/learn/' + jobId + '/quiz?difficulty=' + encodeURIComponent(difficulty),
  )
}

export async function getPractice(jobId: string, difficulty: string): Promise<PracticeTask[]> {
  return apiFetch<PracticeTask[]>(
    '/api/learn/' + jobId + '/practice?difficulty=' + encodeURIComponent(difficulty),
  )
}

export async function evaluatePractice(req: EvaluateRequest): Promise<EvaluateResponse> {
  return apiFetch<EvaluateResponse>('/api/learn/practice/evaluate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
  })
}

export async function generateLab(jobIds: string[]): Promise<LabData> {
  return apiFetch<LabData>('/api/learn/lab/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ job_ids: jobIds }),
  })
}

export async function evaluateLab(req: LabEvaluateRequest): Promise<EvaluateResponse> {
  return apiFetch<EvaluateResponse>('/api/learn/lab/evaluate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
  })
}

export async function getLabHint(req: LabHintRequest): Promise<{ hint: string }> {
  return apiFetch<{ hint: string }>('/api/learn/lab/hint', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
  })
}
