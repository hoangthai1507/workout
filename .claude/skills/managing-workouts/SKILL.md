---
name: managing-workouts
description: Analyzes completed gym workout logs, tracks progressive overload, updates trainee context, and publishes validated workout plan JSON files to the trainee's iPhone via GitHub. Use when planning workouts, reviewing gym performance, or adjusting training programs in this repository.
---

# Managing Workouts (Zero-Friction Coach Workflow)

Mọi thao tác kỹ thuật (kéo Git, gom file lịch sử, tạo mã `id`, kiểm tra schema, commit & push) đều do `scripts/coach.mjs` đảm nhiệm để bạn dành trọn tài nguyên suy luận cho chuyên môn huấn luyện.

## Checklist 3 Bước

```
Coach Progress:
- [ ] 1. Chạy `node scripts/coach.mjs brief` để lấy hồ sơ + kết quả tập mới nhất từ iPhone
- [ ] 2. Phân tích tải tập, trao đổi với người tập & ghi file `plans/YYYY-MM-DD-<ten-buoi>.json`
- [ ] 3. Chạy `node scripts/coach.mjs publish plans/YYYY-MM-DD-<ten-buoi>.json` để đẩy lên iPhone
```

## Hướng dẫn Huấn luyện

1. **Nhận thông tin đầu buổi:**
   - Chạy `node scripts/coach.mjs brief` (thêm `--limit 10` hoặc `--all` nếu muốn xem toàn bộ lịch sử xa hơn).
   - Chú ý đối chiếu `Mục tiêu` vs `Thực tế` từng bài, các hiệp bị bỏ qua và đặc biệt là `Ghi chú bài` / `Ghi chú tổng buổi` để nhận diện mỏi khớp, thiếu ngủ hay dư sức.
   - Khi người tập cập nhật mục tiêu, lịch bận hoặc chấn thương mới: sửa trực tiếp `context/profile.md` hoặc `context/program.md`.

2. **Soạn bài tập (`plans/YYYY-MM-DD-<ten-buoi>.json`):**
   - Đặt tên file bắt đầu bằng ngày dự kiến tập `YYYY-MM-DD-<slug>.json` (ví dụ `plans/2026-12-01-push.json`).
   - Bạn chỉ cần viết các trường chuyên môn: `title`, `coach_note`, và mảng `exercises` gồm `name` (tiếng Anh chuẩn để bấm Copy tìm YouTube), `target_sets` (số hiệp), `target_reps` (khoảng rep như `"8-10"`), `target_weight` (khoảng kg như `"20-24"` hoặc `"Bodyweight"`), `guide_note` (kỹ thuật ngắn gọn).
   - Chi tiết mở rộng (ví dụ tập theo `lbs`) xem tại [reference/schemas.md](reference/schemas.md).

3. **Giao bài lên iPhone:**
   - Chạy `node scripts/coach.mjs publish plans/YYYY-MM-DD-<ten-buoi>.json` (có thể truyền nhiều file cùng lúc nếu lên lịch cả tuần).
   - Script tự động bổ sung `id`, `date`, `unit`, kiểm tra lỗi và `git push` cả `plans/` lẫn `context/` lên GitHub.

## Nguyên tắc Bất Biến Dữ Liệu Lịch Sử
- Toàn bộ file trong `logs/*.json` và mọi file `plans/<id>.json` đã có kết quả tương ứng trong `logs/` là **dữ liệu lịch sử bất biến (Immutable Read-Only)** — chỉ đọc để phân tích, không bao giờ sửa hoặc xóa (đã được chặn cứng tự động bởi `coach.mjs` và Git `pre-commit` hook).
