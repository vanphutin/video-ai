import { apiFetch } from './client'
import type {
  DriveStatusResponse,
  DriveListResponse,
  DriveProcessRequest,
  ProcessResponse,
  ScanCourseResponse,
} from '../types'

export async function getDriveStatus(): Promise<DriveStatusResponse> {
  return apiFetch<DriveStatusResponse>('/api/drive/status')
}

export async function getDriveAuthUrl(): Promise<string> {
  const response = await apiFetch<{ auth_url: string }>('/api/drive/auth_url')
  return response.auth_url
}

export async function driveLogout(): Promise<void> {
  return apiFetch<void>('/api/drive/logout', { method: 'POST' })
}

export async function listDriveFiles(folderId: string): Promise<DriveListResponse> {
  return apiFetch<DriveListResponse>('/api/drive/list?folder_id=' + encodeURIComponent(folderId))
}

export async function processDriveFiles(req: DriveProcessRequest): Promise<ProcessResponse> {
  return apiFetch<ProcessResponse>('/api/drive/process', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
  })
}

export async function scanCourse(
  folderId: string,
  offset: number,
  limit: number,
): Promise<ScanCourseResponse> {
  const params = new URLSearchParams({
    folder_id: folderId,
    offset: String(offset),
    limit: String(limit),
  })
  return apiFetch<ScanCourseResponse>('/api/drive/scan-course?' + params.toString())
}
