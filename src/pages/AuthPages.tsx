import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PasswordInput } from '../components/PasswordInput';
import { useSkillSwap } from '../context/SkillSwapContext';
import { useDocumentTitle } from '../hooks/useSkillSwapHooks';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const GoogleSignInButton: React.FC<{ onClick: () => void; disabled: boolean; label: string }> = ({
  onClick,
  disabled,
  label,
}) => (
  <button
    type="button"
    className="btn btn-outline-dark w-100 py-2 d-flex align-items-center justify-content-center gap-2 fw-semibold"
    onClick={onClick}
    disabled={disabled}
  >
    <i className="bi bi-google" aria-hidden="true" />
    {label}
  </button>
);

export const LoginPage: React.FC = () => {
  const { login, loginWithGoogle } = useSkillSwap();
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

  const handleGoogle = async () => {
    setFormError('');
    setSubmitting(true);
    try {
      await loginWithGoogle();
      navigate('/dashboard');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Google sign-in failed.');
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
            Sign in to your permanent SkillSwap account to manage skills, sessions, and calls.
          </p>

          {formError && (
            <div className="alert alert-danger small" role="alert">
              {formError}
            </div>
          )}

          <GoogleSignInButton
            onClick={() => void handleGoogle()}
            disabled={submitting}
            label="Continue with Google"
          />

          <div className="d-flex align-items-center gap-3 my-4 text-muted small">
            <hr className="flex-grow-1 m-0" />
            <span>or sign in with email</span>
            <hr className="flex-grow-1 m-0" />
          </div>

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
  const { register, loginWithGoogle } = useSkillSwap();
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

  const handleGoogle = async () => {
    setFormError('');
    setSubmitting(true);
    try {
      await loginWithGoogle();
      navigate('/skills');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Google sign-in failed.');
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
            Accounts are stored permanently in the cloud so they never disappear across restarts or
            devices. New members receive 3 starter credits.
          </p>

          {formError && (
            <div className="alert alert-danger small" role="alert">
              {formError}
            </div>
          )}

          <GoogleSignInButton
            onClick={() => void handleGoogle()}
            disabled={submitting}
            label="Sign up with Google"
          />

          <div className="d-flex align-items-center gap-3 my-4 text-muted small">
            <hr className="flex-grow-1 m-0" />
            <span>or create with email</span>
            <hr className="flex-grow-1 m-0" />
          </div>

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
  const { sendPasswordReset, addToast } = useSkillSwap();
  useDocumentTitle('Reset Password');

  const [email, setEmail] = useState('');
  const [sentMessage, setSentMessage] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSentMessage('');
    if (!EMAIL_REGEX.test(email.trim())) {
      setFormError('Please enter a valid email address.');
      return;
    }
    setSubmitting(true);
    try {
      await sendPasswordReset(email.trim());
      const msg =
        'If an email/password account exists for that address, a password reset link has been sent to your email inbox (check Spam/Junk too).';
      setSentMessage(msg);
      addToast('Password reset link sent to your email inbox!', 'success');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to send password reset email.');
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
            Enter your account email and we&apos;ll send a secure password reset link straight to
            your inbox. (If you signed in with Google, just use <strong>Continue with Google</strong>.)
          </p>

          {sentMessage && (
            <div className="alert alert-success small" role="status">
              <div className="fw-semibold mb-1">Check Your Email Inbox</div>
              <div>{sentMessage}</div>
            </div>
          )}

          {formError && (
            <div className="alert alert-danger small" role="alert">
              {formError}
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} noValidate className="d-grid gap-3">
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
              {submitting ? 'Sending Reset Link…' : 'Send Password Reset Email'}
            </button>
          </form>

          <div className="text-center mt-4 small text-muted">
            Remembered your password? <Link to="/login">Back to sign in</Link>
          </div>
        </section>
      </div>
    </div>
  );
};
