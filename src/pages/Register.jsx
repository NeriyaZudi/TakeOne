import { useState } from 'react'
import { Link } from 'react-router-dom'
import AuthLayout from '../components/layouts/AuthLayout'
import Button from '../components/ui/Button'
import GoogleIcon from '../components/ui/GoogleIcon'
import Input from '../components/ui/Input'
import { useAuth } from '../context/AuthContext'
import { getAuthErrorMessage, isSilentAuthError } from '../lib/authErrors'
import { ONBOARDING_ROLES, ROLE_LABELS } from '../lib/roles'

const ROLE_DESCRIPTIONS = {
  STUDIO_ADMIN: 'Manage productions, clients, and your team',
  FREELANCER: 'Offer packages and collaborate with studios',
}

export default function Register() {
  const { register, loginWithGoogle } = useAuth()

  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState('STUDIO_ADMIN')
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [error, setError] = useState('')

  const busy = loading || googleLoading

  async function handleSubmit(e) {
    e.preventDefault()
    if (busy) return

    setError('')
    if (!fullName.trim()) {
      setError('Please enter your full name.')
      return
    }

    setLoading(true)
    try {
      await register(email.trim(), password, fullName.trim(), role)
    } catch (err) {
      setError(getAuthErrorMessage(err))
      setLoading(false)
    }
  }

  async function handleGoogle() {
    if (busy) return
    setError('')
    setGoogleLoading(true)
    try {
      await loginWithGoogle({ fullName, initialRole: role })
    } catch (err) {
      if (!isSilentAuthError(err)) setError(getAuthErrorMessage(err))
      setGoogleLoading(false)
    }
  }

  return (
    <AuthLayout>
      <div className="mb-6">
        <h2 className="text-xl font-semibold text-slate-900">Create account</h2>
        <p className="mt-1 text-sm text-slate-500">
          Get started with TakeOne today
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          id="fullName"
          label="Full Name"
          type="text"
          placeholder="Jane Producer"
          autoComplete="name"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          required
          maxLength={100}
          disabled={busy}
        />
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
        <Input
          id="password"
          label="Password"
          type="password"
          placeholder="••••••••"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={6}
          disabled={busy}
        />

        <fieldset className="space-y-2" disabled={busy}>
          <legend className="text-sm font-medium text-slate-700">
            I am a…
          </legend>
          <div className="space-y-2">
            {ONBOARDING_ROLES.map((option) => (
              <label
                key={option}
                className={`flex cursor-pointer items-start gap-3 rounded-lg border px-3.5 py-3 transition-colors ${
                  role === option
                    ? 'border-indigo-500 bg-indigo-50/50 ring-1 ring-indigo-500'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <input
                  type="radio"
                  name="role"
                  value={option}
                  checked={role === option}
                  onChange={() => setRole(option)}
                  className="mt-1 h-4 w-4 border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>
                  <span className="block text-sm font-medium text-slate-900">
                    {ROLE_LABELS[option]}
                  </span>
                  <span className="block text-xs text-slate-500">
                    {ROLE_DESCRIPTIONS[option]}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {error && (
          <p
            role="alert"
            className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {error}
          </p>
        )}

        <Button type="submit" className="mt-2" disabled={busy}>
          {loading ? 'Creating account...' : 'Create account'}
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
        Already have an account?{' '}
        <Link
          to="/login"
          className="font-semibold text-indigo-600 hover:text-indigo-500"
        >
          Sign in
        </Link>
      </p>
    </AuthLayout>
  )
}
