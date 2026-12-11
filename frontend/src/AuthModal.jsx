import React, { useState, useEffect } from 'react';
import { X, Zap, Github, Loader, AlertCircle, ArrowRight } from 'lucide-react';

import { API_BASE_URL } from './lib/api.js';
import SessionDialog from './components/SessionDialog.jsx';
import { ForgotPasswordDialog } from './components/PasswordReset.jsx';

function AuthModal({ mode: initialMode, onClose, onLoginSuccess, onSwitchMode }) {
  const [isLogin, setIsLogin] = useState(initialMode === 'login');
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    username: '',
  });
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(null); // 'google' or 'github'
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  // True when the account is already signed in elsewhere and we are asking
  // whether to use it here instead (one active session per account).
  const [sessionConflict, setSessionConflict] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);

  useEffect(() => {
    setIsLogin(initialMode === 'login');
  }, [initialMode]);

  const handleSubmit = (e) => {
    e.preventDefault();
    submit(false);
  };

  // `force` is set only after the user chose "Use here" in the conflict prompt.
  const submit = async (force) => {
    setLoading(true);
    setError('');
    setSuccess('');

    try {
      const endpoint = isLogin ? '/auth/login' : '/auth/signup';
      const payload = isLogin
        ? { username: formData.username, password: formData.password, force }
        : { username: formData.username, email: formData.email, password: formData.password };

      const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      // Already signed in elsewhere: ask before replacing that session.
      if (response.status === 409 && data.detail?.code === 'session_active') {
        setSessionConflict(true);
        return;
      }

      if (!response.ok) {
        throw new Error(
          (typeof data.detail === 'string' ? data.detail : data.detail?.message) ||
            'Authentication failed'
        );
      }
      setSessionConflict(false);

      localStorage.setItem('token', data.token);

      try {
        const profileResponse = await fetch(`${API_BASE_URL}/auth/me`, {
          headers: {
            'Authorization': `Bearer ${data.token}`
          }
        });

        if (profileResponse.ok) {
          const profileData = await profileResponse.json();
          localStorage.setItem('user', JSON.stringify(profileData));
          // Call onLoginSuccess immediately without delay
          onLoginSuccess(profileData);
        } else {
          const userData = {
            user_id: data.user_id,
            username: data.username,
            email: data.email,
            oauth_provider: 'none'
          };
          localStorage.setItem('user', JSON.stringify(userData));
          onLoginSuccess(userData);
        }
      } catch (profileError) {
        const userData = {
          user_id: data.user_id,
          username: data.username,
          email: data.email,
          oauth_provider: 'none'
        };
        localStorage.setItem('user', JSON.stringify(userData));
        onLoginSuccess(userData);
      }

    } catch (err) {
      setSessionConflict(false);
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleInputChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    });
    setError('');
  };

  const handleGoogleLogin = () => {
    setOauthLoading('google');
    // Brief delay to show animation before redirect
    setTimeout(() => {
      window.location.href = `${API_BASE_URL}/auth/google`;
    }, 800);
  };

  const handleGithubLogin = () => {
    setOauthLoading('github');
    // Brief delay to show animation before redirect
    setTimeout(() => {
      window.location.href = `${API_BASE_URL}/auth/github`;
    }, 800);
  };

  const switchMode = () => {
    const newMode = !isLogin;
    setIsLogin(newMode);
    onSwitchMode(newMode ? 'login' : 'signup');
    setError('');
    setSuccess('');
    setFormData({
      email: '',
      password: '',
      username: '',
    });
  };

  return (
    <div className="fixed inset-0 bg-fq-scrim flex items-center justify-center z-50 p-4 animate-modalBackdrop">
      {forgotOpen && (
        <ForgotPasswordDialog initialValue={formData.username} onClose={() => setForgotOpen(false)} />
      )}
      {sessionConflict && (
        <SessionDialog
          title="This account is already signed in"
          message="Flasqo allows one active session per account. Use it here and the other window or device will be signed out."
          primaryLabel="Use here"
          onPrimary={() => submit(true)}
          secondaryLabel="Cancel"
          onSecondary={() => setSessionConflict(false)}
          busy={loading}
        />
      )}
      <div className="bg-fq-panel border border-fq-line rounded-md font-fq w-full max-w-md max-h-[90vh] overflow-y-auto animate-modalSlide">
        {/* Header */}
        <div className="px-6 pt-6 pb-2 relative">
          <button
            onClick={onClose}
            aria-label="Close"
            className="absolute top-3 right-3 w-8 h-8 flex items-center justify-center rounded hover:bg-fq-raised transition-colors text-fq-muted hover:text-fq-text"
          >
            <X size={18} />
          </button>

          <div className="flex justify-center mb-2">
            <img src="/flasqo-logo.png" alt="Flasqo" className="fq-logo" style={{ height: '56px', width: 'auto', objectFit: 'contain' }} />
          </div>

          <div className="smooth-transition">
            <h2 className="text-xl font-semibold text-fq-text text-center smooth-transition">
              {isLogin ? 'Welcome Back!' : 'Get Started Free'}
            </h2>
            <p className="text-[13px] text-fq-muted text-center mt-1 smooth-transition">
              {isLogin
                ? 'Sign in to continue testing your APIs'
                : 'Create your account and start testing in minutes'}
            </p>
          </div>
        </div>

        {/* Body */}
        <div className="px-6 pb-6 pt-4">
          {error && (
            <div className="mb-4 p-3 bg-fq-fail-bg border border-fq-fail-line rounded flex items-start gap-3 message-enter">
              <AlertCircle className="text-fq-fail flex-shrink-0 mt-0.5" size={16} />
              <p className="text-[13px] text-fq-fail">{error}</p>
            </div>
          )}

          {success && (
            <div className="mb-4 p-3 bg-fq-pass-bg border border-fq-pass rounded flex items-start gap-3 message-enter">
              <div className="text-fq-pass flex-shrink-0 mt-0.5">✓</div>
              <p className="text-[13px] text-fq-pass">{success}</p>
            </div>
          )}

          {/* OAuth Buttons */}
          <div className="space-y-3 mb-6">
            <button
              onClick={handleGoogleLogin}
              disabled={loading || oauthLoading}
              className={`relative w-full flex items-center justify-center gap-3 px-4 py-2.5 border rounded text-[13px] font-medium transition-colors overflow-hidden ${
                oauthLoading === 'google'
                  ? 'border-fq-focus bg-fq-raised text-fq-text'
                  : 'border-fq-line hover:border-fq-line-strong hover:bg-fq-raised text-fq-text'
              } disabled:cursor-not-allowed`}
            >
              {oauthLoading === 'google' ? (
                <>

                  {/* Spinning loader */}
                  <div className="relative flex items-center gap-3">
                    <div className="w-5 h-5 border-2 border-fq-focus border-t-transparent rounded-full animate-spin" />
                    <span className="relative">Connecting to Google...</span>
                  </div>

                  {/* Progress bar */}
                  <div className="absolute bottom-0 left-0 h-0.5 bg-fq-action" style={{ animation: 'progressBar 0.8s ease-out forwards' }} />
                </>
              ) : (
                <>
                  <svg className="w-5 h-5" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                  </svg>
                  Continue with Google
                </>
              )}
            </button>
            <button
              onClick={handleGithubLogin}
              disabled={loading || oauthLoading}
              className={`relative w-full flex items-center justify-center gap-3 px-4 py-2.5 border rounded text-[13px] font-medium transition-colors overflow-hidden ${
                oauthLoading === 'github'
                  ? 'border-fq-focus bg-fq-raised text-fq-text'
                  : 'border-fq-line hover:border-fq-line-strong hover:bg-fq-raised text-fq-text'
              } disabled:cursor-not-allowed`}
            >
              {oauthLoading === 'github' ? (
                <>

                  {/* Spinning loader */}
                  <div className="relative flex items-center gap-3">
                    <div className="w-5 h-5 border-2 border-fq-focus border-t-transparent rounded-full animate-spin" />
                    <span className="relative">Connecting to GitHub...</span>
                  </div>

                  {/* Progress bar */}
                  <div className="absolute bottom-0 left-0 h-0.5 bg-fq-action" style={{ animation: 'progressBar 0.8s ease-out forwards' }} />
                </>
              ) : (
                <>
                  <Github size={18} />
                  Continue with GitHub
                </>
              )}
            </button>
          </div>

          {/* OAuth Loading Animations */}
          <style>{`
            @keyframes progressBar {
              0% { width: 0%; }
              100% { width: 100%; }
            }
          `}</style>

          <div className="relative mb-6">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-fq-line"></div>
            </div>
            <div className="relative flex justify-center text-[13px]">
              <span className="px-4 bg-fq-panel text-fq-muted">Or continue with email</span>
            </div>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4" key={isLogin ? 'login' : 'signup'}>
            <div className="smooth-transition">
              <label className="block text-[12px] font-medium text-fq-soft mb-1.5">
                Username
              </label>
              <input
                type="text"
                name="username"
                value={formData.username}
                onChange={handleInputChange}
                className="w-full px-3 py-2 bg-fq-app border border-fq-line rounded text-[13px] text-fq-text placeholder:text-fq-disabled outline-none transition-colors focus:border-fq-focus"
                placeholder="johndoe"
                disabled={loading}
                required
              />
            </div>

            {!isLogin && (
              <div className="form-field-enter smooth-transition">
                <label className="block text-[12px] font-medium text-fq-soft mb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleInputChange}
                  className="w-full px-3 py-2 bg-fq-app border border-fq-line rounded text-[13px] text-fq-text placeholder:text-fq-disabled outline-none transition-colors focus:border-fq-focus"
                  placeholder="you@example.com"
                  disabled={loading}
                  required
                />
              </div>
            )}

            <div className="smooth-transition">
              <label className="block text-[12px] font-medium text-fq-soft mb-1.5">
                Password
              </label>
              <input
                type="password"
                name="password"
                value={formData.password}
                onChange={handleInputChange}
                className="w-full px-3 py-2 bg-fq-app border border-fq-line rounded text-[13px] text-fq-text placeholder:text-fq-disabled outline-none transition-colors focus:border-fq-focus"
                placeholder="••••••••"
                disabled={loading}
                required
              />
            </div>

            {isLogin && (
              <div className="flex items-center justify-between text-[13px]">
                <label className="flex items-center gap-2">
                  <input type="checkbox" className="w-4 h-4 rounded accent-[var(--fq-action)]" />
                  <span className="text-fq-muted">Remember me</span>
                </label>
                <button type="button" onClick={() => setForgotOpen(true)} className="text-fq-link hover:text-fq-link font-medium">
                  Forgot password?
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-fq-action text-fq-on-action px-4 py-2.5 rounded text-[13px] font-semibold hover:bg-fq-action-hover transition-colors flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? (
                <>
                  <Loader className="animate-spin" size={16} />
                  {isLogin ? 'Signing In...' : 'Creating Account...'}
                </>
              ) : (
                <>
                  {isLogin ? 'Sign In' : 'Create Account'}
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </form>

          <div className="mt-6 text-center text-[13px] text-fq-muted">
            {isLogin ? "Don't have an account? " : "Already have an account? "}
            <button
              onClick={switchMode}
              disabled={loading}
              className="text-fq-link hover:text-fq-link font-semibold disabled:opacity-50"
            >
              {isLogin ? 'Sign up for free' : 'Sign in'}
            </button>
          </div>

          {!isLogin && (
            <p className="mt-6 text-xs text-center text-fq-muted">
              By creating an account, you agree to our{' '}
              <button className="text-fq-link hover:underline">Terms of Service</button>
              {' '}and{' '}
              <button className="text-fq-link hover:underline">Privacy Policy</button>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export default AuthModal;
