# Hướng Dẫn Deploy Miễn Phí \$0/tháng — Render Free + Turso Free

> Hệ thống đã được nâng cấp chạy trên **`@libsql/client`**:
> - Có `TURSO_DATABASE_URL` → lưu thẳng lên **Turso Cloud SQLite (5 GB Free vĩnh viễn)**, không bao giờ mất dữ liệu khi Render ngủ đông hay deploy cập nhật.
> - Không có `TURSO_DATABASE_URL` → chạy file SQLite cục bộ tại `data/compost_log.sqlite` bình thường.

---

## Bước 1: Tạo Database Turso miễn phí (2 phút — không cần thẻ)

1. Vào **https://turso.tech** → đăng nhập bằng tài khoản **GitHub** (chọn gói **Free**).
2. Bấm **Create Database**:
   - **Database Name**: `laojagro-forms`
   - **Location**: chọn **Singapore (`sin`)** hoặc **Tokyo (`nrt`)** (gần Lào/Việt Nam nhất).
3. Vào database vừa tạo → bấm **Create Token** (chọn quyền **Read & Write**, thời hạn **Never expires**).
4. Copy lại 2 giá trị sau để lát dán vào Render:
   - `TURSO_DATABASE_URL` (dạng `libsql://laojagro-forms-xxxx.turso.io`)
   - `TURSO_AUTH_TOKEN` (chuỗi token dài)

---

## Bước 2: Đẩy mã nguồn lên GitHub (1 phút)

Tạo 1 repo **Private** trên GitHub (VD `laojagro-forms`), sau đó chạy trong thư mục dự án:

```bash
git init
git add .
git commit -m "Lao-Jagro Multi-Department Form System ready for Render + Turso"
git branch -M main
git remote add origin https://github.com/<tai-khoan-cua-ban>/laojagro-forms.git
git push -u origin main
```

*(Thư mục `data/`, `.env`, `node_modules/` đã được chặn trong `.gitignore`, không lo lộ dữ liệu).*

---

## Bước 3: Deploy lên Render Free (2 phút — tự cấp HTTPS)

Dự án đã có sẵn file **`render.yaml`** (chọn sẵn gói **Free**, vùng **Singapore**, tự sinh `JWT_SECRET` cố định):

1. Vào **https://dashboard.render.com** → đăng nhập bằng **GitHub**.
2. Bấm **New +** → chọn **Blueprint** → chọn repo `laojagro-forms`.
3. Render sẽ tự đọc `render.yaml` và hỏi 2 biến môi trường — dán 2 giá trị ở Bước 1 vào:
   - `TURSO_DATABASE_URL`
   - `TURSO_AUTH_TOKEN`
4. Bấm **Apply** → chờ khoảng 2–3 phút để build Docker xong.
5. Xong! Bạn sẽ có link HTTPS cố định dạng: **`https://laojagro-forms.onrender.com`** (vào `/api/health` thấy `"storage": "turso"` là thành công 100%).

---

## Bước 4: Chống ngủ đông miễn phí (1 phút — tuỳ chọn nhưng rất nên làm)

Render Free tự ngủ sau 15 phút không có người vào (khiến lần mở đầu mất ~30 giây). Để web **luôn mở tức thì cả ngày**:
1. Vào **https://cron-job.org** (hoặc **https://uptimerobot.com**) → tạo tài khoản miễn phí.
2. Tạo 1 lịch ping mỗi **10 phút** tới URL: `https://laojagro-forms.onrender.com/api/health`.
3. Xong! App chạy êm cả tháng (750 giờ/tháng free = đủ 31 ngày × 24 giờ).

---

## Bước 5: Checklist ngày đầu phát cho công nhân

1. Đăng nhập lần đầu bằng `admin` / `admin123` → vào **Quản lý nhân sự** → bấm nút bút chì đổi mật khẩu `admin` ngay.
2. Tạo tài khoản riêng cho từng công nhân Ban Kỹ Thuật (`TC`) để hệ thống lưu đúng **ai nhập nhiệt độ ngày nào của hố ủ nào**.
3. Gửi link `https://laojagro-forms.onrender.com` cho công nhân:
   - **iPhone (Safari)**: Mở link → Chia sẻ → **Thêm vào Màn hình chính** (sẽ hiện icon Logo Lao-Jagro sắc nét).
   - **Android (Chrome)**: Mở link → bấm **Cài đặt ứng dụng**.
4. Sao lưu dữ liệu định kỳ: Admin có thể tải file sao lưu JSON bất kỳ lúc nào qua `/api/admin/backup` (kèm Bearer token).

---

## Bước 6: Đưa qua Cloudflare Pages (Khắc phục 100% lỗi mạng 4G không tìm thấy `.onrender.com`)

Dự án đã tích hợp sẵn **Cloudflare Pages Functions** tại `functions/api/[[path]].js` và `public/_headers`:
- Toàn bộ giao diện PWA được phục vụ trực tiếp từ mạng CDN Cloudflare (có cả IPv4 + IPv6, mở tức thì).
- Mọi yêu cầu `/api/*` được Cloudflare proxy ngầm về backend Render (`https://laojagro-forms.onrender.com`), nên điện thoại dùng 4G **không bao giờ phải phân giải tên miền `.onrender.com`**.

**Cách triển khai miễn phí trên Cloudflare Pages (2 phút):**
1. Vào **https://dash.cloudflare.com** → đăng nhập (miễn phí, không cần thẻ).
2. Menu trái chọn **Workers & Pages** → bấm **Create** → chọn tab **Pages** → **Connect to Git**.
3. Chọn repo **`VTV02/laojagro-forms`**, cấu hình build:
   - **Project name:** `laojagro-forms`
   - **Production branch:** `main`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
4. Bấm **Save and Deploy** → chờ ~1 phút là có ngay link **`https://laojagro-forms.pages.dev`** (hỗ trợ gắn thêm Custom Domain miễn phí trong mục **Custom domains** nếu công ty có tên miền riêng).
