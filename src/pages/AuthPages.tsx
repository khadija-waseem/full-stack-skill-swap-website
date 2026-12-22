import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PasswordInput } from '../components/PasswordInput';
import { useSkillSwap } from '../context/SkillSwapContext';
import { useDocumentTitle } from '../hooks/useSkillSwapHooks';
import { apiRequest } from '../utils/api';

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
              <div className="d-flex justify-content-between align-items-center mb-1">
                <label htmlFor="loginPassword" className="form-label small fw-semibold mb-0">
                  Password
                </label>
                <Link to="/forgot-password" className="small text-decoration-none">
                  Forgot password?
                </Link>
              </div>
              <PasswordInput
                id="loginPassword"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
                }}
                placeholder="Enter password"
                error={fieldErrors.password}
                errorId="loginPasswordErr"
                required
                autoComplete="current-password"
              />
            </div>

            <button type="submit" className="btn-ss-primary py-2" disabled={submitting}>
              {submitting ? 'Signing In…' : 'Sign In'}
            </button>
          </form>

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
                placeholder="Your full name"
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
              <PasswordInput
                id="regPassword"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errors.password) setErrors((p) => ({ ...p, password: '' }));
                }}
                placeholder="Minimum 6 characters with letters & numbers"
                error={errors.password}
                errorId="regPasswordErr"
                required
                autoComplete="new-password"
              />
            </div>

            <div>
              <label htmlFor="regConfirmPassword" className="form-label small fw-semibold">
                Confirm Password
              </label>
              <PasswordInput
                id="regConfirmPassword"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (errors.confirmPassword) setErrors((p) => ({ ...p, confirmPassword: '' }));
                }}
                placeholder="Re-enter password"
                error={errors.confirmPassword}
                errorId="regConfirmErr"
                required
                autoComplete="new-password"
              />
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

export const ForgotPasswordPage: React.FC = () => {
  const { addToast } = useSkillSwap();
  const navigate = useNavigate();
  useDocumentTitle('Reset Password');

  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [emailSent, setEmailSent] = useState<boolean | null>(null);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleRequestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setInfoMessage('');
    setEmailSent(null);
    if (!EMAIL_REGEX.test(email.trim())) {
      setFormError('Please enter a valid email address.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ ok: boolean; emailConfigured: boolean; message: string }>(
        '/api/auth/forgot-password',
        {
          method: 'POST',
          body: JSON.stringify({ email: email.trim() }),
        }
      );
      const sent = Boolean(res.emailConfigured);
      setEmailSent(sent);
      setInfoMessage(res.message);
      addToast(
        sent
          ? 'Verification code sent! Please check your email inbox (expires in 15 minutes).'
          : 'Reset request saved. Automatic email delivery is not configured yet—use Admin → Resets for a one-time code.',
        sent ? 'success' : 'info'
      );
      setStep('reset');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to start password reset.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!EMAIL_REGEX.test(email.trim())) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (!/^\d{6}$/.test(code.trim())) {
      setFormError('Please enter the 6-digit reset code.');
      return;
    }
    if (newPassword.length < 6 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setFormError('New password must be at least 6 characters and include a letter and a number.');
      return;
    }
    if (confirmPassword !== newPassword) {
      setFormError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest<{ ok: boolean; message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          email: email.trim(),
          code: code.trim(),
          newPassword,
        }),
      });
      addToast('Password updated! Please sign in with your new password.', 'success');
      navigate('/login');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="row justify-content-center py-4">
      <div className="col-lg-5">
        <section className="ss-card p-4 p-lg-5" aria-labelledby="forgot-heading">
          <h1 id="forgot-heading" className="h2 fw-bold mb-1">
            Reset your password
          </h1>
          <p className="text-muted small mb-4">
            {step === 'request'
              ? 'Enter your account email to request a 6-digit password reset code.'
              : 'Enter the 6-digit reset code and choose a new password.'}
          </p>

          {infoMessage && (
            <div
              className={`alert ${emailSent ? 'alert-success' : 'alert-warning'} small`}
              role={emailSent ? 'status' : 'alert'}
            >
              <div className="fw-semibold mb-1">
                {emailSent ? 'Verification Code Sent' : 'Email Delivery Not Configured Yet'}
              </div>
              <div>{infoMessage}</div>
              {emailSent === false && (
                <div className="mt-2">
                  For security, reset codes are never shown publicly on this page. Ask the site administrator
                  to issue a one-time code in <strong>Admin → Resets</strong>, or configure{' '}
                  <span className="ss-mono">RESEND_API_KEY</span> and{' '}
                  <span className="ss-mono">MAIL_FROM</span> to send codes directly to users&apos; email inboxes.
                </div>
              )}
            </div>
          )}

          {formError && (
            <div className="alert alert-danger small" role="alert">
              {formError}
            </div>
          )}

          {step === 'request' ? (
            <form onSubmit={(e) => void handleRequestCode(e)} noValidate className="d-grid gap-3">
              <div>
                <label htmlFor="fpEmail" className="form-label small fw-semibold">
                  Email Address
                </label>
                <input
                  id="fpEmail"
                  type="email"
                  className="form-control"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  required
                />
              </div>
              <button type="submit" className="btn-ss-primary py-2" disabled={submitting}>
                {submitting ? 'Submitting Request…' : 'Request Reset Code'}
              </button>
              <button
                type="button"
                className="btn btn-link btn-sm text-decoration-none p-0"
                onClick={() => {
                  setFormError('');
                  setStep('reset');
                }}
              >
                Already have a 6-digit code?
              </button>
            </form>
          ) : (
            <form onSubmit={(e) => void handleResetPassword(e)} noValidate className="d-grid gap-3">
              <div>
                <label htmlFor="rpEmail" className="form-label small fw-semibold">
                  Email Address
                </label>
                <input
                  id="rpEmail"
                  type="email"
                  className="form-control"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  required
                />
              </div>
              <div>
                <label htmlFor="rpCode" className="form-label small fw-semibold">
                  6-Digit Reset Code
                </label>
                <input
                  id="rpCode"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  className="form-control ss-mono"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="123456"
                  required
                />
              </div>
              <div>
                <label htmlFor="rpNewPassword" className="form-label small fw-semibold">
                  New Password
                </label>
                <PasswordInput
                  id="rpNewPassword"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 6 characters with letters & numbers"
                  required
                  autoComplete="new-password"
                />
              </div>
              <div>
                <label htmlFor="rpConfirmPassword" className="form-label small fw-semibold">
                  Confirm New Password
                </label>
                <PasswordInput
                  id="rpConfirmPassword"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  required
                  autoComplete="new-password"
                />
              </div>
              <button type="submit" className="btn-ss-primary py-2" disabled={submitting}>
                {submitting ? 'Updating Password…' : 'Set New Password'}
              </button>
              <button
                type="button"
                className="btn btn-link btn-sm text-decoration-none p-0"
                onClick={() => {
                  setFormError('');
                  setInfoMessage('');
                  setEmailSent(null);
                  setStep('request');
                }}
              >
                Request a new code
              </button>
            </form>
          )}

          <div className="text-center mt-4 small text-muted">
            Remembered your password? <Link to="/login">Back to sign in</Link>
          </div>
        </section>
      </div>
    </div>
  );
};
