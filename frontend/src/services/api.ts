const TOKEN_KEY = 'campusflow_access_token'
const API_BASE_KEY = 'campusflow_api_base'

export function getApiBaseUrl(): string {
  const stored = typeof window !== 'undefined' ? localStorage.getItem(API_BASE_KEY) : null
  const raw = (stored && stored.trim()) || import.meta.env.VITE_API_BASE_URL || ''
  return raw.replace(/\/+$/, '')
}

export function setApiBaseUrl(url: string | null): void {
  if (url && url.trim()) {
    localStorage.setItem(API_BASE_KEY, url.trim().replace(/\/+$/, ''))
  } else {
    localStorage.removeItem(API_BASE_KEY)
  }
}

export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path
  const base = getApiBaseUrl()
  if (!base) return path
  return `${base}${path.startsWith('/') ? '' : '/'}${path}`
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token)
  } else {
    localStorage.removeItem(TOKEN_KEY)
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken()
  const headers = new Headers(options.headers || {})

  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const response = await fetch(resolveApiUrl(path), {
    ...options,
    headers,
  })

  if (!response.ok) {
    if (response.status === 401 && !path.includes('/api/auth/login')) {
      setStoredToken(null)
      window.dispatchEvent(new Event('campusflow:unauthorized'))
    }
    let detail = `Request failed (${response.status})`
    try {
      const errData = await response.json()
      if (errData?.detail) {
        detail = typeof errData.detail === 'string' ? errData.detail : JSON.stringify(errData.detail)
      }
    } catch {
      // ignore json parse error
    }
    throw new Error(detail)
  }

  return response.json() as Promise<T>
}

export async function downloadProtectedFile(path: string, filename: string): Promise<void> {
  const token = getStoredToken()
  const response = await fetch(resolveApiUrl(path), {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  if (!response.ok) {
    let detail = `Download failed (${response.status})`
    try {
      const err = await response.json()
      if (err?.detail) detail = err.detail
    } catch {
      // ignore
    }
    throw new Error(detail)
  }
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
