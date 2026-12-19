import { useState } from 'react'
import { Link } from 'react-router-dom'
import AuthLayout from '../components/layouts/AuthLayout'
import Button from '../components/ui/Button'
import GoogleIcon from '../components/ui/GoogleIcon'
import Input from '../components/ui/Input'
import { useAuth } from '../context/AuthContext'
import { getAuthErrorMessage, isSilentAuthError } from '../lib/authErrors'

export default function Login() {
  const { login, loginWithGoogle, resetPassword } = useAuth()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [resetLoading, setResetLoading] = useState(false)
  const [error, setError] = useState('')
  const [resetMessage, setResetMessage] = useState('')

  const busy = loading || googleLoading || resetLoading

  async function handleSubmit(e) {
    e.preventDefault()
    if (busy) return

    setError('')
    setResetMessage('')
    setLoading(true)

    try {
      // PublicOnlyRoute redirects once the profile has loaded.
      await login(email.trim(), password)
    } catch (err) {
      setError(getAuthErrorMessage(err))
      setLoading(false)
    }
  }

  async function handleGoogle() {
    if (busy) return
    setError('')
    setResetMessage('')
    setGoogleLoading(true)
    try {
      await loginWithGoogle()
    } catch (err) {
      if (!isSilentAuthError(err)) setError(getAuthErrorMessage(err))
      setGoogleLoading(false)
    }
  }

  async function handleForgotPassword() {
    setError('')
    setResetMessage('')

    if (!email.trim()) {
      setError('Please enter your email address first.')
      return
    }

    setResetLoading(true)
    try {
      await resetPassword(email.trim())
      setResetMessage('Password reset email sent. Check your inbox.')
    } catch (err) {
      setError(getAuthErrorMessage(err))
    } finally {
      setResetLoading(false)
    }
  }

  return (
    <AuthLayout>
      <div className="mb-6">
        <h2 className="text-xl font-semibold text-slate-900">Welcome back</h2>
        <p className="mt-1 text-sm text-slate-500">
          Sign in to your TakeOne account
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          id="email"
          label="Email"
          type="email"
          placeholder="you@company.com"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          disabled={busy}
        />
        <div className="space-y-1.5">
          <Input
            id="password"
            label="Password"
            type="password"
            placeholder="••••••••"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            disabled={busy}
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleForgotPassword}
              disabled={busy}
              className="text-sm font-medium text-indigo-600 hover:text-indigo-500 disabled:opacity-50"
            >
              {resetLoading ? 'Sending...' : 'Forgot Password?'}
            </button>
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {error}
          </p>
        )}
        {resetMessage && (
          <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
            {resetMessage}
          </p>
        )}

        <Button type="submit" className="mt-2" disabled={busy}>
          {loading ? 'Signing in...' : 'Sign in'}
        </Button>
      </form>

      <div className="relative my-6">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-slate-200" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-white px-2 text-slate-400">or</span>
        </div>
      </div>

      <Button
        variant="secondary"
        type="button"
        onClick={handleGoogle}
        disabled={busy}
      >
        <GoogleIcon />
        {googleLoading ? 'Opening Google...' : 'Continue with Google'}
      </Button>

      <p className="mt-6 text-center text-sm text-slate-500">
        Don&apos;t have an account?{' '}
        <Link
          to="/register"
          className="font-semibold text-indigo-600 hover:text-indigo-500"
        >
          Create one
        </Link>
      </p>
    </AuthLayout>
  )
}
