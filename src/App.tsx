import { Shield } from 'lucide-react';
import { HashRouter, Route, Routes } from 'react-router-dom';

function PortalShell() {
  return (
    <main
      className="min-h-screen flex items-center justify-center p-6"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
    >
      <section
        className="w-full max-w-lg rounded-xl p-6 border"
        style={{
          backgroundColor: 'var(--card-bg)',
          borderColor: 'var(--card-border)',
          boxShadow: 'var(--card-shadow)',
        }}
      >
        <div className="flex items-center gap-3 mb-3">
          <span
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg"
            style={{ backgroundColor: 'var(--status-warning-bg)', color: 'var(--brand-amber)' }}
          >
            <Shield className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-lg font-bold tracking-wide">CLAN ACE SUN</h1>
            <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
              Cổng quản trị quỹ &amp; thành viên nội bộ BQT
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}

/** Root application component wrapped in HashRouter for GitHub Pages compatibility. */
export function AppRoot() {
  return (
    <HashRouter>
      <Routes>
        <Route path="*" element={<PortalShell />} />
      </Routes>
    </HashRouter>
  );
}

export default AppRoot;
