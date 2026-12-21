# Design: Cỡ chữ + chủ đề sáng/tối, lưu cookie

- Ngày: 2026-12-21
- Branch: `feature/theme-fontsize` (tạo từ `main`)

## Intent / Why

Người dùng muốn tự điều chỉnh trải nghiệm đọc trên site ôn tập: đổi cỡ chữ, đổi
chủ đề sáng/tối, và lựa chọn được ghi nhớ qua cookie mỗi lần mở lại web.

## Goals

- Nút **A− / A+** ở header điều chỉnh cỡ chữ: bước 2px, khoảng 14–20px, mặc định 16px (= hiện tại).
- Nút **sáng/tối** ở header, mặc định **tối**.
- Lưu lựa chọn vào **cookie**; khi mở web đọc cookie trước khi paint (không chớp màu).
- Không cookie → mặc định: cỡ chữ 16px + theme tối.

## Non-goals

- Không sửa các đề thi trong `exercises/` và không sửa logic trong
  `outline.js`, `practice.js`, `test.js`, `sql-engine.js`.
- Không theo theme hệ thống (`prefers-color-scheme`) — chỉ chọn thủ công.
- Không có chế độ cỡ chữ riêng cho từng màn hình — một cỡ chữ toàn site.

## Anti-goals (làm hỏng nếu xảy ra)

- Chớp màu (flash) khi tải trang.
- Mất lựa chọn của người dùng sau khi tải lại.
- Bất kỳ thay đổi nào làm sai lệch kết quả/hiển thị của đề thi so với `main`.

## Constraints

- Site tĩnh, vanilla JS, không framework, không build step.
- Yêu cầu người dùng: lưu bằng **cookie** (không localStorage).
- Toàn bộ cỡ chữ trong `styles.css` dùng `rem` → chỉ cần đổi font-size gốc của `<html>`.
- Màu hiện tại (tối) nằm trọn trong các biến CSS `:root`.

## Approaches đã cân nhắc

1. **CSS variables + `data-theme` (CHỌN)**: giữ `:root` hiện tại làm theme tối
   (mặc định, không cần attribute), thêm block `[data-theme="light"]` ghi đè
   cùng các biến. Đơn giản, không nhân đôi 1200 dòng layout.
   - Loại bỏ: hai file CSS riêng light/dark — nhân đôi nguồn sự thật.
   - Loại bỏ: `prefers-color-scheme` — không phải lựa chọn của người dùng.
2. **Cỡ chữ qua font-size của `<html>` (CHỌN)**: `document.documentElement.style.fontSize = "Npx"`;
   mọi rule `rem` tự co giãn.
   - Loại bỏ: class `.font-sm/.font-md/.font-lg` — cứng 3 mức, phải sửa thêm rule cũ.
3. **Cookie `theme` + `fontsize`, max-age 365 ngày, path=/, SameSite=Lax.**
   Snippet trong `<head>` (trước `<link rel="stylesheet">`) đọc cookie và áp
   attribute/font-size trước paint → không flash.
   - Loại bỏ: localStorage — người dùng yêu cầu cookie.

## Đã chốt (theo sự đồng ý của người dùng)

- Branch: `feature/theme-fontsize` từ `main`; chỉ sửa `index.html` + `styles.css`.
- Theme: attribute `data-theme` trên `<html>`; nút ☀/🌙.
- Cỡ chữ: A− / A+, 14–20px, bước 2px, mặc định 16px.
- Cookie: `theme` (`dark`|`light`), `fontsize` (số px); không có cookie → `dark` + `16px`.

## Để người thực hiện quyết định

- Bảng màu sáng cụ thể: giữ cùng cấu trúc biến, chọn màu tương phản tốt
  (gợi ý nền `#f6f7f9`, bề mặt `#ffffff`, chữ `#1f2328`, muted `#5c6470`,
  accent giữ `#4c7fe0`-ish, correct/incorrect/answered giữ sắc độ nhưng tối hơn cho nền sáng).
- Vị trí nút: cùng hàng với `<h1>` trong `#home-header`, cụm nút phải; style
  thống nhất với `.filter-chip`.
- Nút A−/A+ disable khi chạm biên 14/20.
- Kiểm thử thủ công trên trình duyệt: cả 5 view × 2 theme × cỡ chữ biên.
