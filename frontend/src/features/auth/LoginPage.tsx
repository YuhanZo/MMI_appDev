import { useState, type FormEvent } from 'react'
import { Icon, type IconName } from '../../icons'
import { AuthError } from './authApi'
import { useAuth } from './AuthContext'
import './auth.css'

type Mode = 'signIn' | 'signUp'

// The same icons the sidebar uses for each feature
const FEATURES: { icon: IconName; title: string; detail: string }[] = [
  { icon: 'work', title: 'Job search with fit analysis', detail: 'Real openings, scored against your resume.' },
  { icon: 'mic', title: 'Mock interviews', detail: 'Behavioral and technical, with feedback on every answer.' },
  { icon: 'search', title: 'Live coding interviews', detail: 'Solve a problem while an AI interviewer asks questions.' },
  { icon: 'flame', title: 'Progress you can see', detail: 'Streaks, scores and a calendar of your practice.' },
]

// The whole screen while nobody is signed in: what the app does on the left, the form on the right
export default function LoginPage() {
  const { login, register } = useAuth()
  const [mode, setMode] = useState<Mode>('signIn')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const signingUp = mode === 'signUp'

  function switchMode() {
    setMode(signingUp ? 'signIn' : 'signUp')
    setError(null)
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setPending(true)
    try {
      if (signingUp) await register(name, email, password)
      else await login(email, password)
      // On success AuthProvider switches to the app; this page unmounts.
    } catch (err) {
      setError(err instanceof AuthError ? err.message : "Couldn't reach the server. Is the backend running?")
      setPending(false)
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-shell">
        <section className="auth-hero" aria-label="About Career Assistant">
          <div className="auth-hero-brand">
            <span className="auth-hero-mark">
              <Icon name="work" size={20} />
            </span>
            Career Assistant
          </div>

          <h1 className="auth-hero-title">Land the job with practice that adds up.</h1>
          <p className="auth-hero-lead">
            Find roles that fit, rehearse the interview, and watch your scores climb.
          </p>

          <ul className="auth-features">
            {FEATURES.map((f) => (
              <li key={f.title}>
                <span className="auth-feature-icon" aria-hidden="true">
                  <Icon name={f.icon} size={18} />
                </span>
                <span>
                  <strong>{f.title}</strong>
                  <span>{f.detail}</span>
                </span>
              </li>
            ))}
          </ul>

          <p className="auth-hero-foot">Powered by Aivana MMI</p>
        </section>

        <section className="auth-panel" aria-labelledby="auth-title">
          <h2 id="auth-title" className="auth-title">
            {signingUp ? 'Create your account' : 'Welcome back'}
          </h2>
          <p className="auth-subtitle">
            {signingUp
              ? 'Your interviews, scores and streaks are saved to your account.'
              : 'Sign in to pick up where you left off.'}
          </p>

          <form className="auth-form" onSubmit={onSubmit}>
            {signingUp && (
              <label>
                Name
                <input
                  type="text"
                  autoComplete="name"
                  required
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
            )}
            <label>
              Email
              <input
                type="email"
                autoComplete="email"
                required
                maxLength={255}
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label>
              Password
              <input
                type="password"
                autoComplete={signingUp ? 'new-password' : 'current-password'}
                required
                minLength={signingUp ? 8 : 1}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-describedby={signingUp ? 'auth-password-hint' : undefined}
              />
            </label>
            {signingUp && (
              <div id="auth-password-hint" className="auth-hint">
                <p>At least 8 characters.</p>
                <p className="auth-hint-warning">
                  Save your password somewhere safe. Passwords can't be reset, so if you forget it you won't be able
                  to get back into your account.
                </p>
              </div>
            )}

            {error && (
              <p className="auth-error" role="alert">
                {error}
              </p>
            )}

            <button type="submit" className="btn-filled auth-submit" disabled={pending}>
              {pending ? 'Please wait…' : signingUp ? 'Create account' : 'Sign in'}
            </button>
          </form>

          <p className="auth-switch">
            {signingUp ? 'Already have an account?' : 'New here?'}{' '}
            <button type="button" onClick={switchMode}>
              {signingUp ? 'Sign in' : 'Create an account'}
            </button>
          </p>
        </section>
      </div>
    </main>
  )
}