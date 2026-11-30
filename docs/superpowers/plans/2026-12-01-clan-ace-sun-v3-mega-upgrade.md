# CLAN ACE SUN v3 Mega Upgrade Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or executing-plans to implement this plan task-by-task.

**Goal:** Implement 6 major upgrades for CLAN ACE SUN: (1) Weekly Custom history, settlement to expenses/fines & template library; (2) Public read-only transparency portal & PNG export; (3) TTV monthly snapshots, smart unpaid reminders & member status tags; (4) Dashboard actionable alerts, mobile month-card fund view & PWA; (5) Real-time Messenger-style BQT chat with online/offline presence; (6) New `(ACE) Sun` logo for favicon, sidebar, login & PWA icons.

**Architecture:** Supabase PostgreSQL migrations (`0003_mega_upgrade.sql`) with RLS, Realtime publication on `chat_messages`, and a safe `SECURITY DEFINER` RPC `get_public_clan_report` for `/public`. React 19 + TypeScript + Vite frontend with modular feature folders (`cus`, `public`, `chat`, `funds`, `ttv`, `members`) and `html-to-image` PNG export.

**Tech Stack:** React 19, TypeScript, Vite 7, Tailwind CSS 4, Supabase (`@supabase/supabase-js` Postgres + Auth + Realtime + Presence), `html-to-image`, Vitest + Testing Library.

---

### Task 1: Brand Logo, Favicon & PWA Setup (Req 4c + Req 6)
- Generate PNG icons (`public/logo.png`, `public/favicon.png`, `public/icons/icon-192.png`, `public/icons/icon-512.png`, `public/icons/apple-touch-icon.png`) from the uploaded `(ACE) Sun` logo.
- Add `public/manifest.webmanifest` and `public/sw.js`.
- Update `index.html` with favicon, apple-touch-icon, manifest, and theme-color.
- Update `src/main.tsx` to register `sw.js` in production.
- Update `src/components/layout/AppShell.tsx` and `src/features/auth/LoginPage.tsx` to render `./logo.png` instead of the `Shield` icon.

### Task 2: Supabase Migration `0003_mega_upgrade.sql` & TypeScript Types
- Add `status_tags text[] NOT NULL DEFAULT '{}'` to `public.members`.
- Add `last_seen_at timestamptz` to `public.profiles` + RLS policy allowing active staff to read active staff profiles (for chat & presence).
- Create `public.cus_templates`, `public.cus_events`, `public.ttv_monthly_snapshots`, and `public.chat_messages` with proper RLS & indexes.
- Enable `supabase_realtime` on `public.chat_messages`.
- Create `public.get_public_clan_report(p_year integer, p_month integer)` RPC for `/public` read-only transparency view, granting `EXECUTE` to `anon, authenticated`.
- Apply migration to Supabase `zlvtvejemwyyhssisxtm` via `supabase_mcp`.
- Update `src/types/database.ts`.

### Task 3: Custom (CUS) Templates, History & Fund/Expense Settlement (Req 1)
- Update `src/features/cus/CusAnnouncementPage.tsx` (and helper modules if needed) with:
  - Template library backed by `cus_templates` (save, load, delete, plus built-in presets).
  - Event history & results tab backed by `cus_events` (date, map, mode, Top 1-3 teams, prize amounts, penalties list with member picker, bounty notes).
  - One-click **"Chốt & Ghi nhận Quỹ/Chi"** that inserts total prize into `expenses`, inserts each penalty into `fund_entries` (`entry_type: 'fine'`), and marks the event `is_settled = true`.

### Task 4: Public Transparency Portal `/public` & PNG Export (Req 2)
- Create `src/lib/export-png.ts` wrapping `html-to-image` `toPng`.
- Create `src/features/public/PublicPortalPage.tsx` calling `supabase.rpc('get_public_clan_report', { p_year, p_month })`, allowing members to search their ingame name for fund status, view monthly TTV leaderboard, and view transparent expenses/balance.
- Mount `/public` outside `ProtectedRoute` in `src/App.tsx` and add a link on `src/features/auth/LoginPage.tsx`.
- Add **"Tải ảnh PNG"** buttons to `FundDashboardPage.tsx` / `FundMatrixTable.tsx` and `TtvPage.tsx`.

### Task 5: Member Tags, Smart Unpaid Reminder, TTV Snapshots, Dashboard Alerts & Mobile Fund View (Req 3 + Req 4a + Req 4b)
- Update `src/features/members/MemberFormModal.tsx` and `src/features/members/MembersPage.tsx` to support `status_tags` (`Nghỉ phép dài hạn`, `TVM chưa đổi tên`, `Nhắc đóng phạt`) with badges and tag filter.
- Update `src/features/ttv/TtvPage.tsx` to support **"Chốt Top TTV tháng X"** (`ttv_monthly_snapshots`) and display archived monthly Top 1-3 history with `reward_paid` toggle.
- Update `src/features/funds/FundDashboardPage.tsx` & `src/features/funds/FundMatrixTable.tsx`:
  - Top actionable alert banner (unpaid count for current month, pending BQT count for Leader, weekly CUS reminder).
  - Filter **"Chưa đóng tháng này"** + **"Copy nhắc đóng quỹ"** button.
  - Mobile-friendly single-month card view (`md:hidden`) for 1-hand fund toggling.

### Task 6: Real-time Messenger-style BQT Chat & Presence (Req 5)
- Create `src/features/chat/chat-utils.ts` with `formatChatTimestamp` (`HH:mm` within 24h, `Thứ ..., DD/MM/YYYY HH:mm` when > 24h) and `formatPresenceStatus` (`Đang hoạt động`, `Offline vài giây trước`, `1 phút trước`, ..., `1 tiếng trước`, ..., `1 ngày trước`, ..., capped at `Offline 7 ngày trước`).
- Create `src/features/chat/ChatContext.tsx` managing Realtime subscription on `chat_messages`, Realtime Presence (`bqt-presence`), `profiles.last_seen_at` heartbeat/unload updates, and unread message count.
- Create `src/features/chat/BqtChatPage.tsx` at `/chat` and add `Chat BQT` nav item with unread badge in `AppShell.tsx`.

### Task 7: Comprehensive Tests, Verification & Deploy
- Add/update Vitest unit & component tests for all new features.
- Run `npx vitest run`, `npx tsc --noEmit`, `npm run build`.
- Commit, push to `main`, and verify GitHub Pages deployment.
