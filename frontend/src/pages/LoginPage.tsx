import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import { Brand } from '../components/ui/Brand';

export function LoginPage() {
  const { login, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (loading) return;
    setError(null);
    setLoading(true);
    try {
      await login(email.trim(), password);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 401) {
        setError('Invalid email or password.');
      } else if (axios.isAxiosError(err) && !err.response) {
        setError('Cannot reach the sign-in service. Check your connection and try again.');
      } else {
        setError('The sign-in service is unavailable. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-layout">
      <section className="login-study" aria-labelledby="login-study-title">
        <div className="login-study-header">
          <Brand />
          <h1 id="login-study-title">Crime pattern analysis</h1>
          <p>Explore reported crime patterns across the six PPALMA municipalities.</p>
        </div>
        <img
          className="login-study-map"
          src={`${import.meta.env.BASE_URL}data/ppalma-login-map.png`}
          alt=""
          width={960}
          height={920}
        />
        <div className="login-study-caption">
          <span>Study area</span>
          <span>North Cotabato, Philippines</span>
        </div>
      </section>
      <section className="login-access" aria-labelledby="login-form-heading">
        <form className="login-form" onSubmit={handleSubmit} aria-busy={loading}>
          <div className="login-form-header">
            <h2 id="login-form-heading">Sign in</h2>
            <p>Use your account to access the crime analysis workspace.</p>
          </div>
          <div>
            <label className="ui-label" htmlFor="login-email">Email address</label>
            <input
              id="login-email"
              name="username"
              type="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={email}
              onChange={(e) => { setEmail(e.target.value); setError(null); }}
              className="ui-control"
            />
          </div>
          <div>
            <label className="ui-label" htmlFor="login-password">Password</label>
            <div className="login-password">
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => { setPassword(e.target.value); setError(null); }}
                className="ui-control"
              />
              <button
                type="button"
                aria-controls="login-password"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>
          {error && <p role="alert" className="ui-alert ui-alert-error">{error}</p>}
          <button type="submit" className="ui-button ui-button-primary login-submit" disabled={loading}>
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
          <p role="status" className="sr-only">{loading ? 'Signing in' : ''}</p>
          <p className="login-access-note">
            For authorized personnel. Contact your system administrator for account access.
          </p>
        </form>
      </section>
    </div>
  );
}
