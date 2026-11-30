# CLAN ACE SUN Treasury & Clan Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and prepare for GitHub Pages deployment a ReactJS + TypeScript + Supabase internal BQT portal for CLAN ACE SUN covering member management, multi-year income matrix, expenses with compressed receipt images in Supabase Storage, monthly unpaid quick reports, TTV recruiting leaderboard, immutable audit logs, and Leader-managed granular permissions.

**Architecture:** Static React SPA (`HashRouter`) deployed on GitHub Pages talking directly to Supabase (`@supabase/supabase-js`) with zero custom backend server. Authentication maps usernames to `<username>@acesun.clan` via Supabase Auth; authorization, soft-delete leave logic, and immutable `audit_logs` are enforced inside PostgreSQL via RLS policies, RPC functions, and `SECURITY DEFINER` triggers; receipt photos are compressed client-side and stored in a private Supabase Storage bucket (`expense-bills`). UI/UX follows the local `ui-ux-pro-max`, `design-system`, `ui-styling`, and `brand` skills in `.agents/skills/`.

**Tech Stack:** React 19, Vite, TypeScript, Tailwind CSS, Radix UI primitives, Lucide React, Recharts, `html-to-image`, `@supabase/supabase-js`, `react-router-dom` (`HashRouter`), Vitest + React Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-30-clan-ace-sun-design.md`

## Global Constraints

- **Hosting & Routing:** Deploy statically to GitHub Pages using `HashRouter` and configurable Vite `base` (must never 404 on refresh); zero custom backend server or Edge Functions.
- **Secrets Safety:** Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in frontend env; never expose `service_role_key`.
- **Database Security:** Every table has RLS enabled; non-`active` (`pending`/`disabled`) users cannot read any clan data; `audit_logs` is read-only to clients and written solely by PostgreSQL triggers.
- **Financial & Member Rules:** Monthly standard fee defaults to `50000` VND (`clan_settings.monthly_fund_amount`); clearing a monthly cell `DELETE`s the `fund_entries` row (`amount > 0` enforced); cumulative treasury balance = `opening_balance + all_time_income - all_time_expenses`; new members start owing dues in `join_month + 1`; leaving members are always soft-deleted (`left_at`, `active_until`) so historical fund totals never drop.
- **UI/UX & Local Skills:** Persist and follow `.agents/skills/ui-ux-pro-max` (`MASTER.md` + React/Chart/UX guidelines), `design-system` (3-layer CSS tokens), `ui-styling`, and `brand`. Data-Dense Dashboard style with Dark default + Light mode toggle, `Fira Sans` + `Fira Code` (`tabular-nums`), Lucide SVG icons (no emoji icons), visible focus states, `prefers-reduced-motion` support, responsive across `375px`, `768px`, `1024px`, `1440px`.

## Review Focus

- **New member join-month cutoff (`joined_at = 2026-12-01`):** Must be excluded from `2026-12` unpaid Quick Report and begin owing dues in `2027-01`.
- **Mid-month member departure (`left_at`) paid vs. unpaid:** Unpaid leaves immediately archive (`active_until = null`); paid leaves keep roster visibility through end of `left_at` month (`active_until = end_of_month`) and automatically move to `Đã rời clan` on the 1st of next month while preserving all `fund_entries` in totals.
- **Split fund permissions (`can_create_fund` vs. `can_edit_delete_fund`):** QTV with only `can_create_fund` can fill empty cells (`INSERT`) but cannot modify or delete existing paid cells (`UPDATE`/`DELETE`), and clearing a cell issues `DELETE` instead of writing `0`.
- **Cross-year cumulative cash vs. year-scoped KPIs & table reconciliation:** `Số dư quỹ hiện có` sums across all years + `opening_balance`, while `Tổng Thu (năm X)` / `Tổng Chi (năm X)` scope strictly to year `X` and the Fund Matrix includes inactive members with `fund_entries` in year `X` so `TỔNG CỘNG` matches `Tổng Thu (năm X)`.
- **Pending/disabled BQT gate & username sanitization:** Invalid username characters fail form validation before Supabase Auth calls; `pending` and `disabled` accounts see only the status screen and cannot reach clan routes or leak data.

---

## File Structure Map

- `package.json`, `vite.config.ts`, `vitest.config.ts`, `tsconfig.json`, `.env.example` — Build, test, TypeScript, and GitHub Pages subpath config.
- `.github/workflows/deploy.yml` — Automated GitHub Pages build & deploy workflow.
- `design-system/clan-ace-sun/MASTER.md` — Persisted `ui-ux-pro-max` design system source of truth.
- `supabase/migrations/0001_init.sql` & `supabase/README.md` — Full PostgreSQL schema, functions, triggers, RLS, Storage bucket/policies, and Leader bootstrap guide.
- `src/styles/tokens.css`, `src/index.css` — 3-layer design tokens (Dark default + Light theme, `Fira Sans`/`Fira Code`, `tabular-nums`, reduced-motion rules).
- `src/types/database.ts` — Domain and database TypeScript interfaces (`Profile`, `Member`, `FundEntry`, `Expense`, `TtvRecord`, `AuditLog`, `ClanSettings`).
- `src/lib/supabase.ts` — Typed Supabase client wrapper reading `VITE_SUPABASE_*`.
- `src/lib/format.ts` — VND formatting, `usernameToSyntheticEmail`, `normalizeUsername`, date/month helpers.
- `src/lib/clan-rules.ts` — Pure business rules: eligibility, mid-month leave visibility, KPI calculations, unpaid Quick Report builder, Messenger/CSV formatters.
- `src/lib/image-compress.ts` — Client-side Canvas WebP/JPEG compression (`<= 1280px`, `~150KB`) for expense bills.
- `src/components/ui/*` — Reusable accessible UI primitives (Button, Card, Input, Select, Dialog, Badge, Switch, Toast).
- `src/features/auth/*` — `AuthContext.tsx`, `LoginPage.tsx`, `PendingApprovalView.tsx`, `ProtectedRoute.tsx`.
- `src/components/layout/AppShell.tsx` — Responsive sidebar/drawer, header year selector, theme toggle, user badge.
- `src/features/funds/*` — `useFundData.ts`, `FundDashboardPage.tsx`, `FundKpiCards.tsx`, `FundMatrixTable.tsx`, `FundCellModal.tsx`, `DonationFineModal.tsx`, `QuickReportModal.tsx`.
- `src/features/expenses/*` — `ExpensesPage.tsx`, `ExpenseFormModal.tsx`, `ExpenseCategoryChart.tsx`, `BillLightboxModal.tsx`.
- `src/features/ttv/*` — `TtvPage.tsx`, `TtvPodium.tsx`, `TtvMatrixTable.tsx`.
- `src/features/members/*` — `MembersPage.tsx`, `MemberFormModal.tsx`, `LeaveClanModal.tsx`.
- `src/features/logs/*` — `AuditLogsPage.tsx`.
- `src/features/admin/*` — `AdminSettingsPage.tsx` (user approvals, role & 5-permission toggles, `clan_settings` editor).
- `src/App.tsx`, `src/main.tsx` — `HashRouter` route configuration and providers.

---

### Task 1: Project Scaffold, Git Init, Design System (`ui-ux-pro-max`), Tokens & GitHub Pages Workflow

**Files:**
- Create: `package.json`, `index.html`, `vite.config.ts`, `vitest.config.ts`, `tsconfig.json`, `tsconfig.app.json`, `.gitignore`, `.env.example`
- Create: `.github/workflows/deploy.yml`
- Create: `design-system/clan-ace-sun/MASTER.md`
- Create: `src/styles/tokens.css`, `src/index.css`, `src/App.tsx`, `src/main.tsx`
- Test: `src/__tests__/app-smoke.test.tsx`

**Interfaces:**
- Produces: Configured Vite React TS app with `HashRouter`, CSS custom properties (`--bg-canvas`, `--bg-surface`, `--text-primary`, `--accent-primary`, etc.) switching via `data-theme="dark" | "light"`, and Vitest test runner.

- [ ] **Step 1: Initialize git repo and inspect/read local design skills**

Run:
```bash
git init
python3 .agents/skills/ui-ux-pro-max/scripts/search.py "fintech analytics dashboard" --design-system --persist --variance 5 --motion 3 --density 8 -p "CLAN ACE SUN" --output-dir "."
```
Read `.agents/skills/design-system/SKILL.md` and `.agents/skills/ui-styling/SKILL.md` and `design-system/clan-ace-sun/MASTER.md` to align token naming and Tailwind v4/Radix setup.

- [ ] **Step 2: Create `package.json`, `vite.config.ts`, `vitest.config.ts`, `tsconfig.json`, `tsconfig.app.json`, `.gitignore`, `.env.example`, and `.github/workflows/deploy.yml`**

Install dependencies:
- Runtime: `react`, `react-dom`, `react-router-dom`, `@supabase/supabase-js`, `lucide-react`, `recharts`, `html-to-image`, `@radix-ui/react-dialog`, `@radix-ui/react-switch`, `@radix-ui/react-tabs`, `clsx`, `tailwind-merge`
- Dev: `vite`, `@vitejs/plugin-react`, `typescript`, `@types/react`, `@types/react-dom`, `tailwindcss`, `@tailwindcss/vite`, `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`, `jsdom`

`vite.config.ts` sets `base: process.env.VITE_BASE_PATH || './'` so relative assets work seamlessly under any GitHub Pages repository subpath. `.github/workflows/deploy.yml` builds on push to `main` using `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_BASE_PATH: "/${{ github.event.repository.name }}/"` and deploys `./dist` via `actions/deploy-pages@v4`.

- [ ] **Step 3: Write the failing smoke test in `src/__tests__/app-smoke.test.tsx`**

```tsx
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { AppRoot } from '../App';

describe('AppRoot smoke test', () => {
  it('renders CLAN ACE SUN brand title inside HashRouter', () => {
    render(<AppRoot />);
    expect(screen.getByText(/CLAN ACE SUN/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 4: Run smoke test to verify it fails**

Run: `npx vitest run src/__tests__/app-smoke.test.tsx`
Expected: FAIL (`Cannot find module '../App'`).

- [ ] **Step 5: Implement 3-layer design tokens (`src/styles/tokens.css`, `src/index.css`), `index.html` (Google Fonts `Fira Sans` & `Fira Code`), `src/main.tsx`, and minimal `AppRoot` in `src/App.tsx`**

- Define primitive → semantic (`--bg-canvas`, `--bg-surface`, `--bg-elevated`, `--border-subtle`, `--text-primary`, `--text-muted`, `--brand-amber`, `--brand-cobalt`, `--status-paid`, `--status-unpaid`) → component tokens for both `[data-theme="dark"]` (default) and `[data-theme="light"]`, matching `design-system/clan-ace-sun/MASTER.md` and ACE SUN gold/amber + slate tactical contrast (`>= 4.5:1`).
- Include `.tabular-nums { font-variant-numeric: tabular-nums; }` and `@media (prefers-reduced-motion: reduce)` reset.

- [ ] **Step 6: Run test and build to verify pass**

Run: `npx vitest run src/__tests__/app-smoke.test.tsx && npm run build`
Expected: Test PASS, Vite production build exits 0.

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "chore: scaffold React Vite app with ui-ux-pro-max design tokens and GH Pages workflow"
```

---

### Task 2: Supabase Schema, RLS, Triggers, Storage Migration & Base Utilities

**Files:**
- Create: `supabase/migrations/0001_init.sql`
- Create: `supabase/README.md`
- Create: `src/types/database.ts`
- Create: `src/lib/supabase.ts`
- Create: `src/lib/format.ts`
- Test: `src/__tests__/format.test.ts`

**Interfaces:**
- Consumes: Task 1 environment setup.
- Produces:
  - `supabase/migrations/0001_init.sql` defining tables (`clan_settings`, `profiles`, `members`, `fund_entries`, `expenses`, `ttv_records`, `audit_logs`), helper functions (`is_active_staff()`, `is_leader()`, `has_perm(text)`, `soft_leave_member(uuid, date)`), `audit_log_trigger()`, RLS policies, and `expense-bills` storage bucket policies.
  - `src/types/database.ts`: `UserRole`, `UserStatus`, `ClanRole`, `EntryType`, `ExpenseCategory`, `Profile`, `ClanSettings`, `Member`, `FundEntry`, `Expense`, `TtvRecord`, `AuditLog`.
  - `src/lib/format.ts`: `formatVnd(amount: number): string`, `normalizeUsername(raw: string): { valid: boolean; value: string; error?: string }`, `usernameToSyntheticEmail(username: string): string`, `toYearMonthIndex(year: number, month: number): number`, `getJoinYearMonth(joinedAt: string): number`.
  - `src/lib/supabase.ts`: `supabase` client and `isSupabaseConfigured` flag.

- [ ] **Step 1: Write failing unit tests in `src/__tests__/format.test.ts`**

Test cases covering:
- `formatVnd(50000)` → `'50.000 đ'`, `formatVnd(0)` → `'0 đ'`
- `normalizeUsername('  TSTp_01 ')` → `{ valid: true, value: 'tstp_01' }`
- `normalizeUsername('user space')` → `{ valid: false, ... }` (covers Review Focus #5: malformed username rejected before auth call)
- `normalizeUsername('ab')` → `{ valid: false, ... }` (min 3 chars, `[a-z0-9_.-]{3,24}`)
- `usernameToSyntheticEmail('tstp')` → `'tstp@acesun.clan'`

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/format.test.ts`
Expected: FAIL (`Cannot find module '../lib/format'`).

- [ ] **Step 3: Write `supabase/migrations/0001_init.sql` and `supabase/README.md`**

Ensure `0001_init.sql` implements every spec requirement:
- `clan_settings` seeded with `(1, 50000, 0)`.
- `profiles` with `handle_new_user()` trigger inserting `status = 'pending'`, `role = 'qtv'`, all `can_* = false`.
- `members` with `joined_at`, `is_active`, `left_at`, `active_until`, `recruited_by_member_id`. Prevent hard `DELETE` via RLS/trigger if `fund_entries` exist.
- `soft_leave_member(p_member_id uuid, p_left_at date)` `SECURITY DEFINER` RPC checking `has_perm('can_manage_members')`, querying `fund_entries` for `(year(p_left_at), month(p_left_at))` vs `clan_settings.monthly_fund_amount`: if paid `>= monthly_fund_amount`, sets `is_active = false`, `left_at = p_left_at`, `active_until = (date_trunc('month', p_left_at) + interval '1 month - 1 day')::date`; if unpaid, sets `is_active = false`, `left_at = p_left_at`, `active_until = NULL`.
- `fund_entries` (`amount > 0`, partial unique index `(member_id, year, month) WHERE entry_type = 'monthly'`). Separate RLS policies: `INSERT` requires `has_perm('can_create_fund')`, `UPDATE`/`DELETE` require `has_perm('can_edit_delete_fund')`.
- `expenses` & `ttv_records` with respective permission checks.
- `audit_logs` with read-only `SELECT` RLS and `audit_log_trigger()` attached to `members`, `fund_entries`, `expenses`, `ttv_records`, `profiles`, `clan_settings`.
- Private bucket `expense-bills` with `SELECT` for `is_active_staff()` and write policies for `has_perm('can_manage_expenses')`.
- `supabase/README.md`: Step-by-step instructions to run SQL in Supabase SQL Editor, turn off Email Confirmation in Auth settings, promote the first Leader account via 1-line SQL `UPDATE profiles SET role = 'leader', status = 'active' ...`, and set GitHub Repo Secrets.

- [ ] **Step 4: Implement `src/types/database.ts`, `src/lib/supabase.ts`, and `src/lib/format.ts`**

Implement exact types matching `0001_init.sql` and pure helper signatures.

- [ ] **Step 5: Run tests to verify pass**

Run: `npx vitest run src/__tests__/format.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add supabase src/types src/lib src/__tests__/format.test.ts
git commit -m "feat: add Supabase SQL schema, RLS policies, audit triggers, and base format utilities"
```

---

### Task 3: Pure Clan Business Rules Engine (Dues Cutoff, Mid-Month Leave, KPIs & Quick Report)

**Files:**
- Create: `src/lib/clan-rules.ts`
- Test: `src/__tests__/clan-rules.test.ts`

**Interfaces:**
- Consumes: `Member`, `FundEntry`, `Expense`, `ClanSettings` from `src/types/database.ts`; date helpers from `src/lib/format.ts`.
- Produces:
  - `isMemberInActiveRoster(member: Member, refDate: Date): boolean`
  - `isMemberVisibleInYearMatrix(member: Member, year: number, yearEntries: FundEntry[], refDate: Date): boolean`
  - `isMemberBillableForMonth(member: Member, year: number, month: number): boolean`
  - `computeFundSummary(input: { members: Member[]; yearEntries: FundEntry[]; yearExpenses: Expense[]; allTimeIncome: number; allTimeExpense: number; settings: ClanSettings; refDate: Date }): FundSummaryKpis`
  - `buildUnpaidQuickReport(input: { members: Member[]; yearEntries: FundEntry[]; year: number; month: number; monthlyFee: number }): QuickReportResult`
  - `formatMessengerUnpaidText(report: QuickReportResult, generatedDateLabel: string): string`
  - `buildUnpaidReportCsv(report: QuickReportResult): string`

- [ ] **Step 1: Write failing tests in `src/__tests__/clan-rules.test.ts`**

Must assert all business rules & Review Focus cases:
1. **New member join-month rule (Review Focus #1):** Member with `joined_at = '2026-12-01'` has `isMemberBillableForMonth(member, 2026, 12) === false` and `isMemberBillableForMonth(member, 2027, 1) === true`.
2. **Mid-month unpaid leave (Review Focus #2a):** Member with `is_active = false, left_at = '2026-12-15', active_until = null`:
   - `isMemberInActiveRoster(member, new Date('2026-12-20')) === false`
   - `isMemberBillableForMonth(member, 2026, 12) === false`
   - `isMemberVisibleInYearMatrix(member, 2026, entriesWithPastPayment, new Date('2026-12-20')) === true` (historical payments stay visible so `TỔNG CỘNG` reconciles!).
3. **Mid-month paid leave (Review Focus #2b):** Member with `is_active = false, left_at = '2026-12-15', active_until = '2026-12-31'`:
   - `isMemberInActiveRoster(member, new Date('2026-12-20')) === true` (still in clan roster through Dec 31!)
   - `isMemberInActiveRoster(member, new Date('2027-01-01')) === false` (automatically archived on Jan 1!)
   - `computeFundSummary` continues including their paid `fund_entries` in `yearIncome` and `allTimeBalance` even on `2027-01-01` (total fund never drops!).
4. **Cross-year cumulative vs. year-scoped KPIs (Review Focus #4):** With `opening_balance = 500000`, `allTimeIncome = 3000000`, `allTimeExpense = 700000`, `yearIncome = 1000000`, `yearExpense = 200000` → `cumulativeBalance === 2800000`, `yearNet === 800000`.
5. **Unpaid Quick Report (`buildUnpaidQuickReport`, `formatMessengerUnpaidText`, `buildUnpaidReportCsv`):** Separates `0 đ` (`Chưa đóng`) vs `< 50000` (`Đóng thiếu`, e.g., `20000` missing `30000`) and formats Messenger text & UTF-8 BOM CSV cleanly.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/clan-rules.test.ts`
Expected: FAIL (`Cannot find module '../lib/clan-rules'`).

- [ ] **Step 3: Implement `src/lib/clan-rules.ts`**

Implement the 7 exported functions cleanly with shallow nesting and strict year/month boundary math (`year * 12 + month` comparisons, zero timezone drift on `YYYY-MM-DD` strings).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/__tests__/clan-rules.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/clan-rules.ts src/__tests__/clan-rules.test.ts
git commit -m "feat: implement pure clan dues, soft-leave, KPI, and quick report engine"
```

---

### Task 4: Auth Context, Permission Helpers, Login/Pending Gate & Responsive AppShell

**Files:**
- Create: `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/Badge.tsx`, `src/components/ui/Input.tsx`, `src/components/ui/Dialog.tsx`, `src/components/ui/Toast.tsx`
- Create: `src/features/auth/permissions.ts`, `src/features/auth/AuthContext.tsx`, `src/features/auth/LoginPage.tsx`, `src/features/auth/PendingApprovalView.tsx`, `src/features/auth/ProtectedRoute.tsx`
- Create: `src/components/layout/AppShell.tsx`
- Modify: `src/App.tsx`
- Test: `src/__tests__/auth-gate.test.tsx`

**Interfaces:**
- Consumes: `supabase` (`src/lib/supabase.ts`), `normalizeUsername` / `usernameToSyntheticEmail` (`src/lib/format.ts`), `Profile` (`src/types/database.ts`).
- Produces:
  - `hasPermission(profile: Profile | null, perm: PermissionKey): boolean`
  - `useAuth()` hook providing `{ session, profile, loading, signIn, signUp, signOut, refreshProfile }`
  - `AppShell` providing `{ selectedYear, setSelectedYear, theme, toggleTheme }` via props or `YearThemeContext`.

- [ ] **Step 1: Write failing tests in `src/__tests__/auth-gate.test.tsx`**

Test cases covering:
1. Unauthenticated user visiting protected route renders Login screen (`/login`) with `Tên đăng nhập` & `Mật khẩu` form.
2. Submitting invalid username (e.g., `'bad user!'`) shows inline validation error without calling `supabase.auth.signInWithPassword` (Review Focus #5).
3. User with `profile.status === 'pending'` or `'disabled'` sees `PendingApprovalView` and does NOT render clan navigation or fund data (Review Focus #5).
4. `hasPermission(qtvProfile, 'can_create_fund')` returns `true` only when `status === 'active'` and `can_create_fund === true`; `leader` with `status === 'active'` always returns `true` for all permissions.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/auth-gate.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement accessible UI primitives (`src/components/ui/*`), `permissions.ts`, `AuthContext.tsx`, `LoginPage.tsx`, `PendingApprovalView.tsx`, `ProtectedRoute.tsx`, `AppShell.tsx`, and wire `HashRouter` in `src/App.tsx`**

Follow `ui-ux-pro-max` & `ui-styling` rules:
- Modals use `@radix-ui/react-dialog` (auto focus-trap + ESC + return focus).
- Forms use `<form onSubmit={...}>` with `e.preventDefault()`.
- Sidebar items: `Tổng quan & Thu quỹ` (`/`), `Chi quỹ & Bill` (`/expenses`), `Đua Top TTV` (`/ttv`), `Thành viên` (`/members`), `Nhật ký Log` (`/logs`), and `Phân quyền & Cài đặt` (`/admin` — rendered only when `profile.role === 'leader'`).
- Header includes Year selector (`2026`..`2030`, defaulting to current year), Dark/Light theme toggle persisted in `localStorage`, and Sign Out button.

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run src/__tests__/auth-gate.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components src/features/auth src/App.tsx src/__tests__/auth-gate.test.tsx
git commit -m "feat: add AuthContext, pending approval gate, UI primitives, and AppShell"
```

---

### Task 5: Fund Dashboard, Monthly Income Matrix & Quick Unpaid Report Modal

**Files:**
- Create: `src/features/funds/useFundData.ts`
- Create: `src/features/funds/FundKpiCards.tsx`
- Create: `src/features/funds/FundMatrixTable.tsx`
- Create: `src/features/funds/FundCellModal.tsx`
- Create: `src/features/funds/DonationFineModal.tsx`
- Create: `src/features/funds/QuickReportModal.tsx`
- Create: `src/features/funds/FundDashboardPage.tsx`
- Modify: `src/App.tsx` (mount `FundDashboardPage` at `/`)
- Test: `src/__tests__/fund-matrix.test.tsx`

**Interfaces:**
- Consumes: `useAuth` / `hasPermission`, `computeFundSummary`, `buildUnpaidQuickReport`, `formatMessengerUnpaidText`, `buildUnpaidReportCsv`, `isMemberVisibleInYearMatrix`, `formatVnd`.
- Produces: Complete `/` route with 5 KPI cards, dense sticky-column matrix (`T1..T12`, `Ủng hộ`, `Tiền phạt`, `Tổng đóng góp`, `TỔNG CỘNG`), permission-gated cell editing (`INSERT` vs `UPDATE`/`DELETE`), and Quick Report modal (Copy text, PNG download via `html-to-image`, CSV download).

- [ ] **Step 1: Write failing tests in `src/__tests__/fund-matrix.test.tsx`**

Test cases covering:
1. Renders 5 KPI cards (`Thành viên hoạt động`, `Tổng Thu`, `Tổng Chi`, `Chênh lệch năm`, `Số dư quỹ hiện có`) with `tabular-nums` formatted VND values.
2. **Permission split test (Review Focus #3):** When user has `can_create_fund = true` and `can_edit_delete_fund = false`:
   - Clicking an empty month cell opens `FundCellModal` with save (`INSERT`) enabled and `50.000 đ` quick-fill button.
   - Clicking an already-paid month cell (`50.000 đ`) shows read-only notice / disables Save & Delete buttons.
   - Clicking `Xoá ô quỹ` when permitted calls `deleteMonthlyFundEntry` (never `upsert` with `0`).
3. Clicking `Xuất báo cáo nhanh` opens `QuickReportModal`, lists only unpaid/underpaid billable members for selected month, and clicking `Copy gửi Messenger` writes the formatted text to `navigator.clipboard.writeText`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/fund-matrix.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `useFundData.ts` and the Fund Dashboard components**

Apply `ui-ux-pro-max` React rules:
- Use `useDeferredValue(searchQuery)` for filtering the member matrix.
- Derive filtered rows and column totals during render (no `useEffect` sync).
- Sticky left columns (`STT`, `Tên Ingame`) + crisp horizontal scroll on smaller viewports; highlight hovered row; `TỔNG CỘNG` footer row.
- `QuickReportModal` renders a clean branded card `div` ref for `toPng()` (`html-to-image`) export in addition to Copy Messenger text and CSV download.

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run src/__tests__/fund-matrix.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/funds src/App.tsx src/__tests__/fund-matrix.test.tsx
git commit -m "feat: add Fund Dashboard, monthly matrix with split RLS actions, and Quick Report modal"
```

---

### Task 6: Expenses Management, Client Bill Compression, Storage Upload & Category Chart

**Files:**
- Create: `src/lib/image-compress.ts`
- Create: `src/features/expenses/ExpenseCategoryChart.tsx`
- Create: `src/features/expenses/ExpenseFormModal.tsx`
- Create: `src/features/expenses/BillLightboxModal.tsx`
- Create: `src/features/expenses/ExpensesPage.tsx`
- Modify: `src/App.tsx` (mount `ExpensesPage` at `/expenses`)
- Test: `src/__tests__/expenses.test.tsx`

**Interfaces:**
- Consumes: `supabase.storage.from('expense-bills')`, `hasPermission(profile, 'can_manage_expenses')`, `formatVnd`.
- Produces:
  - `compressBillImage(file: File, options?: { maxWidth?: number; quality?: number }): Promise<Blob>`
  - `/expenses` page with category bar chart + accessible breakdown table, expense CRUD table, compressed bill upload, and signed-URL bill lightbox preview.

- [ ] **Step 1: Write failing tests in `src/__tests__/expenses.test.tsx`**

Test cases covering:
1. Validates required fields (`title`, `amount > 0`, `category`, `spent_at`) and rejects non-positive amount on form submit.
2. When `hasPermission(profile, 'can_manage_expenses') === false`, hides `Thêm khoản chi` / `Sửa` / `Xoá` buttons while still allowing viewing expense rows and opening the bill preview modal.
3. Rejects non-image files in bill upload input with clear inline error.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/expenses.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `image-compress.ts`, `ExpenseCategoryChart.tsx`, `ExpenseFormModal.tsx`, `BillLightboxModal.tsx`, and `ExpensesPage.tsx`**

- `ExpenseCategoryChart.tsx` uses Recharts horizontal/vertical `BarChart` sorted descending by category spend + accessible summary table (`ui-ux-pro-max` chart guideline: do not rely on color alone).
- `compressBillImage` uses Canvas + `toBlob('image/webp', 0.8)` (with JPEG fallback) capped at `maxWidth = 1280` before uploading to `expense-bills/${year}/${crypto.randomUUID()}.webp`.
- `BillLightboxModal` calls `supabase.storage.from('expense-bills').createSignedUrl(path, 300)` on open.

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run src/__tests__/expenses.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/image-compress.ts src/features/expenses src/App.tsx src/__tests__/expenses.test.tsx
git commit -m "feat: add Expenses module with compressed bill uploads and category chart"
```

---

### Task 7: Members Management (Soft-Leave Flow) & Đua Top TTV Leaderboard

**Files:**
- Create: `src/features/members/MemberFormModal.tsx`
- Create: `src/features/members/LeaveClanModal.tsx`
- Create: `src/features/members/MembersPage.tsx`
- Create: `src/features/ttv/TtvPodium.tsx`
- Create: `src/features/ttv/TtvMatrixTable.tsx`
- Create: `src/features/ttv/TtvPage.tsx`
- Modify: `src/App.tsx` (mount `/members` and `/ttv`)
- Test: `src/__tests__/members-ttv.test.tsx`

**Interfaces:**
- Consumes: `isMemberInActiveRoster`, `hasPermission` (`can_manage_members`, `can_manage_ttv`), `supabase.rpc('soft_leave_member', ...)`.
- Produces:
  - `/members` page with `Đang hoạt động` vs `Đã rời clan` tabs, add/edit modal (optional `Người tuyển` + auto `+1` TTV prompt when `can_manage_ttv`), and `LeaveClanModal` explaining clearly whether the member will archive immediately (unpaid) or at month-end (paid).
  - `/ttv` page with Top 3 Podium cards (year or selected month) and sorted `T1..T12` + `Tổng Năm` table with `+1`/`-1`/direct edit controls.

- [ ] **Step 1: Write failing tests in `src/__tests__/members-ttv.test.tsx`**

Test cases covering:
1. `MembersPage` splits members using `isMemberInActiveRoster(member, now)` into `Đang hoạt động` and `Đã rời clan` tabs; a member with `active_until` in current month remains in `Đang hoạt động` with badge `Rời cuối tháng`.
2. Submitting `LeaveClanModal` invokes `supabase.rpc('soft_leave_member', { p_member_id, p_left_at })` and never calls hard `delete()`.
3. `TtvPage` ranks Top 3 members descending by total TTV points for the selected year and disables `+1`/`-1` buttons when `can_manage_ttv` is `false`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/members-ttv.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `MembersPage.tsx`, `MemberFormModal.tsx`, `LeaveClanModal.tsx`, `TtvPodium.tsx`, `TtvMatrixTable.tsx`, and `TtvPage.tsx`**

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run src/__tests__/members-ttv.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/members src/features/ttv src/App.tsx src/__tests__/members-ttv.test.tsx
git commit -m "feat: add Members soft-leave management and Dua Top TTV leaderboard"
```

---

### Task 8: Immutable Audit Logs Viewer & Leader Admin / Permissions Panel

**Files:**
- Create: `src/features/logs/AuditLogsPage.tsx`
- Create: `src/features/admin/AdminSettingsPage.tsx`
- Modify: `src/App.tsx` (mount `/logs` and Leader-only `/admin`)
- Test: `src/__tests__/logs-admin.test.tsx`

**Interfaces:**
- Consumes: `audit_logs`, `profiles`, `clan_settings`, `useAuth` (`profile.role === 'leader'`).
- Produces:
  - `/logs` filterable by actor, action, target label, and date range, formatting `old_value → new_value` JSON diffs cleanly in Vietnamese.
  - `/admin` guarded to `leader` role: approve/disable `pending`/`active`/`disabled` accounts, set `role` (`co_leader` | `qtv`), toggle the 5 `can_*` switches (`@radix-ui/react-switch`), and update `clan_settings` (`monthly_fund_amount`, `opening_balance`).

- [ ] **Step 1: Write failing tests in `src/__tests__/logs-admin.test.tsx`**

Test cases covering:
1. Non-leader (`qtv` or `co_leader`) navigating to `/admin` sees an access-denied message and cannot view or toggle user permissions.
2. Leader toggling `can_create_fund` switch on a QTV row sends `supabase.from('profiles').update({ can_create_fund: true }).eq('id', ...)` and updates UI state.
3. `AuditLogsPage` renders log rows with `actor_display`, `action`, `target_label`, and `old_value → new_value` diff without any edit/delete controls.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/logs-admin.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `AuditLogsPage.tsx` and `AdminSettingsPage.tsx`**

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run src/__tests__/logs-admin.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/logs src/features/admin src/App.tsx src/__tests__/logs-admin.test.tsx
git commit -m "feat: add immutable Audit Logs viewer and Leader permissions/settings console"
```

---

### Task 9: End-to-End Verification, UI/UX Pre-Delivery Audit & Production Build Check

**Files:**
- Modify: Any file needing TypeScript, accessibility, responsive, or checklist fixes discovered during verification.

- [ ] **Step 1: Run full test suite, TypeScript typecheck, and Vite production build**

Run:
```bash
npx vitest run
npx tsc --noEmit
npm run build
```
Expected: All tests PASS with 0 failures, `tsc --noEmit` exits 0, `npm run build` outputs clean `dist/` bundle.

- [ ] **Step 2: Audit against `ui-ux-pro-max` Pre-Delivery Checklist**

Verify in source code:
- Zero emojis used as UI icons (all Lucide SVGs).
- `cursor-pointer` on clickable buttons/cells; visible `:focus-visible` ring.
- `prefers-reduced-motion` honored in `src/styles/tokens.css`.
- Contrast & tabular numerals (`tabular-nums`) on all financial amounts and table columns.
- Responsive layouts checked for `375px`, `768px`, `1024px`, `1440px` (mobile bottom/drawer nav + scrollable matrix).

- [ ] **Step 3: Commit any final fixes**

```bash
git status
git commit -am "chore: pass full test suite, typecheck, and ui-ux-pro-max pre-delivery audit"
```
