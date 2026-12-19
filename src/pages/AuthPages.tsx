import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSkillSwap } from '../context/SkillSwapContext';
import { useDocumentTitle } from '../hooks/useSkillSwapHooks';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const LoginPage: React.FC = () => {
  const { login } = useSkillSwap();
  const navigate = useNavigate();
  useDocumentTitle('Sign In');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const validate = () => {
    const errors: { email?: string; password?: string } = {};
    if (!email.trim()) {
      errors.email = 'Email address is required.';
    } else if (!EMAIL_REGEX.test(email.trim())) {
      errors.email = 'Please enter a valid email address.';
    }
    if (!password) {
      errors.password = 'Password is required.';
    } else if (password.length < 6) {
      errors.password = 'Password must be at least 6 characters.';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!validate()) return;
    setSubmitting(true);
    try {
      await login(email, password);
      navigate('/dashboard');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (demoEmail: string, demoPassword: string) => {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setFieldErrors({});
    setFormError('');
  };

  return (
    <div className="row justify-content-center py-4">
      <div className="col-lg-5">
        <section className="ss-card p-4 p-lg-5" aria-labelledby="login-heading">
          <h1 id="login-heading" className="h2 fw-bold mb-1">
            Welcome back
          </h1>
          <p className="text-muted small mb-4">
            Sign in to manage your skills, sessions, and messages.
          </p>

          {formError && (
            <div className="alert alert-danger small" role="alert">
              {formError}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="d-grid gap-3">
            <div>
              <label htmlFor="loginEmail" className="form-label small fw-semibold">
                Email Address
              </label>
              <input
                id="loginEmail"
                type="email"
                className={`form-control ${fieldErrors.email ? 'is-invalid' : ''}`}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
                }}
                placeholder="name@example.com"
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? 'loginEmailErr' : undefined}
                required
              />
              {fieldErrors.email && (
                <div id="loginEmailErr" className="invalid-feedback">
                  {fieldErrors.email}
                </div>
              )}
            </div>

            <div>
              <label htmlFor="loginPassword" className="form-label small fw-semibold">
                Password
              </label>
              <input
                id="loginPassword"
                type="password"
                className={`form-control ${fieldErrors.password ? 'is-invalid' : ''}`}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
                }}
                placeholder="Enter password"
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? 'loginPasswordErr' : undefined}
                required
              />
              {fieldErrors.password && (
                <div id="loginPasswordErr" className="invalid-feedback">
                  {fieldErrors.password}
                </div>
              )}
            </div>

            <button type="submit" className="btn-ss-primary py-2" disabled={submitting}>
              {submitting ? 'Signing In…' : 'Sign In'}
            </button>
          </form>

          <details className="mt-4 pt-3 border-top small">
            <summary className="fw-semibold text-secondary" style={{ cursor: 'pointer' }}>
              Existing member &amp; administrator quick sign-in
            </summary>
            <div className="mt-2 p-3 rounded bg-light border d-grid gap-2">
              <div className="d-flex justify-content-between align-items-center gap-2">
                <div>
                  <strong>Member:</strong> <span className="ss-mono">ali.raza@skillswap.pk</span>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-primary"
                  onClick={() => fillDemo('ali.raza@skillswap.pk', 'SkillSwap@2026')}
                >
                  Fill Member
                </button>
              </div>
              <div className="d-flex justify-content-between align-items-center gap-2">
                <div>
                  <strong>Admin:</strong> <span className="ss-mono">admin@skillswap.pk</span>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary"
                  onClick={() => fillDemo('admin@skillswap.pk', 'Admin@2026')}
                >
                  Fill Admin
                </button>
              </div>
            </div>
          </details>

          <div className="text-center mt-4 small text-muted">
            New to SkillSwap? <Link to="/register">Create an account</Link>
          </div>
        </section>
      </div>
    </div>
  );
};

export const RegisterPage: React.FC = () => {
  const { register } = useSkillSwap();
  const navigate = useNavigate();
  useDocumentTitle('Create Account');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const validate = () => {
    const next: Record<string, string> = {};
    if (name.trim().length < 2) {
      next.name = 'Full name must be at least 2 characters.';
    }
    if (!EMAIL_REGEX.test(email.trim())) {
      next.email = 'Please enter a valid email address.';
    }
    if (password.length < 6) {
      next.password = 'Password must be at least 6 characters.';
    } else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      next.password = 'Include at least one letter and one number.';
    }
    if (confirmPassword !== password) {
      next.confirmPassword = 'Passwords do not match.';
    }
    if (!agreed) {
      next.agreed = 'Please agree to the SkillSwap community safety guidelines.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!validate()) return;
    setSubmitting(true);
    try {
      await register(name, email, password);
      navigate('/skills');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="row justify-content-center py-4">
      <div className="col-lg-5">
        <section className="ss-card p-4 p-lg-5" aria-labelledby="register-heading">
          <h1 id="register-heading" className="h2 fw-bold mb-1">
            Create your account
          </h1>
          <p className="text-muted small mb-4">
            Register with your name, email, and a protected password. New members receive 3 starter
            credits.
          </p>

          {formError && (
            <div className="alert alert-danger small" role="alert">
              {formError}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="d-grid gap-3">
            <div>
              <label htmlFor="regName" className="form-label small fw-semibold">
                Full Name
              </label>
              <input
                id="regName"
                type="text"
                className={`form-control ${errors.name ? 'is-invalid' : ''}`}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (errors.name) setErrors((p) => ({ ...p, name: '' }));
                }}
                placeholder="e.g. Ali Raza"
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? 'regNameErr' : undefined}
                required
              />
              {errors.name && (
                <div id="regNameErr" className="invalid-feedback">
                  {errors.name}
                </div>
              )}
            </div>

            <div>
              <label htmlFor="regEmail" className="form-label small fw-semibold">
                Email Address
              </label>
              <input
                id="regEmail"
                type="email"
                className={`form-control ${errors.email ? 'is-invalid' : ''}`}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (errors.email) setErrors((p) => ({ ...p, email: '' }));
                }}
                placeholder="name@example.com"
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'regEmailErr' : undefined}
                required
              />
              {errors.email && (
                <div id="regEmailErr" className="invalid-feedback">
                  {errors.email}
                </div>
              )}
            </div>

            <div>
              <label htmlFor="regPassword" className="form-label small fw-semibold">
                Password
              </label>
              <input
                id="regPassword"
                type="password"
                className={`form-control ${errors.password ? 'is-invalid' : ''}`}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errors.password) setErrors((p) => ({ ...p, password: '' }));
                }}
                placeholder="Minimum 6 characters with letters & numbers"
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? 'regPasswordErr' : undefined}
                required
              />
              {errors.password && (
                <div id="regPasswordErr" className="invalid-feedback">
                  {errors.password}
                </div>
              )}
            </div>

            <div>
              <label htmlFor="regConfirmPassword" className="form-label small fw-semibold">
                Confirm Password
              </label>
              <input
                id="regConfirmPassword"
                type="password"
                className={`form-control ${errors.confirmPassword ? 'is-invalid' : ''}`}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (errors.confirmPassword) setErrors((p) => ({ ...p, confirmPassword: '' }));
                }}
                placeholder="Re-enter password"
                aria-invalid={Boolean(errors.confirmPassword)}
                aria-describedby={errors.confirmPassword ? 'regConfirmErr' : undefined}
                required
              />
              {errors.confirmPassword && (
                <div id="regConfirmErr" className="invalid-feedback">
                  {errors.confirmPassword}
                </div>
              )}
            </div>

            <div>
              <div className="form-check">
                <input
                  id="regAgree"
                  type="checkbox"
                  className={`form-check-input ${errors.agreed ? 'is-invalid' : ''}`}
                  checked={agreed}
                  onChange={(e) => {
                    setAgreed(e.target.checked);
                    if (errors.agreed) setErrors((p) => ({ ...p, agreed: '' }));
                  }}
                />
                <label htmlFor="regAgree" className="form-check-label small text-secondary">
                  I agree to keep personal contact information private and follow community guidelines.
                </label>
              </div>
              {errors.agreed && <div className="text-danger small mt-1">{errors.agreed}</div>}
            </div>

            <button type="submit" className="btn-ss-primary py-2" disabled={submitting}>
              {submitting ? 'Creating Account…' : 'Create Account'}
            </button>
          </form>

          <div className="text-center mt-4 small text-muted">
            Already registered? <Link to="/login">Sign in</Link>
          </div>
        </section>
      </div>
    </div>
  );
};
