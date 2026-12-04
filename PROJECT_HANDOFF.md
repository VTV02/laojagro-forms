# Project Handoff — Lao-Jagro Multi-Department Form System (`G-LJ-TC-08-F1`)

Cập nhật: 2026-12-04 | Workspace: `/Users/trungvo/Desktop/Manament`

## 1. Mục tiêu & Kiến trúc tổng thể
- Hệ thống **Web Responsive + Mobile PWA (Offline-first)** song ngữ **Việt – Lào** cho **LAO-JAGRO DEVELOPMENT XIENGKHOUANG CO., LTD**.
- Kiến trúc **Đa phòng ban – Đa biểu mẫu** (sẵn sàng nhân bản thêm biểu mẫu mới cho **Ban Kỹ Thuật (`TC`)** và các phòng ban khác: `LP` Chăn nuôi, `WH` Kho vận, `QC` Kiểm soát chất lượng).
- Biểu mẫu đầu tiên đã hoàn thiện đầy đủ: **`G-LJ-TC-08-F1` — Nhật ký ủ phân / ບັນທຶກການໝັກຝຸ່ນ** thuộc **Ban Kỹ Thuật (`TC`)**.
- Stack: **Node.js 22 (`node:sqlite` WAL) + Express + JSZip** (`server/`) | **React 19 + Vite 6 + Tailwind CSS v4 + PWA** (`src/`, `public/`).

## 2. Các quy tắc nghiệp vụ & UX đã chốt (QUAN TRỌNG)
1. **Giao diện Pin UI (`pinui.xyz` / shadcn) sạch, không mang cảm giác AI**:
   - Nền `#FAFAFA`, thẻ trắng viền mảnh (`pin-card`, `rounded-[20px]`), nút chính `#18181b` (`pin-btn-primary`), header kính mờ (`backdrop-blur-xl`), thanh tìm kiếm `⌘K`.
   - **Tránh**: chồng nhiều thanh lọc/chú thích thừa, lặp badge phòng ban, hộp lồng hộp (30 ô viền nhỏ trong 1 card), thanh phần trăm tiến độ, icon tia sét/lấp lánh, emoji cờ, và **không dùng** `<input type="date">` mặc định của trình duyệt (đã thay bằng `PinDatePicker.jsx` song ngữ).
2. **Tối ưu Mobile (`< 1024px`) cho công nhân**:
   - Trên điện thoại **chỉ hiển thị dạng Card** (ẩn hoàn toàn bảng 25 cột).
   - Mặc định mở tab **`Đang ủ` (`active`)** trên mobile; hạn chế tối đa gõ phím qua **Bottom Sheet 1 ngón cái** (`QuickEntrySheet.jsx`: nút to `−`/`+`/`.5` + gợi ý nhiệt độ theo ngày trước, chọn ngày `Hôm nay`/`Hôm qua`, kiểm tra mốc trắng + đảo lần 2 gộp 1 bước, chọn sản lượng `tấn`).
   - Chống iOS Safari auto-zoom (`font-size: 16px` cho input mobile) và hỗ trợ `env(safe-area-inset-bottom)`.
3. **Phân quyền & Khóa dữ liệu đã nhập**:
   - **Phân quyền phòng ban**: Nhân sự `TC` (`quanly`, `congnhan`) chỉ xem/thao tác biểu mẫu của `TC`; `admin` xem và quản trị mọi phòng ban & tài khoản.
   - **Khóa ngày đã nhập**: Tài khoản `worker` (`congnhan`) **không thể sửa** các ngày/giá trị đã lưu trước đó hoặc các giai đoạn đã qua sau khi đảo (chặn cả trên UI bằng khóa 🔒 lẫn Backend `403` trên `PUT /api/batches/:id` và `POST /api/batches/sync`). Chỉ `manager` (`quanly`) hoặc `admin` mới sửa được.
4. **Số ngày ủ linh hoạt không cố định 6 ngày**:
   - Công nhân có thể **đảo phân sớm** vào bất kỳ ngày nào (VD ngày 3, 4, 5) hoặc **kéo dài không giới hạn** (`Ngày 7, 8, 9...` qua nút `+ Thêm ngày` hoặc gợi ý `Nhiệt độ N7`...).
   - Dữ liệu lưu trong mảng JSON `t0_temps`, `t1_temps`, `t2_temps` (SQLite) đồng bộ ngược với cột cũ `t0_d1..t2_d5`.
5. **Xuất Excel `.xlsx` chuẩn 100% mẫu gốc (`server/excelExporter.js`)**:
   - Can thiệp trực tiếp XML của [G-LJ-TC-08-F1.xlsx](file:///Users/trungvo/Desktop/Manament/server/templates/G-LJ-TC-08-F1.xlsx): giữ nguyên Logo công ty, khung Text Box góc phải (`Effective date: 14/02/2024`, `Form: G-LJ-TC-08-F1`, điền `No.`), font `Times New Roman`, chú thích song ngữ cuối trang, và quy tắc cột **Mốc trắng** (`ມີ` / `Có` / `ມີ / Có` khi có; để trống khi không).
   - Khi có mẻ vượt quá `6 / 6 / 5` ngày: **tự động chèn thêm cột** `ມື້/Ngày 7, 8...`, dịch khung Text Box sang sát mép phải, cập nhật `Print_Area` và đặt `fitToWidth = 1` để in vừa khít khổ **A4 Ngang**.

## 3. Cấu trúc file theo kiến trúc Module Đa phòng ban (Plugin Registry)
- **Backend (`server/`)**:
  - `server/index.js` — Entry point gọn nhẹ (44 dòng), gắn lõi đa phòng ban và tự động mount toàn bộ module biểu mẫu.
  - `server/db.js` — SQLite schema (`departments`, `form_definitions`, `users`, `compost_batches`, `audit_logs`), auto-migration, seed dữ liệu mẫu.
  - `server/middleware/auth.js` — Middleware dùng chung (`requireAuth`, `requireAdmin`, `canAccessDept`, `getFormDepartmentId`, `enrichUser`).
  - `server/routes/core.js` — API lõi dùng chung: `/api/health`, `/api/auth/*`, `/api/workspace`, `/api/departments`, `/api/forms`, `/api/users` (thêm + sửa phòng ban/vai trò/đặt lại mật khẩu + bảo vệ tài khoản gốc `admin`), `/api/audit-logs` (cô lập theo phòng ban của `manager`).
  - `server/modules/registry.js` — **Form Registry trung tâm** (`FORM_MODULES`) để đăng ký & mount route từng biểu mẫu (VD `/api/forms/compost-f1`, đồng thời giữ tương thích ngược `/api`).
  - `server/modules/compostF1/routes.js` & `server/excelExporter.js` — Module biểu mẫu `G-LJ-TC-08-F1` độc lập hoàn toàn.
- **Frontend (`src/`)**:
  - `src/App.jsx` — Pure Platform Shell (không chứa logic riêng của mẻ ủ): glass header, điều hướng phòng ban/biểu mẫu, cảnh báo đăng xuất khi còn hàng đợi offline chưa đồng bộ.
  - `src/modules/registry.js` — **Frontend Form Registry** (`FORM_MODULE_REGISTRY`) ánh xạ `module_key` → React Component biểu mẫu.
  - `src/modules/compostF1/CompostF1Module.jsx` — Module `G-LJ-TC-08-F1` độc lập (quản lý state mẻ ủ, bộ lọc, `MobileCardsView`, `QuickEntrySheet`, `FormSheetView`, `BatchEditorModal`, `ExportModal`, và thanh Floating Dock riêng trên mobile để nhân sự phòng ban khác không bị hiện nhầm nút).
  - `src/components/DepartmentHubView.jsx`, `UsersModal.jsx` (có nút sửa vai trò/phòng ban/đặt lại mật khẩu), `CommandMenu.jsx` (tự ẩn lệnh của biểu mẫu nếu người dùng không thuộc phòng ban đó), `PinDatePicker.jsx`, `LoginView.jsx`, `PwaInstallModal.jsx`.
  - `src/offlineStore.js` (xóa cache khi đăng xuất/đổi tài khoản dùng chung máy, gắn `userId` & `moduleKey` cho hàng đợi offline), `src/utils/compostWorkflow.js`, `src/i18n.js`, `public/sw.js` (cache `laojagro-forms-v12`).

## 4. Quy trình 3 bước mở rộng thêm biểu mẫu cho phòng ban khác
1. **Backend**: Tạo thư mục `server/modules/<tenModule>/routes.js` (dùng `requireAuth` + `getFormDepartmentId('<module_key>')` + `canAccessDept`) và đăng ký 1 dòng vào `server/modules/registry.js`.
2. **Frontend**: Tạo `src/modules/<tenModule>/<TenModule>.jsx` và đăng ký `module_key` vào `src/modules/registry.js`.
3. **Khai báo trên giao diện**: Admin vào `Cổng Phòng Ban` → `+ Khai báo biểu mẫu mới` (chọn phòng ban & `module_key`), hoặc seed trực tiếp trong `server/db.js`.

## 5. Khởi chạy & Tài khoản test
- Máy chủ hiện đang chạy nền (`npm start` → `NODE_ENV=production`). Nếu sau này cần khởi chạy lại:
  ```bash
  npm run build && npm start
  ```
- Truy cập: `http://localhost:3000` (máy tính) hoặc `http://<IP-LAN-máy-Mac>:3000` (điện thoại cùng Wi-Fi).
- Tài khoản mặc định: `admin`/`admin123` (Toàn công ty), `quanly`/`123456` (Quản lý `TC`), `congnhan`/`123456` (Công nhân `TC` — bị khóa sửa ngày cũ).

## 6. Gợi ý việc tiếp theo
- Kiểm thử thực tế trên điện thoại công nhân & đưa lên máy chủ có **HTTPS** (VPS + domain hoặc Cloudflare Tunnel) khi triển khai chính thức để Service Worker Offline kích hoạt 100% trên iOS/Android.
- Gửi file Excel biểu mẫu tiếp theo của **Ban Chăn Nuôi (`LP`)**, **Kho Vận (`WH`)**, **QC** hoặc biểu mẫu mới của **Ban Kỹ Thuật (`TC`)** để cắm nhanh vào kiến trúc Registry vừa dựng.
