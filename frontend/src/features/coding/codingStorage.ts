// What the server accepts per message (see MAX_CODE_CHARS / MAX_MESSAGE_CHARS in backend/app/schemas.py).
export const MAX_CODE_CHARS = 8_000
export const MAX_MESSAGE_CHARS = 2_000

// The open interview and its unsent code survive a reload (the server has the rest).
// Kept per account, so one account never resumes another's interview on a shared browser.
export const sessionKey = (userId: number) => `mmi-coding-session-${userId}`
export const codeKey = (sessionId: string) => `mmi-coding-code-${sessionId}`

export function stored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export function store(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // Storage can be blocked; the interview still works, it just won't survive a reload.
  }
}
