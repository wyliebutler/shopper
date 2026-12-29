import { useState } from 'react'
import { Lock } from 'lucide-react'

function Login({ onLogin }) {
    const [password, setPassword] = useState('')
    const [error, setError] = useState('')
    const [submitting, setSubmitting] = useState(false)

    const handleSubmit = async (e) => {
        e.preventDefault()
        if (!password || submitting) return
        setSubmitting(true)
        setError('')
        try {
            const res = await fetch('/api/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password })
            })
            const data = await res.json().catch(() => ({}))
            if (res.ok && data.token) {
                onLogin(data.token)
            } else {
                setError(data.error || 'Incorrect password')
            }
        } catch (err) {
            setError('Login failed — check connection')
        } finally {
            setSubmitting(false)
        }
    }

    return (
        <div className="glass-container" style={{ textAlign: 'center', maxWidth: '400px', margin: '0 auto' }}>
            <h1 style={{ marginTop: '0.25rem' }}>Shopper</h1>
            <p style={{ marginBottom: '1.5rem', opacity: 0.8 }}>Enter the family password to unlock your list.</p>

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div style={{ position: 'relative' }}>
                    <Lock size={18} style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', opacity: 0.55 }} />
                    <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Password"
                        autoComplete="current-password"
                        style={{ paddingLeft: '42px', width: '100%' }}
                        autoFocus
                    />
                </div>

                {error && <p style={{ color: '#fca5a5', margin: 0, fontSize: '0.9rem' }}>{error}</p>}

                <button type="submit" className="btn-primary" disabled={submitting}>
                    {submitting ? 'Unlocking...' : 'Unlock List'}
                </button>
            </form>
        </div>
    )
}

export default Login
