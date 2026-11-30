# Hướng dẫn cấu hình Supabase cho CLAN ACE SUN

Ứng dụng chạy 100% static trên GitHub Pages, sử dụng Supabase làm cơ sở dữ liệu PostgreSQL, xác thực (Auth), phân quyền (RLS), nhật ký (Triggers) và lưu ảnh hoá đơn (Storage).

---

## Bước 1: Tạo Project & Chạy Migration SQL

1. Tạo project mới trên [Supabase Dashboard](https://supabase.com/dashboard).
2. Vào **SQL Editor** → **New query**.
3. Copy toàn bộ nội dung file [`migrations/0001_init.sql`](./migrations/0001_init.sql) dán vào và nhấn **Run**.
4. Kiểm tra kết quả:
   - Tab **Table Editor** có đủ 7 bảng: `clan_settings`, `profiles`, `members`, `fund_entries`, `expenses`, `ttv_records`, `audit_logs`.
   - Tab **Storage** có bucket private tên `expense-bills`.

---

## Bước 2: Tắt Email Confirmation trong Supabase Auth

Vì ứng dụng đăng nhập bằng **Tên đăng nhập** (tự map sang email nội bộ `<username>@acesun.clan`), cần tắt xác thực qua email thật:

1. Vào **Authentication** → **Providers** → **Email**.
2. Tắt tuỳ chọn **Confirm email** (`OFF`).
3. Nhấn **Save**.

---

## Bước 3: Khởi tạo tài khoản Leader đầu tiên

1. Mở ứng dụng (local hoặc bản deploy), chuyển sang tab **Đăng ký** và tạo tài khoản cho Leader (ví dụ username: `tstp`, tên hiển thị: `『ACE』TSTp`).
   - Mặc định tài khoản mới có `status = 'pending'`, `role = 'qtv'`.
2. Quay lại **Supabase Dashboard → SQL Editor** và chạy câu lệnh 1 dòng sau (thay `tstp` bằng username vừa đăng ký):

```sql
UPDATE public.profiles SET role = 'leader', status = 'active' WHERE username = 'tstp';
```

3. Quay lại web và đăng nhập lại (hoặc tải lại trang) — tài khoản đã có toàn quyền Leader và có thể duyệt các Co-Leader/QTV khác ngay trong trang **Phân quyền**.

---

## Bước 4: Cấu hình biến môi trường & GitHub Repo Secrets

Lấy `Project URL` và `anon public` key trong **Project Settings → API** (tuyệt đối **không** dùng `service_role` key ở frontend).

### Chạy local
Tạo file `.env.local` từ `.env.example`:

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

### Deploy GitHub Pages
Vào GitHub Repository → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**, thêm 2 secret:
- `VITE_SUPABASE_URL`: URL của project Supabase
- `VITE_SUPABASE_ANON_KEY`: Anon public key của project Supabase

Và vào **Settings → Pages → Source**, chọn **GitHub Actions** để workflow `.github/workflows/deploy.yml` tự động build & deploy khi push lên `main`.
