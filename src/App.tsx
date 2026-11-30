import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { ToastProvider } from './components/ui/Toast';
import { AdminSettingsPage } from './features/admin/AdminSettingsPage';
import { AuthProvider } from './features/auth/AuthContext';
import { LoginPage } from './features/auth/LoginPage';
import { ProtectedRoute } from './features/auth/ProtectedRoute';
import { CusAnnouncementPage } from './features/cus/CusAnnouncementPage';
import { ExpensesPage } from './features/expenses/ExpensesPage';
import { FundDashboardPage } from './features/funds/FundDashboardPage';
import { AuditLogsPage } from './features/logs/AuditLogsPage';
import { MembersPage } from './features/members/MembersPage';
import { TtvPage } from './features/ttv/TtvPage';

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
                <Route path="/" element={<FundDashboardPage />} />
                <Route path="/expenses" element={<ExpensesPage />} />
                <Route path="/ttv" element={<TtvPage />} />
                <Route path="/members" element={<MembersPage />} />
                <Route path="/cus" element={<CusAnnouncementPage />} />
                <Route path="/logs" element={<AuditLogsPage />} />
                <Route element={<ProtectedRoute requiredRole="leader" />}>
                  <Route path="/admin" element={<AdminSettingsPage />} />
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
