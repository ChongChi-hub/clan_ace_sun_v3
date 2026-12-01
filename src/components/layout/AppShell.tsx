import * as DialogPrimitive from '@radix-ui/react-dialog';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  Clock,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageCircle,
  Moon,
  Receipt,
  ScrollText,
  ShieldCheck,
  Sun,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Select } from '../ui/Select';
import { useAuth } from '../../features/auth/AuthContext';
import { getEffectiveBranchScope, STAFF_BRANCH_LABELS } from '../../features/auth/permissions';
import { useChat } from '../../features/chat/ChatContext';
import { cn } from '../../lib/cn';
import type { StaffBranchScope, UserRole } from '../../types/database';

export type ThemeMode = 'dark' | 'light';

export interface AppShellContextValue {
  selectedYear: number;
  setSelectedYear: (year: number) => void;
  selectedBranch: StaffBranchScope;
  setSelectedBranch: (branch: StaffBranchScope) => void;
  theme: ThemeMode;
  toggleTheme: () => void;
}

const THEME_STORAGE_KEY = 'clan-ace-sun-theme';
const YEAR_OPTIONS = [2026, 2027, 2028, 2029, 2030] as const;

const AppShellContext = createContext<AppShellContextValue | null>(null);

export function useAppShell(): AppShellContextValue {
  const ctx = useContext(AppShellContext);
  if (!ctx) {
    throw new Error('useAppShell must be used within AppShell');
  }
  return ctx;
}

function getInitialYear(): number {
  const currentYear = new Date().getFullYear();
  return Math.min(2030, Math.max(2026, currentYear));
}

function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined' || typeof window.localStorage?.getItem !== 'function') {
    return 'dark';
  }
  const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
  return stored === 'light' || stored === 'dark' ? stored : 'dark';
}

const roleLabels: Record<UserRole, string> = {
  leader: 'Leader',
  co_leader: 'Co-Leader',
  qtv: 'QTV',
};

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  leaderOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Tổng quan & Thu quỹ', icon: LayoutDashboard },
  { to: '/expenses', label: 'Chi quỹ & Bill', icon: Receipt },
  { to: '/ttv', label: 'Đua Top TTV', icon: Trophy },
  { to: '/members', label: 'Thành viên', icon: Users },
  { to: '/cus', label: 'Thông báo CUS', icon: Megaphone },
  { to: '/chat', label: 'Chat BQT', icon: MessageCircle },
  { to: '/logs', label: 'Nhật ký Log', icon: ScrollText },
  { to: '/admin', label: 'Phân quyền & Cài đặt', icon: ShieldCheck, leaderOnly: true },
];

function SidebarNav({
  isLeader,
  onNavigate,
}: {
  isLeader: boolean;
  onNavigate?: () => void;
}) {
  const { unreadCount } = useChat();
  const visibleItems = NAV_ITEMS.filter((item) => !item.leaderOnly || isLeader);

  return (
    <nav aria-label="Điều hướng chính" className="flex flex-col gap-1 px-3 py-4">
      {visibleItems.map((item) => {
        const Icon = item.icon;
        const showUnread = item.to === '/chat' && unreadCount > 0;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-150 cursor-pointer',
                isActive
                  ? 'bg-[var(--brand-amber)]/15 text-[var(--brand-amber)] border border-[var(--brand-amber)]/30'
                  : 'text-[var(--text-muted)] border border-transparent hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
              )
            }
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate flex-1">{item.label}</span>
            {showUnread && (
              <span
                data-testid="sidebar-chat-unread"
                aria-label={`${unreadCount} tin nhắn chưa đọc`}
                className="inline-flex min-w-5 h-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[11px] font-bold text-white shadow-xs"
              >
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </NavLink>
        );
      })}
    </nav>
  );
}

function formatHeaderTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function formatHeaderDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

function HeaderClock() {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const timeText = formatHeaderTime(now);
  const dateText = formatHeaderDate(now);

  return (
    <time
      dateTime={now.toISOString()}
      data-testid="header-clock"
      title={`Thời gian hiện tại: ${timeText} — ${dateText}`}
      className="hidden sm:inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-2.5 text-xs font-mono-data text-[var(--text-primary)] whitespace-nowrap"
    >
      <Clock className="h-3.5 w-3.5 shrink-0 text-[var(--brand-amber)]" aria-hidden="true" />
      <span>{timeText}</span>
      <span className="hidden md:inline text-[var(--text-muted)]" aria-hidden="true">
        •
      </span>
      <span className="hidden md:inline text-[var(--text-muted)]">{dateText}</span>
    </time>
  );
}

function BrandMark() {
  return (
    <div className="flex items-center gap-3 px-4 py-4 border-b border-[var(--border-subtle)]">
      <img
        src="./icons/icon-192.png"
        alt="CLAN ACE SUN Logo"
        className="h-10 w-10 shrink-0 rounded-lg object-cover ring-1 ring-[var(--brand-amber)]/40"
      />
      <div className="min-w-0">
        <p className="font-mono text-sm font-bold tracking-wider text-[var(--text-primary)] truncate">
          CLAN ACE SUN
        </p>
        <p className="text-xs text-[var(--text-muted)] truncate">Quản trị Quỹ &amp; TTV</p>
      </div>
    </div>
  );
}

/** Responsive dashboard shell providing year selector, dark/light theme toggle, and BQT sidebar. */
export function AppShell({ children }: { children?: ReactNode }) {
  const { profile, signOut } = useAuth();
  const { unreadCount } = useChat();
  const [selectedYear, setSelectedYear] = useState<number>(getInitialYear);
  const [branchPreference, setBranchPreference] = useState<StaffBranchScope>('all');
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const effectiveScope = getEffectiveBranchScope(profile);
  const selectedBranch: StaffBranchScope =
    effectiveScope === 'all' ? branchPreference : effectiveScope;

  const setSelectedBranch = useCallback(
    (next: StaffBranchScope) => {
      if (effectiveScope !== 'all') return;
      setBranchPreference(next);
    },
    [effectiveScope]
  );

  useEffect(() => {
    const baseTitle = 'CLAN ACE SUN — Quản Lý Quỹ & Thành Viên';
    document.title = unreadCount > 0 ? `(${unreadCount > 99 ? '99+' : unreadCount}) ${baseTitle}` : baseTitle;
  }, [unreadCount]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      if (typeof window.localStorage?.setItem === 'function') {
        window.localStorage.setItem(THEME_STORAGE_KEY, theme);
      }
    } catch {
      // Ignore storage quota errors in restricted browsers.
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const contextValue = useMemo<AppShellContextValue>(
    () => ({ selectedYear, setSelectedYear, selectedBranch, setSelectedBranch, theme, toggleTheme }),
    [selectedYear, selectedBranch, setSelectedBranch, theme, toggleTheme]
  );

  const isLeaderUser = profile?.role === 'leader';

  return (
    <AppShellContext.Provider value={contextValue}>
      <div className="min-h-screen flex bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-x-clip">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <BrandMark />
          <div className="flex-1 overflow-y-auto">
            <SidebarNav isLeader={isLeaderUser} />
          </div>
          {profile && (
            <div className="border-t border-[var(--border-subtle)] p-4 text-xs">
              <p className="font-medium text-[var(--text-primary)] truncate">{profile.display_name}</p>
              <p className="mt-0.5 font-mono text-[var(--text-muted)] truncate">@{profile.username}</p>
            </div>
          )}
        </aside>

        {/* Mobile Drawer Navigation */}
        <DialogPrimitive.Root open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
          <DialogPrimitive.Portal>
            <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[var(--modal-scrim)] backdrop-blur-xs lg:hidden" />
            <DialogPrimitive.Content
              aria-describedby={undefined}
              className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xl)] lg:hidden"
            >
              <div className="flex items-center justify-between pr-3 border-b border-[var(--border-subtle)]">
                <div className="flex items-center gap-3 px-4 py-4">
                  <img
                    src="./icons/icon-192.png"
                    alt="CLAN ACE SUN Logo"
                    className="h-9 w-9 shrink-0 rounded-lg object-cover ring-1 ring-[var(--brand-amber)]/40"
                  />
                  <DialogPrimitive.Title className="font-mono text-sm font-bold tracking-wider">
                    CLAN ACE SUN
                  </DialogPrimitive.Title>
                </div>
                <DialogPrimitive.Close
                  aria-label="Đóng menu điều hướng"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </DialogPrimitive.Close>
              </div>
              <div className="flex-1 overflow-y-auto">
                <SidebarNav isLeader={isLeaderUser} onNavigate={() => setMobileMenuOpen(false)} />
              </div>
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>

        {/* Main Workspace */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-4 backdrop-blur-xs sm:px-6">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                aria-label="Mở menu điều hướng"
                onClick={() => setMobileMenuOpen(true)}
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] lg:hidden cursor-pointer"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 inline-flex min-w-4 h-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>
              <span className="font-mono text-sm font-bold tracking-wider text-[var(--brand-amber)] lg:hidden truncate">
                CLAN ACE SUN
              </span>
              {profile && (
                <div className="hidden sm:flex items-center gap-2">
                  <span className="text-sm font-medium text-[var(--text-primary)] truncate max-w-[180px]">
                    {profile.display_name}
                  </span>
                  <Badge variant={profile.role === 'leader' ? 'warning' : 'cobalt'}>
                    {roleLabels[profile.role]}
                  </Badge>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              <HeaderClock />

              {effectiveScope === 'all' ? (
                <div className="w-28 sm:w-32">
                  <Select
                    aria-label="Chọn nhánh"
                    value={selectedBranch}
                    onChange={(e) => setSelectedBranch(e.target.value as StaffBranchScope)}
                    className="h-9 text-xs sm:text-sm"
                  >
                    <option value="all">Cả 2 nhánh</option>
                    <option value="nhanh_1">Nhánh 1</option>
                    <option value="nhanh_2">Nhánh 2</option>
                  </Select>
                </div>
              ) : (
                <Badge variant="cobalt" className="h-9 px-2.5 text-xs whitespace-nowrap">
                  {STAFF_BRANCH_LABELS[effectiveScope]}
                </Badge>
              )}

              <div className="w-24 sm:w-28">
                <Select
                  aria-label="Chọn năm"
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  className="h-9 text-xs sm:text-sm font-mono-data"
                >
                  {YEAR_OPTIONS.map((year) => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  ))}
                </Select>
              </div>

              <Button
                variant="ghost"
                size="sm"
                aria-label={theme === 'dark' ? 'Chuyển giao diện sáng' : 'Chuyển giao diện tối'}
                onClick={toggleTheme}
                className="h-9 w-9 px-0 border border-[var(--border-subtle)]"
              >
                {theme === 'dark' ? (
                  <Sun className="h-4 w-4 text-[var(--brand-amber)]" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4 text-[var(--brand-cobalt)]" aria-hidden="true" />
                )}
              </Button>

              <Button variant="ghost" size="sm" onClick={() => void signOut()} className="h-9 border border-[var(--border-subtle)]">
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Đăng xuất</span>
              </Button>
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-6">
            <div className="mx-auto w-full max-w-7xl">{children ?? <Outlet />}</div>
          </main>
        </div>
      </div>
    </AppShellContext.Provider>
  );
}
