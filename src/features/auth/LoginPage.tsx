import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, LogIn } from 'lucide-react';
import { Link, Navigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { normalizeUsername } from '../../lib/format';
import { useAuth } from './AuthContext';
import { PendingApprovalView } from './PendingApprovalView';

/** Username-based login portal for pre-provisioned BQT accounts (no public signup). */
export function LoginPage() {
  const { session, profile, loading, isConfigured, signIn } = useAuth();

  const [showPassword, setShowPassword] = useState(false);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginSubmitting, setLoginSubmitting] = useState(false);

  if (!loading && session) {
    if (profile?.status === 'active') {
      return <Navigate to="/" replace />;
    }
    return <PendingApprovalView />;
  }

  const handleLoginSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoginError(null);

    const normalized = normalizeUsername(loginUsername);
    if (!normalized.valid) {
      setLoginError(normalized.error ?? 'Tên đăng nhập không hợp lệ.');
      return;
    }

    if (!loginPassword) {
      setLoginError('Vui lòng nhập mật khẩu.');
      return;
    }

    setLoginSubmitting(true);
    try {
      const result = await signIn(normalized.value, loginPassword);
      if (result.error) {
        setLoginError(result.error);
      }
    } finally {
      setLoginSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center p-4 sm:p-6 bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <Card className="w-full max-w-md">
        <CardHeader className="gap-2">
          <div className="flex items-center gap-3">
            <img
              src="./icons/icon-192.png"
              alt="CLAN ACE SUN Logo"
              className="h-11 w-11 shrink-0 rounded-lg object-cover ring-1 ring-[var(--brand-amber)]/40"
            />
            <div>
              <h1 className="font-mono text-lg font-bold tracking-wide text-[var(--text-primary)]">
                CLAN ACE SUN
              </h1>
              <CardTitle className="sr-only">Cổng đăng nhập BQT</CardTitle>
              <CardDescription>Cổng quản trị quỹ &amp; thành viên nội bộ BQT</CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {!isConfigured && (
            <div
              role="status"
              className="rounded-lg border border-[var(--status-warning)]/40 bg-[var(--status-warning-bg)] px-3 py-2 text-xs text-[var(--status-warning)]"
            >
              Chưa cấu hình biến môi trường Supabase (<code className="font-mono">VITE_SUPABASE_URL</code>,{' '}
              <code className="font-mono">VITE_SUPABASE_ANON_KEY</code>).
            </div>
          )}

          <form onSubmit={(e) => void handleLoginSubmit(e)} noValidate className="space-y-4">
            <Input
              id="login-username"
              label="Tên đăng nhập"
              autoComplete="username"
              placeholder="vd: leader_sun"
              value={loginUsername}
              onChange={(e) => {
                setLoginUsername(e.target.value);
                if (loginError) setLoginError(null);
              }}
            />

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="login-password" className="text-sm font-medium text-[var(--text-primary)]">
                  Mật khẩu
                </label>
              </div>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Nhập mật khẩu"
                  value={loginPassword}
                  onChange={(e) => {
                    setLoginPassword(e.target.value);
                    if (loginError) setLoginError(null);
                  }}
                  className="h-10 w-full rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] pl-3 pr-10 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--input-focus-border)]"
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {loginError && (
              <p
                role="alert"
                className="rounded-lg border border-[var(--status-unpaid)]/40 bg-[var(--status-unpaid-bg)] px-3 py-2 text-xs font-medium text-[var(--status-unpaid)]"
              >
                {loginError}
              </p>
            )}

            <Button type="submit" className="w-full" loading={loginSubmitting}>
              <LogIn className="h-4 w-4" aria-hidden="true" />
              Đăng nhập
            </Button>

            <p className="text-center text-xs text-[var(--text-muted)]">
              Tài khoản BQT nội bộ do Leader cấp sẵn.
            </p>

            <div className="border-t border-[var(--border-subtle)] pt-3 text-center">
              <Link
                to="/public"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--brand-amber)] hover:underline"
              >
                Thành viên xem báo cáo minh bạch (Không cần đăng nhập) →
              </Link>
            </div>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
