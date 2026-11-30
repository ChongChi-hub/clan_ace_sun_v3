import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell, useAppShell } from './components/layout/AppShell';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './components/ui/Card';
import { ToastProvider } from './components/ui/Toast';
import { AuthProvider } from './features/auth/AuthContext';
import { LoginPage } from './features/auth/LoginPage';
import { ProtectedRoute } from './features/auth/ProtectedRoute';

function RoutePlaceholder({ title, description }: { title: string; description: string }) {
  const { selectedYear } = useAppShell();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>
          {description} (Năm đang chọn: <span className="font-mono-data font-semibold">{selectedYear}</span>)
        </CardDescription>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-[var(--text-muted)]">
          Phân hệ đang sẵn sàng tích hợp dữ liệu Supabase theo năm tài chính {selectedYear}.
        </p>
      </CardContent>
    </Card>
  );
}

/** Root application component wrapped in HashRouter for GitHub Pages compatibility. */
export function AppRoot() {
  return (
    <ToastProvider>
      <AuthProvider>
        <HashRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<ProtectedRoute />}>
              <Route element={<AppShell />}>
                <Route
                  path="/"
                  element={
                    <RoutePlaceholder
                      title="Tổng quan & Thu quỹ"
                      description="Bảng ma trận thu quỹ tháng, tồn quỹ đầu kỳ và biểu đồ thu chi."
                    />
                  }
                />
                <Route
                  path="/expenses"
                  element={
                    <RoutePlaceholder
                      title="Chi quỹ & Bill"
                      description="Quản lý các khoản chi Clan và lưu trữ ảnh hóa đơn đối soát."
                    />
                  }
                />
                <Route
                  path="/ttv"
                  element={
                    <RoutePlaceholder
                      title="Đua Top TTV"
                      description="Bảng xếp hạng tuyển thành viên hàng tháng và xuất ảnh vinh danh."
                    />
                  }
                />
                <Route
                  path="/members"
                  element={
                    <RoutePlaceholder
                      title="Thành viên"
                      description="Danh sách thành viên hoạt động, đã rời Clan và người tuyển."
                    />
                  }
                />
                <Route
                  path="/logs"
                  element={
                    <RoutePlaceholder
                      title="Nhật ký Log"
                      description="Lịch sử thao tác thu chi, thành viên và phân quyền BQT."
                    />
                  }
                />
                <Route element={<ProtectedRoute requiredRole="leader" />}>
                  <Route
                    path="/admin"
                    element={
                      <RoutePlaceholder
                        title="Phân quyền & Cài đặt"
                        description="Duyệt tài khoản BQT, phân quyền chi tiết và cấu hình mức quỹ."
                      />
                    }
                  />
                </Route>
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </HashRouter>
      </AuthProvider>
    </ToastProvider>
  );
}

export default AppRoot;
