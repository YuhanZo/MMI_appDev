// Sign-up, sign-in and sign-out. The session lives in an httpOnly

// Use the same base URL as api.ts
const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:8000'

export interface Account {
  id: number
  name: string
  email: string
}

export class AuthError extends Error {
  readonly status: number

  constructor(
    message: string,
    status: number,
  ) {
    super(message)
    this.status = status
  }
}

// FastAPI errors come as {detail: {message}} from our endpoints or {detail: [...]} from validation. */
async function errorMessage(res: Response): Promise<string> {
  try {
    const body = await res.json()
    const detail = body?.detail
    if (typeof detail?.message === 'string') return detail.message
    if (Array.isArray(detail) && detail.length) {
      const first = detail[0]
      const field = first?.loc?.[first.loc.length - 1]
      if (field === 'password') return 'Use a password of at least 8 characters.'
      if (field === 'email') return 'Enter a valid email address.'
      if (field === 'name') return 'Enter your name.'
    }
  } catch {
    // not JSON; fall through
  }
  return 'Something went wrong. Please try again.'
}

async function post(path: string, body?: unknown): Promise<Response> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) throw new AuthError(await errorMessage(res), res.status)
  return res
}

// The signed-in account, or null if nobody is signed in. Throws if the server can't be reached. */
export async function getMe(): Promise<Account | null> {
  const res = await fetch(`${API_BASE}/api/auth/me`, { credentials: 'include' })
  if (res.status === 401) return null
  if (!res.ok) throw new AuthError(await errorMessage(res), res.status)
  return res.json()
}

export async function register(name: string, email: string, password: string): Promise<Account> {
  return (await post('/api/auth/register', { name, email, password })).json()
}

export async function login(email: string, password: string): Promise<Account> {
  return (await post('/api/auth/login', { email, password })).json()
}

export async function logout(): Promise<void> {
  await post('/api/auth/logout')
}

// When any API call gets a 401 (the session expired or was signed out elsewhere),
// api.ts calls notifySignedOut() and the app goes back to the sign-in screen
const SIGNED_OUT_EVENT = 'auth:signed-out'

export function notifySignedOut(): void {
  window.dispatchEvent(new Event(SIGNED_OUT_EVENT))
}

export function onSignedOut(handler: () => void): () => void {
  window.addEventListener(SIGNED_OUT_EVENT, handler)
  return () => window.removeEventListener(SIGNED_OUT_EVENT, handler)
}

// "Erica Doe" -> "ED"; one name -> its first two letters
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return (words[0][0] + words[words.length - 1][0]).toUpperCase()
}