import { useAuthStore } from '../../features/auth/store/authStore'

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export async function httpClient<T = unknown>(
  url: string,
  init: RequestInit = {}
): Promise<T> {
  const { token } = useAuthStore.getState()

  const headers: Record<string, string> = {
    ...(init.headers as Record<string, string>),
  }

  // Don't set Content-Type for FormData — browser must set it with the multipart boundary.
  if (!(init.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json'
  }

  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }

  const response = await fetch(url, { ...init, headers })

  // Without the server, the host answers with its own web page (or an empty error).
  const data = await response.json().catch(() => {
    throw new ApiError(response.status, 'The server is not answering. Check that it is running, or sign in to one that is.')
  })

  if (!response.ok) {
    throw new ApiError(response.status, data?.error ?? data?.message ?? 'Unknown error')
  }

  return data as T
}
