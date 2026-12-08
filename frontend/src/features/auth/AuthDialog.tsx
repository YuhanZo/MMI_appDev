import { useEffect, useId, useState, type FormEvent } from 'react'
import { useAuth } from './authContext'
import './auth.css'

const MIN_PASSWORD = 8

type Mode = 'sign-in' | 'sign-up'

/** Sign in, or create an account, in a dialog over the page. `onClose(true)` once
 * signed in, `onClose(false)` when dismissed. */
export default function AuthDialog({
  onClose,
  initialMode = 'sign-in',
}: {
  onClose: (signedIn: boolean) => void
  initialMode?: Mode
}) {
  const { signIn, signUp } = useAuth()
  const [mode, setMode] = useState<Mode>(initialMode)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const titleId = useId()
  const signingUp = mode === 'sign-up'

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  function switchMode() {
    setMode(signingUp ? 'sign-in' : 'sign-up')
    setError(null)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (signingUp && password.length < MIN_PASSWORD) {
      setError(`Passwords are at least ${MIN_PASSWORD} characters.`)
      return
    }
    setBusy(true)
    setError(null)
    try {
      if (signingUp) await signUp({ username, password, ...(name.trim() && { name: name.trim() }) })
      else await signIn({ username, password })
      onClose(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.')
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose(false)}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId}>{signingUp ? 'Create an account' : 'Sign in'}</h2>
        <form onSubmit={submit} noValidate>
          <label className="auth-field">
            Username
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              autoFocus
            />
          </label>
          {signingUp && (
            <p className="auth-hint">
              3-30 characters: letters, numbers, _ and -. It's shown on your community posts unless you post anonymously.
            </p>
          )}
          <label className="auth-field">
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={signingUp ? 'new-password' : 'current-password'}
              required
            />
          </label>
          {signingUp && <p className="auth-hint">At least {MIN_PASSWORD} characters.</p>}
          {signingUp && (
            <label className="auth-field">
              Your name (optional)
              <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={100} />
            </label>
          )}
          {signingUp && <p className="auth-hint">Shown in your account menu and on your Profile, not in the Community.</p>}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="modal-actions">
            <button type="button" className="btn-outline" onClick={() => onClose(false)}>
              Cancel
            </button>
            <button type="submit" className="btn-filled" disabled={busy || !username.trim() || !password}>
              {busy ? 'Please wait…' : signingUp ? 'Create account' : 'Sign in'}
            </button>
          </div>
        </form>
        <p className="auth-switch">
          {signingUp ? 'Already have an account?' : 'New here?'}{' '}
          <button type="button" className="auth-link" onClick={switchMode}>
            {signingUp ? 'Sign in' : 'Create an account'}
          </button>
        </p>
      </div>
    </div>
  )
}
