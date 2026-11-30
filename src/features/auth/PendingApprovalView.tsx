import { useState } from 'react';
import { Clock, LogOut, RefreshCw, Shield, ShieldAlert } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card';
import { useAuth } from './AuthContext';

/** Gate view shown to authenticated users whose profile is pending approval or disabled. */
export function PendingApprovalView() {
  const { profile, session, refreshProfile, signOut } = useAuth();
  const [refreshing, setRefreshing] = useState(false);

  const isDisabled = profile?.status === 'disabled';
  const isMissingProfile = !profile;

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshProfile();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center p-4 sm:p-6 bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <Card className="w-full max-w-md">
        <CardHeader className="gap-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--status-warning-bg)] text-[var(--brand-amber)]">
                <Shield className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="font-mono text-xs font-semibold tracking-wider text-[var(--brand-amber)]">CLAN ACE SUN</p>
                <CardTitle className="text-lg">
                  {isDisabled
                    ? 'Tài khoản đã bị vô hiệu hóa'
                    : isMissingProfile
                      ? 'Chưa đồng bộ hồ sơ BQT'
                      : 'Tài khoản đang chờ Leader duyệt'}
                </CardTitle>
              </div>
            </div>
            <Badge variant={isDisabled ? 'danger' : 'warning'}>
              {isDisabled ? (
                <>
                  <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                  Vô hiệu hóa
                </>
              ) : (
                <>
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  Chờ duyệt
                </>
              )}
            </Badge>
          </div>
          <CardDescription>
            {isDisabled
              ? 'Quyền truy cập BQT của bạn đã bị tạm khóa. Vui lòng liên hệ Leader để được kiểm tra lại.'
              : isMissingProfile
                ? 'Không tìm thấy hồ sơ nhân sự BQT tương ứng với tài khoản này. Vui lòng thử kiểm tra lại hoặc liên hệ Leader.'
                : 'Tài khoản của bạn đã được tạo thành công nhưng cần Leader kích hoạt và cấp quyền trong mục Phân quyền & Cài đặt trước khi xem dữ liệu quỹ.'}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--text-muted)]">Tài khoản</span>
              <span className="font-mono font-medium">
                @{profile?.username ?? session?.user.user_metadata?.username ?? 'bqt'}
              </span>
            </div>
            {profile?.display_name && (
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <span className="text-[var(--text-muted)]">Tên hiển thị</span>
                <span className="font-medium">{profile.display_name}</span>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              variant="secondary"
              className="flex-1"
              loading={refreshing}
              onClick={() => void handleRefresh()}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Kiểm tra lại trạng thái
            </Button>
            <Button variant="ghost" className="flex-1" onClick={() => void signOut()}>
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Đăng xuất
            </Button>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
