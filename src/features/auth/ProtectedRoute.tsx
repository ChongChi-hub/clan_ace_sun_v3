import type { ReactNode } from 'react';
import { Loader2, Shield, ShieldAlert } from 'lucide-react';
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card';
import type { PermissionKey, UserRole } from '../../types/database';
import { useAuth } from './AuthContext';
import { PendingApprovalView } from './PendingApprovalView';
import { hasPermission } from './permissions';

export interface ProtectedRouteProps {
  requiredRole?: UserRole;
  requiredPermission?: PermissionKey;
  children?: ReactNode;
}

function AuthHydrationScreen() {
  return (
    <main className="min-h-screen flex items-center justify-center p-6 bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--status-warning-bg)] text-[var(--brand-amber)]">
          <Shield className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="font-mono text-lg font-bold tracking-wide">CLAN ACE SUN</h1>
        <p className="inline-flex items-center gap-2 text-sm text-[var(--text-muted)]">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Đang kiểm tra phiên đăng nhập...
        </p>
      </div>
    </main>
  );
}

function ForbiddenView({ message }: { message: string }) {
  return (
    <Card className="mx-auto max-w-lg">
      <CardHeader>
        <div className="flex items-center gap-3">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid)]">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <CardTitle>Không có quyền truy cập</CardTitle>
            <CardDescription>{message}</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <Link to="/" className="inline-flex">
          <Button variant="secondary">Quay lại Tổng quan</Button>
        </Link>
      </CardContent>
    </Card>
  );
}

/** Enforces authentication, active staff status, and optional role/permission guards. */
export function ProtectedRoute({ requiredRole, requiredPermission, children }: ProtectedRouteProps) {
  const { session, profile, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <AuthHydrationScreen />;
  }

  if (!session) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (!profile || profile.status !== 'active') {
    return <PendingApprovalView />;
  }

  if (requiredRole && profile.role !== requiredRole) {
    return <ForbiddenView message="Chỉ Leader mới có quyền truy cập trang Phân quyền & Cài đặt." />;
  }

  if (requiredPermission && !hasPermission(profile, requiredPermission)) {
    return <ForbiddenView message="Tài khoản của bạn chưa được cấp quyền cho chức năng này." />;
  }

  return children ? <>{children}</> : <Outlet />;
}
