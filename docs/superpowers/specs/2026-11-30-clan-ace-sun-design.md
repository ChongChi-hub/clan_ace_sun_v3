# Design Specification: CLAN ACE SUN — Web Quản Lý Quỹ & Thành Viên

**Ngày:** 2026-11-30  
**Dự án:** `clan_ace_sun_v3`  
**Stack đã chốt:** ReactJS (Vite + TypeScript) + Supabase (PostgreSQL, Auth, Storage, RLS, Triggers) + GitHub Pages

---

## 1. Mục tiêu & Lý do xây dựng (Intent & Why)

Hệ thống cũ của **CLAN ACE SUN** vận hành trên Google Sheets (`2026`, `2027`, `Đua Top TTV`, `Log`, `Account`) gặp nhiều bất tiện:
- Thêm/xoá thành viên ở tab năm làm hỏng công thức tham chiếu chéo (`#REF!`) trên tab `Đua Top TTV`.
- Phải nhân bản tab thủ công mỗi năm (`2026`, `2027`) và không quản lý được **Chi quỹ** kèm ảnh hoá đơn (bill).
- Phân quyền chi tiết cho Co-Leader/QTV và lưu lịch sử thao tác (`Log`) trong sheet thiếu an toàn và khó lọc/đối chiếu.

Ứng dụng mới thay thế hoàn toàn Google Sheets bằng một cổng quản trị nội bộ cho Ban Quản Trị (BQT) dùng ReactJS + Supabase, deploy tĩnh trên GitHub Pages, giúp dữ liệu chuẩn hoá, bảo mật ở tầng database, không cần server backend riêng.

---

## 2. Phạm vi (Goals, Non-Goals, Anti-Goals)

### Goals
- **Quản trị nội bộ BQT (Leader, Co-Leader, QTV)**: Bắt buộc đăng nhập để xem và thao tác dữ liệu clan.
- **Phân quyền chi tiết do Leader kiểm soát**: Leader toàn quyền CRUD và có thể duyệt tài khoản, gán vai trò, bật/tắt 5 quyền cụ thể cho từng Co-Leader/QTV (sửa thành viên, điền quỹ thu, sửa/xoá quỹ thu, quản lý chi quỹ & bill, cập nhật Đua Top TTV).
- **Quản lý Thu – Chi & Số dư minh bạch**:
  - **Thu quỹ** theo năm: tiền quỹ `Tháng 1–12` (mức chuẩn mặc định `50.000 đ/tháng`), `Ủng hộ clan`, `Tiền phạt`.
  - **Chi quỹ** theo năm/tháng: lưu lý do, danh mục, ngày chi, số tiền và **ảnh bill lưu trên Supabase Storage**.
  - **Số dư & Thống kê**: Thống kê riêng `Tổng thu (năm)` và `Tổng chi (năm)` theo năm đang chọn, đồng thời tính **Số dư quỹ hiện có cộng dồn qua tất cả các năm** (`Số dư đầu kỳ + Tổng thu toàn thời gian - Tổng chi toàn thời gian`).
- **Xuất báo cáo nhanh hàng tháng**: 1 nút bấm lọc nhanh thành viên còn hoạt động nhưng chưa đóng (hoặc đóng thiếu dưới `50.000 đ`) quỹ tháng đang chọn, hỗ trợ **Copy text** (dán thẳng vào Messenger/Zalo), **Tải ảnh PNG**, và **Xuất CSV**.
- **Đua Top TTV (Tuyển Thành Viên)**: Theo dõi số thành viên tuyển được theo `Tháng 1–12` và `Tổng Năm`, xếp hạng Top 3 để xét thưởng.
- **Nhật ký hệ thống (Audit Log) bất biến**: Tự động ghi lại mọi thao tác (ai làm, lúc nào, đối tượng nào, giá trị cũ → mới) ở tầng database.
- **Khởi tạo như hệ thống mới hoàn toàn**: Không cần công cụ import dữ liệu từ Google Sheet cũ; dữ liệu bắt đầu ghi mới sạch sẽ trên web (có tuỳ chọn nhập số dư quỹ đầu kỳ nếu cần).

### Non-Goals
- Không làm trang công khai cho thành viên thường tự vào xem (BQT xuất báo cáo nhanh gửi qua nhóm chat).
- Không tích hợp tự động đối soát biến động số dư ngân hàng / QR Webhook.
- Không thiết kế hệ thống đa clan (multi-tenant); chỉ phục vụ riêng CLAN ACE SUN.

### Anti-Goals
- Không kiểm tra quyền chỉ bằng cách ẩn/hiện nút trên giao diện React mà bỏ trống bảo mật PostgreSQL RLS (vì `VITE_SUPABASE_ANON_KEY` nằm trong code frontend trên GitHub Pages).
- Không lưu ảnh bill gốc chưa nén dưới dạng Base64/bytea trực tiếp vào bảng PostgreSQL (gây phình DB 500MB miễn phí và chậm truy vấn).
- Không dùng `BrowserRouter` trần trên GitHub Pages (gây lỗi 404 khi F5 ở đường dẫn con).

---

## 3. Ràng buộc kỹ thuật & Hệ sinh thái (Constraints)

- **Hosting tĩnh**: GitHub Pages chỉ phục vụ file tĩnh (`HTML/CSS/JS`), không có backend server riêng. Mọi logic nghiệp vụ bảo mật phải đặt tại **Supabase PostgreSQL (RLS + Triggers + RPC)** và **Supabase Storage Policies**.
- **Routing trên GitHub Pages**: Dùng `HashRouter` (hoặc cấu hình Vite `base` tương ứng tên repo) để reload trang không bị lỗi 404.
- **Biến môi trường**: `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY` truyền qua GitHub Actions Secrets/Variables khi build deploy. Tuyệt đối không đưa `service_role_key` vào frontend.
- **UI/UX & Design System**: Áp dụng bộ skill tại `.agents/skills/` (`ui-ux-pro-max`, `design-system`, `ui-styling`, `brand`):
  - Phong cách **Data-Dense Dashboard** (tối ưu bảng số liệu dày, hỗ trợ Dark Mode làm mặc định + tuỳ chọn Light Mode).
  - Bảng số liệu dùng `tabular-nums` để căn thẳng hàng tiền VNĐ (`50.000 đ`), icon SVG chuẩn (Lucide), không dùng emoji thay icon, hỗ trợ responsive cho desktop và mobile.

---

## 4. Phương án kiến trúc đã cân nhắc (Approaches)

| Phương án | Mô tả | Đánh đổi | Quyết định |
| :--- | :--- | :--- | :--- |
| **Phương án 1: Supabase Auth + PostgreSQL RLS + Supabase Storage** | Đăng nhập bằng Supabase Auth, phân quyền khoá bằng RLS, ảnh bill nén client rồi lưu ở Supabase Storage (private bucket) và lưu path vào Postgres. | Cần cấu hình RLS & Storage bucket ban đầu; luồng tạo tài khoản BQT dùng đăng ký + Leader duyệt để không cần server/Edge Function. | **Đã chọn** — An toàn thật trên GitHub Pages, DB nhẹ, tách riêng 1GB Storage và 500MB DB. |
| **Phương án 2: Lưu ảnh Base64 thẳng vào PostgreSQL** | Dùng Auth + RLS, nhưng nén ảnh thành Base64 lưu vào cột `text` của bảng `expenses`. | Bớt bước tạo Storage bucket, nhưng dễ chạm trần 500MB DB và tải danh sách chi chậm. | Loại. |
| **Phương án 3: BQT quản trị + Link công khai chỉ xem** | Giống Phương án 1 nhưng mở thêm route/RLS công khai chỉ đọc cho thành viên thường. | Tăng độ phức tạp RLS trong khi nhu cầu thực tế là thành viên không cần vào xem web. | Loại. |

---

## 5. Kiến trúc dữ liệu & Bảo mật (Supabase)

> **Không cần backend server riêng:** Supabase đảm nhiệm toàn bộ API dữ liệu (PostgREST), xác thực (Supabase Auth), kiểm soát quyền (RLS), ghi log tự động (PostgreSQL Triggers) và lưu file ảnh bill (Supabase Storage).

### 5.1. Luồng tài khoản & đăng nhập (Zero-Backend Provisioning)
- **Đăng nhập bằng Tên đăng nhập + Mật khẩu**: Trên giao diện React, người dùng nhập `username` (ví dụ `tstp`, `nalove`) và `password`. Frontend tự map sang email nội bộ `<username>@acesun.clan` khi gọi `supabase.auth.signInWithPassword` / `signUp`. (Trên Supabase Auth tắt yêu cầu xác thực email để không cần gửi mail thật).
- **Leader đầu tiên (Bootstrap)**: Tài khoản Leader đầu tiên được tạo sẵn trong Supabase Dashboard (hoặc seed SQL) với `role = 'leader'`, `status = 'active'`.
- **Co-Leader / QTV mới**: Tự bấm tab **Đăng ký** trên trang đăng nhập → tài khoản tạo ra có `status = 'pending'`, `role = 'qtv'`, toàn bộ quyền CRUD = `false`. Người dùng ở trạng thái `pending` hoặc `disabled` không đọc được bất kỳ bảng dữ liệu nào của clan (RLS chặn hoàn toàn) và chỉ thấy màn hình chờ Leader duyệt.
- **Leader duyệt & phân quyền**: Leader vào trang **Phân quyền & Tài khoản**, chuyển `status` thành `'active'`, chọn `role` (`co_leader` hoặc `qtv`), và bật/tắt 5 công tắc quyền. *(Quyết định kỹ thuật: chọn luồng đăng ký + Leader duyệt để giữ kiến trúc 0% backend/Edge Function).*
- **Quên mật khẩu *(Builder call)***: Để tránh lộ `service_role_key` hay phải thêm Edge Function, nếu Co-Leader/QTV quên mật khẩu thì Leader reset trực tiếp trên Supabase Dashboard hoặc khoá tài khoản cũ (`disabled`) để người đó đăng ký tên mới.

### 5.2. Lược đồ cơ sở dữ liệu PostgreSQL

0. **`clan_settings`** (Cấu hình chung toàn clan — 1 dòng duy nhất)
   - `id` `int PK DEFAULT 1 CHECK (id = 1)`
   - `monthly_fund_amount` `bigint NOT NULL DEFAULT 50000 CHECK (monthly_fund_amount > 0)` *(Mức quỹ chuẩn mỗi tháng: `50.000 đ`)*
   - `opening_balance` `bigint NOT NULL DEFAULT 0` *(Số dư đầu kỳ trước khi dùng web mới, mặc định `0 đ`, chỉ Leader được chỉnh)*
   - `updated_at` `timestamptz DEFAULT now()`

1. **`profiles`** (Thông tin tài khoản BQT & phân quyền)
   - `id` `uuid PK REFERENCES auth.users(id) ON DELETE CASCADE`
   - `username` `text UNIQUE NOT NULL`
   - `display_name` `text NOT NULL` (ví dụ `『ACE』TSTp`)
   - `role` `text NOT NULL CHECK (role IN ('leader', 'co_leader', 'qtv')) DEFAULT 'qtv'`
   - `status` `text NOT NULL CHECK (status IN ('pending', 'active', 'disabled')) DEFAULT 'pending'`
   - `can_manage_members` `boolean NOT NULL DEFAULT false`
   - `can_create_fund` `boolean NOT NULL DEFAULT false`
   - `can_edit_delete_fund` `boolean NOT NULL DEFAULT false`
   - `can_manage_expenses` `boolean NOT NULL DEFAULT false`
   - `can_manage_ttv` `boolean NOT NULL DEFAULT false`
   - `created_at` `timestamptz DEFAULT now()`, `updated_at` `timestamptz DEFAULT now()`

2. **`members`** (Danh sách thành viên clan — độc lập theo ID, tránh lỗi `#REF!`)
   - `id` `uuid PK DEFAULT gen_random_uuid()`
   - `ingame_name` `text NOT NULL`
   - `game_id` `text UNIQUE NOT NULL`
   - `facebook_name` `text`
   - `facebook_url` `text`
   - `clan_role` `text NOT NULL CHECK (clan_role IN ('Leader', 'Co-Leader', 'QTV', 'Thành viên chính thức', 'Thành viên')) DEFAULT 'Thành viên'`
   - `recruited_by_member_id` `uuid REFERENCES members(id) ON DELETE SET NULL` *(Đề xuất: cho phép gắn người tuyển khi thêm thành viên mới; vẫn giữ nhập/chỉnh TTV trực tiếp ở `ttv_records`)*
   - `joined_at` `date NOT NULL DEFAULT CURRENT_DATE` *(Quy tắc thu quỹ: thành viên gia nhập trong tháng `M` thì từ tháng `M + 1` mới bắt đầu tính nghĩa vụ đóng quỹ — ví dụ vào `01/12/2026` thì tháng `01/2027` mới bắt đầu đóng)*
   - `is_active` `boolean NOT NULL DEFAULT true`
   - `left_at` `date` *(Ngày thành viên rời clan; luôn dùng cơ chế **xoá mềm**, không xoá cứng dữ liệu tài chính để tổng quỹ không bao giờ giảm)*
   - `active_until` `date` *(Tự động tính khi báo rời clan: nếu đã đóng quỹ tháng đó thì giữ hiển thị đến ngày cuối tháng `left_at`, sang tháng sau tự động chuyển sang danh sách `Đã rời clan`; nếu chưa đóng quỹ tháng đó thì chuyển sang `Đã rời clan` ngay lập tức)*
   - `sort_order` `int DEFAULT 0`
   - `created_at`, `updated_at` `timestamptz DEFAULT now()`

3. **`fund_entries`** (Các khoản Thu quỹ theo năm)
   - `id` `uuid PK DEFAULT gen_random_uuid()`
   - `member_id` `uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE`
   - `year` `int NOT NULL`
   - `entry_type` `text NOT NULL CHECK (entry_type IN ('monthly', 'donation', 'fine'))`
   - `month` `smallint CHECK (month BETWEEN 1 AND 12)` *(Bắt buộc khi `entry_type = 'monthly'`, `NULL` khi là `'donation'` hoặc `'fine'`)*
   - `amount` `bigint NOT NULL CHECK (amount > 0)` *(Đơn vị: VNĐ. Builder call: phải `> 0`; khi xoá/làm trống ô tháng thì `DELETE` dòng thay vì lưu `0` để không xung đột quyền `can_create_fund` vs `can_edit_delete_fund`)*
   - `note` `text`
   - `updated_by` `uuid REFERENCES profiles(id) ON DELETE SET NULL`
   - `created_at`, `updated_at` `timestamptz DEFAULT now()`
   - **Ràng buộc duy nhất**: `UNIQUE (member_id, year, month) WHERE entry_type = 'monthly'` (mỗi thành viên mỗi tháng chỉ có 1 bản ghi quỹ tháng để upsert giống ô Excel; riêng `donation` và `fine` có thể có nhiều giao dịch trong năm và cộng tổng hiển thị lên bảng).

4. **`expenses`** (Các khoản Chi quỹ & ảnh bill)
   - `id` `uuid PK DEFAULT gen_random_uuid()`
   - `year` `int NOT NULL`
   - `month` `smallint NOT NULL CHECK (month BETWEEN 1 AND 12)`
   - `title` `text NOT NULL`
   - `category` `text NOT NULL CHECK (category IN ('Giải đấu', 'Thưởng Đua Top TTV', 'Thẻ phòng / Sự kiện', 'Khác'))`
   - `amount` `bigint NOT NULL CHECK (amount > 0)`
   - `spent_at` `date NOT NULL DEFAULT CURRENT_DATE`
   - `note` `text`
   - `bill_image_path` `text` *(Đường dẫn file trong bucket `expense-bills`)*
   - `created_by` `uuid REFERENCES profiles(id) ON DELETE SET NULL`
   - `created_at`, `updated_at` `timestamptz DEFAULT now()`

5. **`ttv_records`** (Đua Top Tuyển Thành Viên theo tháng/năm)
   - `id` `uuid PK DEFAULT gen_random_uuid()`
   - `member_id` `uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE`
   - `year` `int NOT NULL`
   - `month` `smallint NOT NULL CHECK (month BETWEEN 1 AND 12)`
   - `count` `int NOT NULL DEFAULT 0 CHECK (count >= 0)`
   - `note` `text`
   - `updated_by` `uuid REFERENCES profiles(id) ON DELETE SET NULL`
   - `updated_at` `timestamptz DEFAULT now()`
   - **Ràng buộc duy nhất**: `UNIQUE (member_id, year, month)`.
   - *(Đề xuất cách vận hành TTV)*: Chế độ chính là chỉnh/nhập số trực tiếp theo từng tháng (nút `+1` / `-1` hoặc nhập số giống Sheet để khớp 100% dữ liệu cũ), đồng thời khi thêm thành viên mới nếu chọn `Người tuyển` thì UI gợi ý tự động `+1` vào tháng hiện tại của người tuyển (có thể bỏ tick nếu không muốn cộng).

6. **`audit_logs`** (Lịch sử thao tác — Chỉ đọc)
   - `id` `bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY`
   - `actor_id` `uuid`
   - `actor_display` `text NOT NULL` *(Ví dụ: `『ACE』TSTp (Leader)`)*
   - `action` `text NOT NULL` *(Ví dụ: `Thêm thành viên`, `Cập nhật quỹ (Tháng 11)`, `Thêm khoản chi`, `Cập nhật Đua Top TTV`, `Cập nhật phân quyền`)*
   - `target_label` `text` *(Tên thành viên hoặc tiêu đề khoản chi)*
   - `old_value` `jsonb`
   - `new_value` `jsonb`
   - `created_at` `timestamptz NOT NULL DEFAULT now()`

### 5.3. Bảo mật RLS & Trigger Log tự động
- **Helper SQL functions (`SECURITY DEFINER`)**:
  - `is_active_staff()` → kiểm tra `auth.uid()` có trong `profiles` với `status = 'active'`.
  - `is_leader()` → kiểm tra `status = 'active' AND role = 'leader'`.
  - `has_perm(perm_name text)` → trả về `true` nếu là `leader` hoặc quyền tương ứng của user đang `active` là `true`.
- **RLS Policies**:
  - Mọi bảng đều bật `ENABLE ROW LEVEL SECURITY`.
  - `SELECT`: Chỉ `is_active_staff()` được đọc (trừ `profiles`: user tự đọc được hồ sơ của chính mình để biết đang `pending`, Leader đọc được tất cả).
  - `members`: `INSERT/UPDATE` cần `has_perm('can_manage_members')`; thao tác "Xoá thành viên" thực chất là **xoá mềm** (cập nhật `is_active = false`, `left_at`, `active_until` — không `DELETE` cứng các thành viên đã có lịch sử quỹ để tổng thu và số dư quỹ luôn nguyên vẹn; Leader chỉ có thể `DELETE` cứng nếu thành viên nhập nhầm và chưa có bất kỳ giao dịch quỹ nào).
  - `fund_entries`: `INSERT` cần `has_perm('can_create_fund')`; `UPDATE/DELETE` cần `has_perm('can_edit_delete_fund')`. *(Lưu ý kỹ thuật: thao tác "Điền quỹ" lần đầu cho ô trống là `INSERT`, sửa/xoá ô đã có số là `UPDATE/DELETE`, nên tách biệt đúng 2 quyền user đã yêu cầu: "điền quỹ" vs "xoá quỹ và thay đổi quỹ").*
  - `expenses`: `INSERT/UPDATE/DELETE` cần `has_perm('can_manage_expenses')`.
  - `ttv_records`: `INSERT/UPDATE/DELETE` cần `has_perm('can_manage_ttv')`.
  - `profiles`: Chỉ `is_leader()` được sửa `role`, `status` và các cột `can_*`.
  - `clan_settings`: `SELECT` cho `is_active_staff()`, `UPDATE` chỉ cho `is_leader()`.
  - `audit_logs`: Chỉ có policy `SELECT` cho `is_active_staff()`. Không cấp `INSERT/UPDATE/DELETE` cho client — mọi dòng log được sinh tự động bởi **PostgreSQL Trigger (`AFTER INSERT OR UPDATE OR DELETE`)** trên các bảng nghiệp vụ!
- **Supabase Storage (`expense-bills`)**:
  - Private bucket. `SELECT` cho `is_active_staff()` (dùng `createSignedUrl` trên React để hiển thị ảnh bill). `INSERT/UPDATE/DELETE` cho `has_perm('can_manage_expenses')`.

---

## 6. Giao diện & Các màn hình chính (Frontend ReactJS)

1. **Màn hình Đăng nhập / Đăng ký BQT (`/login`)**:
   - Nhập `Tên đăng nhập` + `Mật khẩu`. Tab đăng ký cho QTV/Co-Leader mới + trạng thái "Đang chờ Leader duyệt".
2. **Layout chính & Bộ chọn Năm**:
   - Sidebar bên trái (gọn lại thành bottom/drawer trên mobile): `Tổng quan & Thu quỹ`, `Chi quỹ & Bill`, `Đua Top TTV`, `Thành viên`, `Nhật ký Log`, `Phân quyền` (hiện riêng cho Leader).
   - Header: Chọn năm (`2026`, `2027`, ...), nút chuyển Dark/Light mode, tên & chức vụ tài khoản đang đăng nhập, nút Đăng xuất.
3. **Trang Tổng quan & Ma trận Thu Quỹ**:
   - **5 Thẻ KPI**:
     - `Thành viên hoạt động` (kèm số lượng BQT)
     - `Tổng Thu (năm X)` (theo năm đang chọn)
     - `Tổng Chi (năm X)` (theo năm đang chọn)
     - `Chênh lệch năm X` (`Tổng Thu năm X - Tổng Chi năm X`)
     - `Số dư quỹ hiện có` (**cộng dồn toàn thời gian**: `opening_balance + Tổng thu các năm - Tổng chi các năm`)
   - **Thanh công cụ**: Tìm kiếm tên/ID game, lọc theo chức vụ / trạng thái (`Chưa đóng tháng X`, `Đã rời clan`), nút **Xuất báo cáo nhanh**.
   - **Bảng Ma trận Thu Quỹ**: Cột cố định `STT`, `Tên Ingame`, `ID Game`, `Facebook` (click mở link), `Chức vụ` + các cột `T1..T12`, `Ủng hộ`, `Tiền phạt`, `Tổng đóng góp` + hàng `TỔNG CỘNG` ở cuối. *(Quy tắc hiển thị: bảng của năm Y hiển thị tất cả thành viên đang trong danh sách hoạt động — gồm cả thành viên out giữa tháng nhưng đã đóng quỹ tháng đó và đang trong hạn `active_until` — CỘNG THÊM các thành viên đã chuyển sang `Đã rời clan` nhưng có phát sinh thu quỹ trong năm Y, gắn nhãn để dòng `TỔNG CỘNG` khớp 100% với KPI `Tổng Thu năm Y` và không bao giờ làm giảm tổng quỹ)*.
   - Click vào ô tháng (nếu có quyền) mở popover/modal nhanh (nút điền nhanh mức chuẩn `50.000 đ` hoặc nhập số tuỳ ý + ghi chú; nút Xoá ô sẽ `DELETE` bản ghi). Click vào ô `Ủng hộ` / `Tiền phạt` mở danh sách chi tiết & thêm giao dịch.
4. **Modal "Xuất báo cáo nhanh"**:
   - Chọn **Tháng cần kiểm tra** (mặc định là tháng hiện tại của năm đang chọn).
   - **Quy tắc lọc chuẩn**: Thành viên được tính vào danh sách phải đóng quỹ tháng `M/Y` khi thoả đồng thời:
     1. Thuộc danh sách đang hoạt động trong tháng `M/Y` (chưa rời clan, hoặc có `active_until >= cuối tháng M/Y`).
     2. **Gia nhập từ tháng trước đó trở về trước**: `(Y * 12 + M) > (năm(joined_at) * 12 + tháng(joined_at))`. Thành viên mới vào trong tháng `M/Y` (kể cả ngày mùng 1) sẽ chưa bị tính nợ quỹ tháng `M/Y`, mà bắt đầu tính từ tháng `M + 1`.
     3. Tổng đóng quỹ tháng `M/Y` nhỏ hơn `50.000 đ` (phân biệt rõ `0 đ` = Chưa đóng và `< 50.000 đ` = Đóng thiếu). Tất cả chức vụ (kể cả Leader/Co-Leader/QTV) áp dụng cùng mức `50.000 đ/tháng`.
   - Hiển thị ngay: số người đã đóng đủ / số người chưa đóng / tổng tiền đã thu trong tháng, kèm danh sách từng người chưa đóng (`STT`, `Tên Ingame`, `Tên Facebook`, `Chức vụ`, `Số còn thiếu`).
   - 3 nút hành động tức thì:
     - **Copy gửi Messenger/Zalo**: Sao chép văn bản định dạng gọn đẹp (kèm ngày chốt, danh sách chưa đóng).
     - **Tải ảnh PNG**: Tạo ảnh bảng báo cáo thương hiệu CLAN ACE SUN để thả thẳng vào group chat.
     - **Tải CSV**: Mở bằng Excel nếu cần lưu trữ ngoài.
5. **Trang Chi quỹ & Bill**:
   - Biểu đồ phân bổ chi theo danh mục (Recharts) + bảng danh sách khoản chi theo tháng/năm.
   - Modal Thêm/Sửa khoản chi: Chọn ngày, danh mục, số tiền, lý do, **tải ảnh bill** (tự động nén WebP/JPEG max 1280px, ~150KB trước khi upload lên Supabase Storage). Click vào icon/thumbnail bill để xem phóng to.
6. **Trang Đua Top TTV**:
   - Bục vinh danh Top 1 / Top 2 / Top 3 của năm (và lọc theo tháng).
   - Bảng chi tiết `T1..T12` + `Tổng Năm` sắp xếp giảm dần theo thành tích. Cho phép bấm `+1` / `-1` hoặc sửa số trực tiếp nếu có quyền.
7. **Trang Thành viên**:
   - Bảng quản lý thông tin thành viên (CRUD), phân tách tab `Đang hoạt động` và `Đã rời clan`.
   - Hỗ trợ gắn `Người tuyển` (tuỳ chọn) khi thêm thành viên mới, nhập `Ngày gia nhập` (mặc định hôm nay — tháng kế tiếp mới tính thu quỹ).
   - Nút **Báo rời clan (Xoá mềm)**: tự động kiểm tra thành viên đã đóng quỹ tháng hiện tại chưa:
     - *Chưa đóng*: chuyển sang tab `Đã rời clan` ngay lập tức (xoá mềm, giữ nguyên lịch sử quỹ các tháng cũ).
     - *Đã đóng*: giữ tên trong tab `Đang hoạt động` đến hết ngày cuối tháng (kèm nhãn *Rời cuối tháng*), sang ngày mùng 1 tháng sau tự động chuyển sang `Đã rời clan` mà không làm giảm tổng quỹ.
8. **Trang Nhật ký Log**:
   - Lọc theo người thao tác, loại hành động, tên thành viên bị tác động, khoảng thời gian; hiển thị rõ giá trị cũ → mới.
9. **Trang Phân quyền & Cài đặt (Leader-only)**:
   - Duyệt/khoá tài khoản BQT (`pending` / `active` / `disabled`), gán chức vụ và bật/tắt 5 công tắc quyền cho từng Co-Leader/QTV.
   - Chỉnh cấu hình quỹ (`Số dư đầu kỳ` và `Mức quỹ hàng tháng`, mặc định `0 đ` và `50.000 đ`).

---

## 7. Những phần để lại cho bước lập kế hoạch & cài đặt (Left to the Builder)

- Cấu trúc thư mục chi tiết trong `src/` (`features/`, `components/ui/`, `lib/supabase.ts`, `hooks/`).
- Hệ thống token CSS 3 lớp và cấu hình theme Dark/Light sinh ra từ `.agents/skills/ui-ux-pro-max` & `design-system`.
- Script SQL migration hoàn chỉnh (tạo bảng, index, functions, triggers ghi `audit_logs`, RLS policies, Storage bucket policies).
- Workflow GitHub Actions (`.github/workflows/deploy.yml`) deploy lên GitHub Pages.
