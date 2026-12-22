import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Button, Input } from '@/components/ui';
import { authApi } from '@/api/auth.api';
import { AuthLayout } from './AuthLayout';

export function ForgotPasswordPage() {
  const location = useLocation();
  const [email, setEmail] = useState(location.state?.email ?? '');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await authApi.forgotPassword(email);
      setSent(true);
    } catch (err) {
      setError(err.response?.data?.detail ?? 'Could not send the reset link. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const footer = <>Remembered it? <Link to="/login">Back to sign in</Link></>;

  if (sent) {
    return (
      <AuthLayout title="Check your email" footer={footer}>
        <p className="auth-page-note">
          If an account exists for <strong>{email}</strong>, we&apos;ve sent a link to reset
          your password. It expires in 1 hour.
        </p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Forgot your password?"
      subtitle="Enter your email and we'll send you a reset link"
      footer={footer}
    >
      <form className="auth-page-form" onSubmit={onSubmit}>
        <Input
          label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          autoComplete="email"
          autoFocus
        />
        {error && <p className="auth-page-error">{error}</p>}
        <Button type="submit" size="lg" block disabled={submitting} className="auth-page-submit">
          {submitting ? 'Sending…' : 'Send reset link'}
        </Button>
      </form>
    </AuthLayout>
  );
}
