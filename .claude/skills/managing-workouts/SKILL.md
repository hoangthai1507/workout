---
name: managing-workouts
description: Analyzes completed gym workout logs, tracks progressive overload, updates trainee context, and generates validated workout plan JSON files synced to GitHub. Use when planning workouts, reviewing gym performance, adjusting training programs, or checking uncompleted sessions in this repository.
---

# Managing Workouts

## Workflow Checklist

Sao chép checklist này vào phản hồi để theo dõi tiến độ khi phân tích hoặc lên lịch buổi tập:

```
Workout Planning Progress:
- [ ] Step 1: Đồng bộ & xem trạng thái (`node .claude/skills/managing-workouts/scripts/status.mjs`)
- [ ] Step 2: Đọc `context/profile.md`, `context/program.md` và các file mới nhất trong `logs/`
- [ ] Step 3: Phân tích tải tập & thống nhất buổi tập với người dùng
- [ ] Step 4: Tạo file `plans/YYYY-MM-DD-<slug>.json` theo chuẩn tại `reference/schemas.md`
- [ ] Step 5: Kiểm tra vòng lặp (`node .claude/skills/managing-workouts/scripts/validate_plan.mjs plans/<id>.json`)
- [ ] Step 6: Commit & `git push` để đồng bộ ra điện thoại
```

## Step-by-Step Instructions

### Step 1: Đồng bộ & kiểm tra trạng thái
Chạy trực tiếp script tiện ích (không cần mở đọc mã nguồn script):
```bash
node .claude/skills/managing-workouts/scripts/status.mjs
```
Script này tự chạy `git pull --rebase --autostash` (khi kho đã gắn remote) và in danh sách các buổi tập trong `plans/` chưa tập cùng 5 buổi hoàn thành gần nhất trong `logs/`.

### Step 2: Đọc ngữ cảnh & phản hồi cơ thể
1. Đọc `context/profile.md` (thể trạng, mục tiêu, giới hạn chấn thương, thiết bị) và `context/program.md` (cấu trúc lịch tập hiện tại).
2. Đọc chi tiết các file gần nhất trong `logs/`, chú ý kỹ:
   - Mức tạ & số rep thực tế ở từng hiệp (`sets`) so với `target`.
   - `user_note` (ghi chú riêng từng bài) và `session_note` (cảm nhận tổng buổi tập).
3. Nếu người tập thông báo thay đổi mục tiêu, lịch sinh hoạt hoặc đau mỏi khớp mới, cập nhật ngay vào `context/profile.md` hoặc `context/program.md`.

### Step 3: Thiết kế buổi tập (High Freedom)
Áp dụng nguyên tắc tăng tiến tải trọng hợp lý:
- Ghi `name` bằng **tên chuẩn tiếng Anh thông dụng** của bài tập (ví dụ `"Incline Dumbbell Bench Press"`, `"Romanian Deadlift"`) để người tập bấm nút **Copy** trên điện thoại dán sang YouTube tìm đúng video hướng dẫn.
- Ghi `target_weight` dưới dạng **khoảng số ký** linh hoạt (ví dụ `"20-24"`, `"60-65"`, hoặc `"Bodyweight"`).
- Ghi `guide_note` ngắn gọn, súc tích về kỹ thuật/nhịp độ (trên điện thoại phần này mặc định ẩn, người tập bấm mới mở).

### Step 4 & 5: Xuất file & Kiểm tra bắt buộc (Low Freedom — Feedback Loop)
1. Xem quy ước trường dữ liệu và ví dụ mẫu tại [reference/schemas.md](reference/schemas.md).
2. Ghi file lịch tập vào `plans/YYYY-MM-DD-<slug>.json` (trong đó `id` bên trong JSON phải trùng khớp tên file).
3. Thực thi bộ kiểm tra ngay lập tức:
   ```bash
   node .claude/skills/managing-workouts/scripts/validate_plan.mjs plans/YYYY-MM-DD-<slug>.json
   ```
4. Nếu script báo lỗi: sửa đúng trường bị chỉ ra rồi chạy lại lệnh kiểm tra. **Chỉ chuyển sang Step 6 khi script in ra `OK`.**

### Step 6: Đồng bộ lên điện thoại
Nếu kho đã kết nối GitHub remote, commit và đẩy lên ngay để điện thoại nhận được lịch tập:
```bash
git add plans/ context/ && git commit -m "plan: add workout session YYYY-MM-DD-<slug>" && git push
```
