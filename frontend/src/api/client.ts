/**
 * Base API client with typed error handling.
 * All API errors are normalised to ApiError instances.
 */

export class ApiError extends Error {
  status: number
  body: unknown

  constructor(message: string, status: number, body: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.body = body
  }
}

export async function apiFetch<T>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  let response: Response

  try {
    response = await fetch(path, options)
  } catch (err) {
    throw new ApiError(
      err instanceof Error ? err.message : 'Network error',
      0,
      null,
    )
  }

  if (!response.ok) {
    let body: unknown
    try {
      body = await response.json()
    } catch {
      body = await response.text().catch(() => null)
    }
    const message =
      typeof body === 'object' && body !== null
        ? String((body as Record<string, unknown>).detail || (body as Record<string, unknown>).error || `HTTP ${response.status}`)
        : `HTTP ${response.status}`
    throw new ApiError(message, response.status, body)
  }

  // 204 No Content
  if (response.status === 204) {
    return undefined as T
  }

  return response.json() as Promise<T>
}
