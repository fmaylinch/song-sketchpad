import { useState, type FormEvent } from 'react'
import { authClient, authConfigured } from '../auth'

interface AuthModalProps {
  open: boolean
  email: string | null
  onClose: () => void
}

export function AuthModal({ open, email, onClose }: AuthModalProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [formEmail, setFormEmail] = useState('')
  const [password, setPassword] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!open) return null

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!authClient) {
      setError('Cloud sign-in is not configured in this environment.')
      return
    }
    setPending(true)
    setError(null)
    try {
      if (mode === 'signup') {
        const result = await authClient.signUp.email({
          email: formEmail.trim(),
          password,
          name: formEmail.trim().split('@')[0] || 'Songwriter',
        })
        if (result.error) {
          setError(result.error.message || 'Could not create account')
          return
        }
      } else {
        const result = await authClient.signIn.email({
          email: formEmail.trim(),
          password,
        })
        if (result.error) {
          setError(result.error.message || 'Could not sign in')
          return
        }
      }
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Authentication failed')
    } finally {
      setPending(false)
    }
  }

  const signOut = async () => {
    if (!authClient) return
    setPending(true)
    try {
      await authClient.signOut()
      onClose()
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="auth-modal"
        role="dialog"
        aria-label={email ? 'Account' : 'Sign in'}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="panel-head">
          <h3>{email ? 'Account' : mode === 'signup' ? 'Create account' : 'Sign in'}</h3>
          <button className="chip" onClick={onClose}>
            Close
          </button>
        </div>

        {email ? (
          <div className="auth-signed-in">
            <p className="hint">Signed in as {email}</p>
            <p className="hint">Cloud projects sync automatically while you sketch.</p>
            <button className="chip" onClick={() => void signOut()} disabled={pending}>
              Sign out
            </button>
          </div>
        ) : !authConfigured ? (
          <p className="hint">
            Cloud sign-in is unavailable here. Local sketches still save in this browser.
          </p>
        ) : (
          <form className="auth-form" onSubmit={(event) => void submit(event)}>
            <label>
              Email
              <input
                type="email"
                autoComplete="email"
                value={formEmail}
                onChange={(event) => setFormEmail(event.target.value)}
                required
              />
            </label>
            <label>
              Password
              <input
                type="password"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={8}
                required
              />
            </label>
            {error && <p className="auth-error">{error}</p>}
            <button className="chip active" type="submit" disabled={pending}>
              {pending ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Sign in'}
            </button>
            <button
              className="chip"
              type="button"
              onClick={() => {
                setMode((current) => (current === 'signin' ? 'signup' : 'signin'))
                setError(null)
              }}
            >
              {mode === 'signin' ? 'Need an account? Create one' : 'Have an account? Sign in'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
