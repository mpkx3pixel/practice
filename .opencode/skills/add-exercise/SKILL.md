---
name: add-exercise
description: Use when người dùng gửi/đính kèm đề kiểm tra, phiếu bài tập, đề cương (docx, pdf, ảnh, văn bản) và yêu cầu thêm vào hệ thống bài tập trong repo này ("thêm đề", "add bài tập", "tạo đề mới", "import đề"), hoặc khi cần tạo exercise mới trong exercises/index.json + exercises/<id>/section-*.json.
---

# Thêm bài tập vào hệ thống

## Mục tiêu

Biến một đề nguồn thành exercise mới đúng schema của frontend (`practice.js`, `test.js`, `outline.js`), có đáp án đúng, ảnh/bảng đầy đủ, đã kiểm tra và không để lại file rác.

## Quy trình

### 1. Đọc kỹ nguồn

- **File `.docx`:** luôn dùng script trích xuất, không tự viết regex lên XML:
  ```powershell
  python .opencode/skills/add-exercise/scripts/extract_docx.py "đường/dẫn/de.docx" -o "<tmp>\de.txt" --images-dir "<tmp>\de_media"
  ```
  Đọc toàn bộ file text. Xem các marker `[[IMAGE: word/media/...]]` và mở ảnh trong `de_media` để biết ảnh nào thuộc câu nào. Script giữ đúng thứ tự đoạn văn → bảng (`| cột | ... |`) → ảnh.
- Nếu file không phải ZIP (script báo lỗi): file có thể là ciphertext tải từ Zalo/Drive hoặc `.doc` cũ. Báo người dùng tải lại/lưu thành `.docx`; không đoán nội dung.
- PDF/ảnh: trích bằng công cụ đang có (pdftotext, OCR, hoặc nhờ người dùng dán text). Luôn đối chiếu đủ các phần, bảng và ảnh; không bỏ sót câu.
- Đề không có đáp án → tự giải toàn bộ. Ghi vào `note` của index: `"Đề gốc không có đáp án, đáp án được tự giải."`
- Lỗi rõ ràng trong file gốc (thiếu dòng, ký tự lỗi, sai chính tả công thức): sửa tối thiểu, giữ nguyên ý câu hỏi, và mô tả trong `note`. Không tự ý lược bỏ câu.

### 2. Chọn ID và tạo thư mục

- Đọc `exercises/index.json`, lấy `max(int(e["id"])) + 1`, format 3 chữ số (ví dụ `014`). Không dùng lại ID cũ.
- Tạo `exercises/<id>/`, `exercises/<id>/images/` nếu có ảnh và `exercises/<id>/audio/` nếu có audio. Các section của một đề tách thành `section-1.json`, `section-2.json`, ... theo thứ tự phần.

### 3. Chuyển nội dung sang JSON

Mỗi file section là **mảng JSON** các câu. Chọn đúng dạng theo nội dung:

**Trắc nghiệm nhiều lựa chọn (MCQ)**
```json
{"q": "Nội dung câu hỏi", "options": ["PA A", "PA B", "PA C", "PA D"], "a": "PA C"}
```
- `options`: 4 phương án, đã bỏ nhãn `A.`/`B.`; xoá khoảng trắng thừa.
- `a`: phải **copy chính xác từng ký tự** một phần tử trong `options` (kể cả dấu câu, khoảng trắng). Frontend dùng `options.indexOf(a)`; lệch một ký tự là mất đáp án.
- `img` (tuỳ chọn): đường dẫn ảnh câu hỏi.
- `audio` (tuỳ chọn): đường dẫn file âm thanh của câu hỏi (hoặc mảng đường dẫn nếu có nhiều file).

**Trắc nghiệm đúng sai (TF)**
```json
{
  "title": "Câu 1. Đoạn dẫn / ngữ liệu...",
  "items": [
    {"t": "a. Phát biểu 1", "a": true},
    {"t": "b. Phát biểu 2", "a": false},
    {"t": "c. Phát biểu 3", "a": true},
    {"t": "d. Phát biểu 4", "a": false}
  ]
}
```
- `items`: 4 ý. `a` là boolean `true`/`false` (không phải chuỗi `"Đúng"`/`"Sai"`).
- Giữ nhãn `a.` `b.`... trong `t` theo cách hiện có. `title` nên bắt đầu bằng `Câu N.` + đoạn dẫn.
- Tuỳ chọn ở cấp câu: `img`, `audio`, `code`, `codeLang` (mặc định `html`).

**Trả lời ngắn (QA)**
```json
{"q": "Câu hỏi...", "a": "0,51"}
```
- `a` là chuỗi **duy nhất** người dùng phải gõ; UI so sánh `input.trim() === a.trim()`. Dùng đúng định dạng đề yêu cầu: số thập phân dấu phẩy (`0,51`), số nguyên (`70`), dãy thứ tự (`2314`), không kèm đơn vị/ngoại ngữ/giải thích.
- Không đặt tiêu đề section chứa `tự luận`/`tu luan` cho phần trả lời ngắn, vì `detectType` sẽ biến nó thành essay. Dùng `Phần III: Câu trắc nghiệm yêu cầu trả lời ngắn` hoặc tương đương.
- Nếu đề cho phép nhiều cách ghi, ghi rõ định dạng ngay trong `q` (ví dụ “(Kết quả làm tròn đến hàng phần trăm)”, “(ví dụ: 1234, 4231)”).

**SQL (nếu có)**
```json
{"type": "sql", "q": "Yêu cầu truy vấn", "setupSql": "CREATE TABLE ...", "answer": "SELECT ..."}
```
Frontend nhận `type: "sql"`; cần `setupSql` và `answer` (hoặc `answerSql`).

**Quy tắc chung**
- Văn bản thuần, xuống dòng bằng `\n`; bảng trong đề chuyển thành các dòng `dữ liệu | cột 1 | cột 2` (đúng phong cách các đề hiện có).
- Ảnh: copy file thật vào `exercises/<id>/images/<tên-mô-tả>.<ext>`, nhưng đường dẫn trong JSON tính từ gốc project: `"exercises/<id>/images/x.png"`.
  - Ảnh của cả câu: trường `img`.
  - Ảnh là một phương án/ý: chuỗi bắt đầu bằng `img:` + đường dẫn (ví dụ `"img:exercises/<id>/images/x.png"`). Không để text thường vô tình bắt đầu bằng `img:`.
  - Chỉ giữ ảnh được tham chiếu; xoá ảnh thừa sau khi rà soát.
- Audio: copy file thật vào `exercises/<id>/audio/<tên-mô-tả>.<ext>`, đường dẫn trong JSON tính từ gốc project, ví dụ `"audio": "exercises/<id>/audio/listening-1.mp3"`.
  - Audio gắn ở cấp câu (cùng chỗ với `img`), nhận chuỗi hoặc mảng chuỗi; áp dụng cho mọi dạng câu, kể cả đoạn dẫn đúng/sai.
  - Nhiều câu **liền nhau trong cùng section** dùng chung một audio (ví dụ câu 1–5 nghe cùng một file): ghi **lặp lại cùng giá trị `audio`** cho từng câu trong nhóm. Các câu liền nhau có cùng `audio` được coi là một nhóm, audio phát tiếp không ngắt khi chuyển giữa các câu trong nhóm; gặp câu không có `audio` hoặc giá trị khác thì nhóm kết thúc.
  - Chế độ Đề cương/Ôn tập cho tua; Kiểm tra thử không cho tua và khi trộn đề giữ các câu cùng nhóm audio liền kề, đúng thứ tự trong nhóm; Học tăng cường bỏ qua mọi câu có `audio`.
- Xoá ký tự trang trí/kí hiệu lạ khỏi đề; giữ tên chất/công thức như trong đề (H2O, Cu(OH)2...).
- Tiêu đề section theo phần của đề:
  - `Phần I: Trắc nghiệm nhiều phương án lựa chọn`
  - `Phần II: Trắc nghiệm đúng sai`
  - `Phần III: Câu trắc nghiệm yêu cầu trả lời ngắn`

### 4. Cập nhật `exercises/index.json`

Thêm một object vào cuối mảng `exercises`:
```json
{
  "id": "014",
  "hidden": false,
  "subject": "Hóa học",
  "title": "Tên đề",
  "short_description": "Mô tả ngắn",
  "note": "Ghi chú tuỳ chọn (đáp án tự giải, lỗi gốc đã sửa...)",
  "total_questions": 30,
  "sections": [
    {"title": "Phần I: Trắc nghiệm nhiều phương án lựa chọn", "number_of_questions": 18, "file_path": "exercises/014/section-1.json"},
    {"title": "Phần II: Trắc nghiệm đúng sai", "number_of_questions": 4, "file_path": "exercises/014/section-2.json"},
    {"title": "Phần III: Câu trắc nghiệm yêu cầu trả lời ngắn", "number_of_questions": 8, "file_path": "exercises/014/section-3.json"}
  ]
}
```
- `hidden: false` nếu muốn đề hiện trong danh sách (index.html lọc bỏ `hidden: true`).
- `total_questions` = tổng `number_of_questions` các section = số câu thực trong file.
- `subject` nhất quán với các đề cùng môn (ví dụ `Hóa học`, `Lịch sử`, `Tin học`, `Công nghệ`).
- Giữ format sẵn có: UTF-8, indent 2, xuống dòng cuối file; không sắp xếp lại/định dạng lại các entry khác.

### 5. Kiểm tra bắt buộc

Chạy từ gốc project:
```powershell
python .opencode/skills/add-exercise/scripts/validate_exercise.py <id>
python check.py
python verify.py
```
- Validator kiểm tra schema, đáp án MCQ khớp `options`, TF boolean, QA không có khoảng trắng thừa, đường dẫn ảnh tồn tại, đếm câu khớp index, file section/ảnh thừa. Kết quả phải **0 lỗi**; cảnh báo ảnh thừa/khác 4 phương án phải xử lý hoặc giải thích.
- `check.py` và `verify.py` là script sẵn có của project, phải pass.
- Chỉ chạy `node --test tests/` khi có sửa frontend; thêm bài tập chỉ sửa dữ liệu thì không bắt buộc.

### 6. Dọn dẹp và bàn giao

- Xoá file tạm đã tạo (text trích xuất, thư mục media tạm...). Kiểm tra `git status --short`: chỉ còn `exercises/index.json` và `exercises/<id>/` (các file trong đúng thư mục đề).
- **Trước khi commit: bắt buộc xoá mọi file sinh ra trong quá trình up đề (file tạm, script nháp, ảnh/section thừa).**
- Chỉ commit khi người dùng yêu cầu. Nếu commit, dùng message ngắn theo Conventional Commits, ví dụ:
  `feat(exercises): add chemistry 12 CK1 test`
- Báo cáo ngắn: ID, các file đã tạo/sửa, số câu từng phần, đáp án tự giải/lưu ý ở `note`, kết quả kiểm tra, commit hash (nếu có).

## Lỗi thường gặp

| Lỗi | Hậu quả |
|---|---|
| `a` MCQ lệch dấu câu/khoảng trắng/chữ hoa so với `options` | `indexOf(a)` = -1, không chấm được |
| `a` TF là `"Đúng"`/`"Sai"` thay vì boolean | Sai kiểu dữ liệu, hiển thị/chấm sai |
| Đáp án QA viết `0.51` trong khi đề yêu cầu `0,51`, hoặc có khoảng trắng đầu/cuối | Người dùng gõ đúng vẫn bị chấm sai |
| Đặt tiêu đề phần trả lời ngắn chứa “tự luận” | `detectType` biến câu thành essay (textarea, không so khớp đáp án) |
| Quên `hidden: false` hoặc viết `"hidden"` sai kiểu | Đề bị ẩn khỏi danh sách |
| `total_questions` / `number_of_questions` không khớp số câu thực | Hiển thị sai; validator báo lỗi |
| Dùng lại ID cũ hoặc ID không nằm trong `exercises/<id>/` | Ghi đè/không tìm thấy file |
| Để lại ảnh, section file hoặc file tạm không dùng | Rác repo; validator cảnh báo/lỗi |
| Tự regex/parse XML thô, chỉ đọc `<w:t>` không theo thứ tự bảng/ảnh | Mất chữ, lẫn bảng vào câu, sai vị trí ảnh |

## Checklist trước khi xong

- [ ] ID mới, đúng thư mục `exercises/<id>/`, section đánh số liên tiếp.
- [ ] Nội dung đủ mọi phần/câu; bảng, ảnh, audio đúng câu; không còn marker `[[IMAGE:...]]` trong JSON.
- [ ] Audio dùng chung cho nhóm câu liền nhau được ghi lặp cùng giá trị `audio` trên từng câu trong nhóm.
- [ ] Đáp án đã giải xong (hoặc giữ của đề), `a` MCQ khớp chuỗi `options`, TF boolean, QA đúng một chuỗi chuẩn.
- [ ] Entry index có `hidden: false` (nếu hiển thị), đúng `subject`, `total_questions`, `file_path`.
- [ ] `validate_exercise.py <id>`, `check.py`, `verify.py` đều pass 0 lỗi.
- [ ] File tạm đã xoá; `git status` chỉ có thay đổi dự kiến.
