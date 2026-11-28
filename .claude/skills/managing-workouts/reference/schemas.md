# Workout Data Schemas & Examples

## Contents
- [Plan Schema (`plans/<id>.json`)](#plan-schema-plansidjson)
- [Log Schema (`logs/<id>.json`)](#log-schema-logsidjson)
- [Input/Output Coaching Example](#inputoutput-coaching-example)

---

## Plan Schema (`plans/<id>.json`)

Agent tạo file này. Tên file bắt buộc là `<id>.json` (khuyến nghị `YYYY-MM-DD-<slug>.json`).

| Trường | Kiểu | Bắt buộc | Quy định |
| :--- | :--- | :--- | :--- |
| `id` | `string` | Có | Chữ thường `kebab-case`, trùng khớp tên file bỏ `.json` (VD: `"2026-11-29-upper-a"`). |
| `date` | `string` | Có | Ngày dự kiến tập theo định dạng `YYYY-MM-DD`. |
| `title` | `string` | Có | Tiêu đề buổi tập hiển thị đầu màn hình điện thoại. |
| `coach_note` | `string` | Không | Lời dặn chung đầu buổi tập. |
| `exercises` | `array` | Có | Danh sách ít nhất 1 bài tập. |
| `exercises[].id` | `string` | Có | Mã bài tập `kebab-case`, duy nhất trong buổi tập. |
| `exercises[].name` | `string` | Có | Tên chuẩn tiếng Anh của bài tập (để nút Copy tìm trên YouTube chính xác). |
| `exercises[].target_sets` | `integer` | Có | Số hiệp mục tiêu (`1` đến `20`). |
| `exercises[].target_reps` | `string` | Có | Khoảng rep hoặc số rep mục tiêu (VD: `"8-10"`, `"10-12"`, `"15"`). |
| `exercises[].target_weight` | `string` | Có | Khoảng mức tạ gợi ý từ bao nhiêu đến bao nhiêu (VD: `"20-24"`, `"50-55"`, `"Bodyweight"`). |
| `exercises[].unit` | `string` | Có | Một trong: `"kg"`, `"lbs"`, `"bw"`. |
| `exercises[].guide_note` | `string` | Không | Lưu ý kỹ thuật thực hiện bài tập (ẩn mặc định trên điện thoại, bấm mới mở). |

---

## Log Schema (`logs/<id>.json`)

Điện thoại tự sinh file này khi người tập bấm **Lưu buổi tập**. Agent chỉ đọc để phân tích, không chỉnh sửa.

```json
{
  "plan_id": "2026-11-29-upper-a",
  "planned_date": "2026-11-29",
  "performed_date": "2026-11-29",
  "updated_at": "2026-11-29T18:45:00+07:00",
  "title": "Upper A — Ngực, Lưng, Vai",
  "status": "completed",
  "session_note": "Ngủ đủ giấc, bài đẩy ngực kiểm soát rất tốt.",
  "exercises": [
    {
      "id": "incline-dumbbell-bench-press",
      "name": "Incline Dumbbell Bench Press",
      "completed": true,
      "target": {
        "sets": 4,
        "reps": "8-10",
        "weight": "20-24",
        "unit": "kg"
      },
      "sets": [
        { "set": 1, "weight": "22", "reps": "10", "done": true },
        { "set": 2, "weight": "24", "reps": "10", "done": true },
        { "set": 3, "weight": "24", "reps": "9", "done": true },
        { "set": 4, "weight": "24", "reps": "8", "done": true }
      ],
      "user_note": "Lên 24kg vẫn êm vai, buổi sau có thể giữ 24kg cho cả 4 set"
    }
  ]
}
```

---

## Input/Output Coaching Example

**Ngữ cảnh từ log buổi trước:** Người tập đã đẩy `Incline Dumbbell Bench Press` đạt `24kg × 10, 9, 8` với `user_note` báo khớp vai êm.

**Output chuẩn ghi vào `plans/2026-12-03-upper-a.json`:**

```json
{
  "id": "2026-12-03-upper-a",
  "date": "2026-12-03",
  "title": "Upper A — Ngực, Lưng, Vai",
  "coach_note": "Khởi động kỹ khớp vai 5 phút. Buổi trước mức 24kg kiểm soát tốt nên hôm nay ưu tiên giữ 24kg xuyên suốt.",
  "exercises": [
    {
      "id": "incline-dumbbell-bench-press",
      "name": "Incline Dumbbell Bench Press",
      "target_sets": 4,
      "target_reps": "8-10",
      "target_weight": "22-26",
      "unit": "kg",
      "guide_note": "Ghế dốc 30 độ, ép chặt hai bả vai vào ghế, hạ tạ chậm 2 giây mở khuỷu tay 45-60 độ."
    }
  ]
}
```
