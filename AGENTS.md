# Workout Coaching Workspace

Hệ thống quản lý lịch tập và nhật ký phòng gym cá nhân. Điện thoại của người tập đọc trực tiếp `plans/*.json` và ghi kết quả thực tế về `logs/*.json` thông qua GitHub.

## Directory Boundaries (Strict)
- `context/profile.md`, `context/program.md`: Hồ sơ người tập và khung giáo án hiện tại. Cập nhật khi mục tiêu, lịch sinh hoạt hoặc tình trạng chấn thương thay đổi.
- `plans/<id>.json`: Lịch tập từng buổi do Agent tạo. Bắt buộc kiểm tra bằng script trước khi commit.
- `logs/<id>.json`: Kết quả thực tế từ điện thoại gửi về. **KHÔNG BAO GIỜ tự ý sửa hoặc ghi đè file trong `logs/`.**
- `app/`: Mã nguồn giao diện điện thoại (PWA). Không chỉnh sửa khi chỉ thực hiện nhiệm vụ lên lịch tập.

## Coaching & Planning Workflow
Khi người dùng yêu cầu xem tiến độ, phân tích buổi tập hoặc lên lịch tập mới, **BẮT BUỘC** đọc và làm theo quy trình tại:
- [.claude/skills/managing-workouts/SKILL.md](.claude/skills/managing-workouts/SKILL.md)
