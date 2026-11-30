import { useState, type FormEvent } from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import { Eye, EyeOff, LogIn, Shield, UserPlus } from 'lucide-react';
import { Navigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { normalizeUsername } from '../../lib/format';
import { useAuth } from './AuthContext';
import { PendingApprovalView } from './PendingApprovalView';

/** Username-based login and BQT registration portal page. */
export function LoginPage() {
  const { session, profile, loading, isConfigured, signIn, signUp } = useAuth();

  const [tab, setTab] = useState<'login' | 'signup'>('login');
  const [showPassword, setShowPassword] = useState(false);

  // Login form state
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginSubmitting, setLoginSubmitting] = useState(false);

  // Signup form state
  const [signupUsername, setSignupUsername] = useState('');
  const [signupDisplayName, setSignupDisplayName] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupConfirm, setSignupConfirm] = useState('');
  const [signupError, setSignupError] = useState<string | null>(null);
  const [signupSuccess, setSignupSuccess] = useState<string | null>(null);
  const [signupSubmitting, setSignupSubmitting] = useState(false);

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

  const handleSignupSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSignupError(null);
    setSignupSuccess(null);

    const normalized = normalizeUsername(signupUsername);
    if (!normalized.valid) {
      setSignupError(normalized.error ?? 'Tên đăng nhập không hợp lệ.');
      return;
    }

    if (signupDisplayName.trim().length < 2) {
      setSignupError('Tên hiển thị phải có ít nhất 2 ký tự.');
      return;
    }

    if (signupPassword.length < 6) {
      setSignupError('Mật khẩu phải có ít nhất 6 ký tự.');
      return;
    }

    if (signupPassword !== signupConfirm) {
      setSignupError('Mật khẩu xác nhận không khớp.');
      return;
    }

    setSignupSubmitting(true);
    try {
      const result = await signUp({
        username: normalized.value,
        displayName: signupDisplayName.trim(),
        password: signupPassword,
      });

      if (result.error) {
        setSignupError(result.error);
      } else {
        setSignupSuccess(
          'Đăng ký thành công! Tài khoản đang ở trạng thái chờ Leader duyệt trước khi truy cập dữ liệu Clan.'
        );
        setSignupPassword('');
        setSignupConfirm('');
      }
    } finally {
      setSignupSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center p-4 sm:p-6 bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <Card className="w-full max-w-md">
        <CardHeader className="gap-2">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--status-warning-bg)] text-[var(--brand-amber)]">
              <Shield className="h-5 w-5" aria-hidden="true" />
            </span>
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

          <Tabs.Root value={tab} onValueChange={(v) => setTab(v as 'login' | 'signup')}>
            <Tabs.List
              aria-label="Chế độ tài khoản"
              className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--bg-elevated)] p-1"
            >
              <Tabs.Trigger
                value="login"
                className="rounded-md px-3 py-2 text-sm font-medium transition-colors cursor-pointer text-[var(--text-muted)] data-[state=active]:bg-[var(--bg-surface)] data-[state=active]:text-[var(--text-primary)] data-[state=active]:shadow-xs"
              >
                Đăng nhập
              </Tabs.Trigger>
              <Tabs.Trigger
                value="signup"
                className="rounded-md px-3 py-2 text-sm font-medium transition-colors cursor-pointer text-[var(--text-muted)] data-[state=active]:bg-[var(--bg-surface)] data-[state=active]:text-[var(--text-primary)] data-[state=active]:shadow-xs"
              >
                Đăng ký BQT
              </Tabs.Trigger>
            </Tabs.List>

            <Tabs.Content value="login" className="mt-4">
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
              </form>
            </Tabs.Content>

            <Tabs.Content value="signup" className="mt-4">
              <form onSubmit={(e) => void handleSignupSubmit(e)} noValidate className="space-y-3.5">
                <Input
                  id="signup-username"
                  label="Tên đăng nhập"
                  autoComplete="username"
                  placeholder="vd: qtv_minh"
                  hint="3–24 ký tự gồm chữ thường, số và _ . -"
                  value={signupUsername}
                  onChange={(e) => {
                    setSignupUsername(e.target.value);
                    if (signupError) setSignupError(null);
                  }}
                />

                <Input
                  id="signup-display-name"
                  label="Tên hiển thị"
                  placeholder="vd: QTV Minh"
                  value={signupDisplayName}
                  onChange={(e) => {
                    setSignupDisplayName(e.target.value);
                    if (signupError) setSignupError(null);
                  }}
                />

                <Input
                  id="signup-password"
                  label="Mật khẩu"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Tối thiểu 6 ký tự"
                  value={signupPassword}
                  onChange={(e) => {
                    setSignupPassword(e.target.value);
                    if (signupError) setSignupError(null);
                  }}
                />

                <Input
                  id="signup-confirm-password"
                  label="Xác nhận mật khẩu"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Nhập lại mật khẩu"
                  value={signupConfirm}
                  onChange={(e) => {
                    setSignupConfirm(e.target.value);
                    if (signupError) setSignupError(null);
                  }}
                />

                {signupError && (
                  <p
                    role="alert"
                    className="rounded-lg border border-[var(--status-unpaid)]/40 bg-[var(--status-unpaid-bg)] px-3 py-2 text-xs font-medium text-[var(--status-unpaid)]"
                  >
                    {signupError}
                  </p>
                )}

                {signupSuccess && (
                  <p
                    role="status"
                    className="rounded-lg border border-[var(--status-paid)]/40 bg-[var(--status-paid-bg)] px-3 py-2 text-xs font-medium text-[var(--status-paid)]"
                  >
                    {signupSuccess}
                  </p>
                )}

                <Button type="submit" className="w-full" loading={signupSubmitting}>
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                  Đăng ký tài khoản BQT
                </Button>
              </form>
            </Tabs.Content>
          </Tabs.Root>
        </CardContent>
      </Card>
    </main>
  );
}
