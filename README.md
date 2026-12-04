# Hệ Thống Biểu Mẫu Điện Tử Đa Phòng Ban – LAO-JAGRO (Pin UI)

Nền tảng **Web Responsive + Mobile PWA** thiết kế theo phong cách **Pin UI (`pinui.xyz` / shadcn)** tối giản, hỗ trợ **Đa phòng ban – Đa biểu mẫu**, song ngữ **Việt – Lào**, hoạt động ngoại tuyến (Offline-first) và xuất trực tiếp file Excel `.xlsx` chuẩn 100% mẫu gốc.

## 1. Kiến trúc Đa Phòng Ban & Danh Mục Biểu Mẫu
- **Phân quyền theo Phòng ban (Department RBAC)**:
  - **Admin / Ban Giám Đốc (`admin`)**: Xem và chuyển đổi giữa mọi phòng ban (`TC · Ban Kỹ Thuật`, `LP · Ban Chăn Nuôi`, `WH · Phòng Kho Vận`, `QC · Kiểm Soát Chất Lượng`), tạo mới **Phòng ban**, đăng ký **Biểu mẫu mới**, và cấp tài khoản nhân sự gắn theo từng phòng ban.
  - **Nhân sự Ban Kỹ Thuật (`quanly`, `congnhan`)**: Đăng nhập vào thẳng biểu mẫu của **Ban Kỹ Thuật (`TC`)** (`G-LJ-TC-08-F1 · Nhật ký ủ phân`), chỉ nhìn thấy danh mục form thuộc phạm vi phòng ban của mình.
- **Sẵn sàng nhân bản cho các biểu mẫu tiếp theo**:
  - Bảng `departments` & `form_definitions` tách biệt với từng module nghiệp vụ (`module_key`), cho phép bổ sung thêm biểu mẫu mới cho **Ban Kỹ Thuật** hoặc các phòng ban khác mà vẫn dùng chung hệ thống Đăng nhập, Phân quyền, Offline Sync, Tìm kiếm nhanh `⌘K` và Xuất Excel.

## 2. Giao diện Pin UI & Tiện ích hiện trường
- **Phong cách Pin UI (`pinui.xyz`)**: Tông màu Monochrome Zinc tinh tế trên nền lưới điểm (`#FAFAFA`), thẻ bo góc mượt, hiệu ứng chuyển động nhẹ nhàng, thanh điều hướng kính mờ (`backdrop-blur`) và dock nổi trên Mobile.
- **Thanh tìm kiếm & Lệnh nhanh (`⌘K` / `Ctrl+K`)**: Chuyển nhanh giữa các biểu mẫu, phòng ban, tìm mã mẻ ủ hoặc gọi lệnh tạo mới / xuất Excel tức thì.
- **Ghim ưu tiên (`📌 Pin`)**: Ghim các biểu mẫu thường dùng hoặc các mẻ ủ đang cần theo dõi sát lên đầu danh sách.
- **Xuất Excel `.xlsx` chuẩn 100% mẫu gốc `G-LJ-TC-08-F1`**: Giữ nguyên Logo Lao-Jagro, khung Text Box góc phải (`Effective date`, `Form`, `No.`), tiêu đề gộp ô Lào – Việt, khổ giấy A4 ngang và quy tắc cột Mốc trắng.

## 3. Khởi chạy hệ thống

```bash
# Chế độ phát triển
npm run dev

# Hoặc build bản Production & khởi chạy máy chủ
npm run build
npm start
```

- Truy cập trên máy tính: `http://localhost:3000`
- Tài khoản mặc định:
  - `admin` / `admin123` — **Ban Giám Đốc / Admin** (Toàn bộ các phòng ban)
  - `quanly` / `123456` — **Trưởng Ban Kỹ Thuật** (`TC · Ban Kỹ Thuật`)
  - `congnhan` / `123456` — **Nhân viên Ban Kỹ Thuật** (`TC · Ban Kỹ Thuật`)
