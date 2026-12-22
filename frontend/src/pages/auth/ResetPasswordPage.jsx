import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Input, useToast } from '@/components/ui';
import { authApi } from '@/api/auth.api';
import { AuthLayout } from './AuthLayout';

const MIN_LENGTH = 8;

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  if (!token) {
    return (
      <AuthLayout
        title="Link is incomplete"
        footer={<Link to="/forgot-password">Request a new reset link</Link>}
      >
        <p className="auth-page-note">
          This reset link is missing its token. Open the link from your email again, or request a new one.
        </p>
      </AuthLayout>
    );
  }

  const onSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    if (password.length < MIN_LENGTH) {
      setError(`Password must be at least ${MIN_LENGTH} characters.`);
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      await authApi.resetPassword(token, password);
      toast.show({ tone: 'success', message: 'Password updated. Sign in with your new password.' });
      navigate('/login', { replace: true });
    } catch (err) {
      setError(err.response?.data?.detail ?? 'Could not reset your password. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Choose a new password"
      subtitle="You'll be signed out of every other device"
      footer={<><Link to="/forgot-password">Request a new link</Link> · <Link to="/login">Back to sign in</Link></>}
    >
      <form className="auth-page-form" onSubmit={onSubmit}>
        <Input
          label="New password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={MIN_LENGTH}
          autoComplete="new-password"
          help={`At least ${MIN_LENGTH} characters`}
          autoFocus
        />
        <Input
          label="Confirm new password"
          type="password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          required
          autoComplete="new-password"
        />
        {error && <p className="auth-page-error">{error}</p>}
        <Button type="submit" size="lg" block disabled={submitting} className="auth-page-submit">
          {submitting ? 'Saving…' : 'Reset password'}
        </Button>
      </form>
    </AuthLayout>
  );
}
