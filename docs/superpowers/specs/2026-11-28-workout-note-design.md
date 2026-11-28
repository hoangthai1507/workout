# Technical Specification: `workout-note` (Anthropic Agent & Context Engineering Standard)

- **Date:** 2026-11-28
- **Workspace:** `/Users/thai/workout`
- **Architecture Pattern:** Composable File-System State + Anthropic Agent Skills (Progressive Disclosure & Plan-Validate-Execute) + Zero-Build Mobile PWA

---

## Contents
1. [Design Philosophy (Anthropic Principles)](#1-design-philosophy-anthropic-principles)
2. [System Architecture & Directory Layout](#2-system-architecture--directory-layout)
3. [Agent Context & Skill Architecture (`CLAUDE.md` + `managing-workouts`)](#3-agent-context--skill-architecture-claudemd--managing-workouts)
4. [Canonical Data Contracts (`plans/` & `logs/`)](#4-canonical-data-contracts-plans--logs)
5. [Mobile Web App Specification (`app/`)](#5-mobile-web-app-specification-app)
6. [Sync, Offline Resilience & Security](#6-sync-offline-resilience--security)
7. [Verification & Evaluation Strategy](#7-verification--evaluation-strategy)

---

## 1. Design Philosophy (Anthropic Principles)

Hệ thống tuân thủ trực tiếp các nguyên tắc **Context Engineering** và **Agent Skill Authoring Best Practices** của Anthropic:

1. **Simple, Composable Workflows over Complex Frameworks:** Không dùng database ngầm hay backend trung gian. Trạng thái hệ thống là các file văn bản tường minh trên đĩa (`context/`, `plans/`, `logs/`), đồng bộ qua Git.
2. **Context Window is a Public Good (Progressive Disclosure):**
   - File gốc `CLAUDE.md` / `AGENTS.md` giữ dưới **60 dòng** (chỉ chứa bản đồ thư mục, ranh giới quyền ghi và liên kết kích hoạt Skill).
   - Quy trình chi tiết nằm trong Skill `managing-workouts/SKILL.md` (< 150 dòng), tham chiếu **tối đa 1 cấp (one-level deep)** tới `reference/schemas.md` để không lãng phí token khi chưa cần thiết.
3. **Calibrated Degrees of Freedom ("Bridge vs. Open Field"):**
   - **High Freedom (Tự do cao):** Phân tích sinh học thể thao, chọn bài tập, điều chỉnh volume/mức tạ dựa trên cảm nhận thực tế của người tập.
   - **Low Freedom (Khuôn khổ cứng):** Cấu trúc JSON, tên file, quy trình kiểm tra lỗi trước khi đẩy lên GitHub.
4. **Plan-Validate-Execute Feedback Loop ("Solve, Don't Punt"):**
   - Cung cấp sẵn script định danh (`scripts/status.mjs` và `scripts/validate_plan.mjs`). Agent thực thi script thay vì tự đoán trạng thái hoặc tự kiểm tra JSON bằng mắt; nếu script báo lỗi, Agent sửa theo thông báo cụ thể rồi chạy lại cho đến khi đạt `OK` mới được `git push`.
5. **Consistent Terminology:** Thống nhất tuyệt đối tên gọi xuyên suốt mã nguồn, tài liệu và Agent prompt: `plan`, `log`, `target_sets`, `target_reps`, `target_weight`, `guide_note` (hướng dẫn của Agent), `user_note` (ghi chú từng bài của người tập), `session_note` (ghi chú tổng buổi tập).

---

## 2. System Architecture & Directory Layout

```mermaid
flowchart LR
    subgraph Local["Máy Mac (/Users/thai/workout)"]
        CLAUDE["CLAUDE.md / AGENTS.md"]
        Skill[".claude/skills/managing-workouts/"]
        Validator["scripts/validate_plan.mjs"]
        Context["context/ (profile.md, program.md)"]
        Plans["plans/<id>.json"]
        Logs["logs/<id>.json"]
    end

    subgraph Repo["Private GitHub Repo"]
        RemotePlans["plans/<id>.json"]
        RemoteLogs["logs/<id>.json"]
    end

    subgraph Mobile["Điện thoại tại Phòng Gym (PWA)"]
        CardUI["Editorial Note UI"]
        Draft["localStorage Drafts"]
    end

    CLAUDE --> Skill
    Context --> Skill
    Logs --> Skill
    Skill -->|"1. Draft"| Plans
    Plans -->|"2. Validate"| Validator
    Validator -->|"3. git push"| RemotePlans
    RemotePlans -->|"GET Contents API"| CardUI
    CardUI <-->|"Auto-save mỗi thao tác"| Draft
    CardUI -->|"PUT Contents API"| RemoteLogs
    RemoteLogs -->|"scripts/status.mjs (git pull)"| Logs
```

### Cấu trúc cây thư mục chuẩn

```text
/Users/thai/workout/
├── CLAUDE.md                                     # Bộ nhớ gốc tinh gọn (< 60 dòng) cho Claude
├── AGENTS.md                                     # Bản chuẩn tương đương cho mọi Coding Agent
├── GEMINI.md                                     # Điểm vào cho Gemini / Antigravity
├── README.md                                     # Hướng dẫn gắn lên điện thoại & tạo GitHub Token
├── .gitignore
├── .claude/
│   └── skills/
│       └── managing-workouts/                    # Chuẩn Anthropic Skill (gerund naming)
│           ├── SKILL.md                          # Quy trình huấn luyện & checklist (< 150 dòng)
│           ├── reference/
│           │   └── schemas.md                    # Chuẩn JSON & ví dụ đầu vào/đầu ra cụ thể
│           └── scripts/
│               ├── status.mjs                    # git pull + tổng hợp buổi chưa tập & 5 log gần nhất
│               └── validate_plan.mjs             # Kiểm tra nghiêm ngặt file plan JSON trước khi push
├── .agents/
│   └── skills/
│       └── managing-workouts -> ../../../.claude/skills/managing-workouts
├── context/
│   ├── profile.md                                # Thể trạng, mục tiêu, chấn thương, thiết bị phòng tập
│   └── program.md                                # Khung lịch tập hiện tại & nguyên tắc tăng tiến
├── plans/
│   └── YYYY-MM-DD-<slug>.json                    # Kế hoạch buổi tập (Agent ghi — Điện thoại chỉ đọc)
├── logs/
│   └── YYYY-MM-DD-<slug>.json                    # Kết quả thực tế (Điện thoại ghi — Agent chỉ đọc)
├── app/                                          # Zero-build Mobile PWA (chỉ xuất bản thư mục này)
│   ├── index.html
│   ├── styles.css
│   ├── app.js
│   ├── manifest.json
│   ├── sw.js
│   ├── icons/
│   └── core/
│       ├── workout-model.js
│       ├── storage.js
│       ├── github-client.js
│       └── utf8-base64.js
└── tests/
    └── workout.test.mjs                          # Kiểm thử tự động toàn bộ core + validator scripts
```

---

## 3. Agent Context & Skill Architecture (`CLAUDE.md` + `managing-workouts`)

### 3.1. Mẫu `CLAUDE.md` / `AGENTS.md` (Ngắn gọn, đi thẳng vào hành động)

```markdown
# Workout Coaching Workspace

Hệ thống quản lý lịch tập và nhật ký phòng gym cá nhân. Điện thoại của người tập đọc trực tiếp `plans/*.json` và ghi kết quả thực tế về `logs/*.json` thông qua GitHub.

## Directory Boundaries (Strict)
- `context/profile.md`, `context/program.md`: Hồ sơ người tập và khung giáo án hiện tại. Cập nhật khi mục tiêu, lịch sinh hoạt hoặc tình trạng chấn thương thay đổi.
- `plans/<id>.json`: Lịch tập do Agent tạo. Luôn kiểm tra bằng script trước khi commit.
- `logs/<id>.json`: Dữ liệu thực tế từ điện thoại gửi về. **KHÔNG BAO GIỜ tự ý sửa hoặc ghi đè file trong `logs/`.**
- `app/`: Mã nguồn giao diện điện thoại. Không chỉnh sửa khi chỉ làm nhiệm vụ lên lịch tập.

## Coaching & Planning Workflow
Khi người dùng yêu cầu xem tiến độ, phân tích buổi tập hoặc lên lịch tập mới, **BẮT BUỘC** đọc và làm theo quy trình tại:
- [.claude/skills/managing-workouts/SKILL.md](.claude/skills/managing-workouts/SKILL.md)
```

### 3.2. Mẫu `.claude/skills/managing-workouts/SKILL.md` (Chuẩn Anthropic)

````markdown
---
name: managing-workouts
description: Analyzes completed gym workout logs, tracks progressive overload, updates trainee context, and generates validated workout plan JSON files synced to GitHub. Use when planning workouts, reviewing gym performance, adjusting training programs, or checking uncompleted sessions in this repository.
---

# Managing Workouts

## Workflow Checklist

Sao chép checklist này để theo dõi tiến độ khi lên lịch hoặc phân tích buổi tập:

```
Workout Planning Progress:
- [ ] Step 1: Đồng bộ & kiểm tra trạng thái (`node .claude/skills/managing-workouts/scripts/status.mjs`)
- [ ] Step 2: Đọc `context/profile.md`, `context/program.md` và các file `logs/` gần nhất
- [ ] Step 3: Phân tích tải tập & thống nhất buổi tập với người dùng
- [ ] Step 4: Ghi file `plans/YYYY-MM-DD-<slug>.json` theo chuẩn tại `reference/schemas.md`
- [ ] Step 5: Chạy kiểm tra (`node .claude/skills/managing-workouts/scripts/validate_plan.mjs plans/<file>.json`)
- [ ] Step 6: Commit & `git push` lên GitHub để đồng bộ ra điện thoại
```

## Step-by-Step Instructions

### Step 1: Đồng bộ & kiểm tra trạng thái
Thực thi lệnh (không cần đọc mã nguồn script):
```bash
node .claude/skills/managing-workouts/scripts/status.mjs
```
Script này tự động `git pull --rebase --autostash` (nếu đã gắn remote) và in ra: danh sách buổi tập trong `plans/` chưa hoàn thành cùng tóm tắt 5 buổi gần nhất trong `logs/`.

### Step 2: Đọc ngữ cảnh & phản hồi thực tế
- Đọc `context/profile.md` và `context/program.md`.
- Đọc chi tiết các file mới nhất trong `logs/`, đặc biệt chú ý `user_note` (ghi chú từng bài) và `session_note` (cảm nhận cuối buổi) để phát hiện dấu hiệu quá tải, đau khớp hoặc dư sức.

### Step 3: Thiết kế buổi tập (High Freedom)
Áp dụng nguyên tắc tăng tiến tải trọng (progressive overload):
- Đưa ra khoảng mức tạ hợp lý tại `target_weight` (ví dụ `"20-24"` kg) để người tập linh hoạt theo thể lực trong ngày.
- Viết `name` bằng tên chuẩn tiếng Anh thông dụng của bài tập (ví dụ `"Incline Dumbbell Bench Press"`) để người tập bấm Copy tìm video hướng dẫn trên YouTube chính xác nhất.
- Viết `guide_note` ngắn gọn, tập trung vào điểm mấu chốt kỹ thuật (mặc định ẩn trên điện thoại, người tập bấm mới mở).

### Step 4 & 5: Xuất file & Kiểm tra vòng lặp (Low Freedom — Feedback Loop)
1. Xem quy định trường dữ liệu và ví dụ mẫu tại [reference/schemas.md](reference/schemas.md).
2. Ghi file vào `plans/YYYY-MM-DD-<slug>.json`.
3. Chạy kiểm tra bắt buộc:
   ```bash
   node .claude/skills/managing-workouts/scripts/validate_plan.mjs plans/YYYY-MM-DD-<slug>.json
   ```
4. Nếu script báo lỗi: sửa đúng trường bị lỗi và chạy lại bước 3. **Chỉ chuyển sang bước tiếp theo khi script trả về `OK`.**

### Step 6: Đẩy lịch lên điện thoại
```bash
git add plans/ context/ && git commit -m "plan: add workout session YYYY-MM-DD-<slug>" && git push
```
````

---

## 4. Canonical Data Contracts (`plans/` & `logs/`)

### 4.1. Plan File (`plans/<id>.json`) — Agent tạo, Điện thoại chỉ đọc

```json
{
  "id": "2026-11-29-push",
  "date": "2026-11-29",
  "title": "Push — Ngực, Vai, Tay sau",
  "coach_note": "Khởi động kỹ khớp vai 5 phút. Tập trung kiểm soát nhịp hạ tạ 2 giây.",
  "exercises": [
    {
      "id": "incline-dumbbell-bench-press",
      "name": "Incline Dumbbell Bench Press",
      "target_sets": 4,
      "target_reps": "8-10",
      "target_weight": "20-24",
      "unit": "kg",
      "guide_note": "Ghế dốc 30 độ, ép chặt hai bả vai vào ghế, mở khuỷu tay góc 45-60 độ khi hạ tạ."
    }
  ]
}
```

**Quy tắc kiểm tra của `validate_plan.mjs`:**
- Tên file phải trùng khớp hoàn toàn với `<id>.json`.
- `date` đúng định dạng `YYYY-MM-DD` hợp lệ.
- `exercises` là mảng có ít nhất 1 phần tử; mỗi phần tử bắt buộc có `id` (kebab-case duy nhất trong buổi), `name` (chuỗi không rỗng), `target_sets` (số nguyên `1..20`), `target_reps` (chuỗi không rỗng, ví dụ `"8-10"` hoặc `"12"`), `target_weight` (chuỗi khoảng tạ như `"20-24"`, `"60"`, hoặc `"Bodyweight"`), `unit` (`"kg"` | `"lbs"` | `"bw"`).
- `guide_note` và `coach_note` là chuỗi tùy chọn (nếu không có thì để chuỗi rỗng `""` hoặc lược bỏ).

### 4.2. Log File (`logs/<id>.json`) — Điện thoại ghi, Agent chỉ đọc

```json
{
  "plan_id": "2026-11-29-push",
  "planned_date": "2026-11-29",
  "performed_date": "2026-11-29",
  "updated_at": "2026-11-29T18:45:00+07:00",
  "title": "Push — Ngực, Vai, Tay sau",
  "status": "completed",
  "session_note": "Ngủ đủ giấc, hai hiệp cuối bài ngực lên mức 24kg vẫn kiểm soát tốt.",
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
        { "set": 1, "weight": "20", "reps": "10", "done": true },
        { "set": 2, "weight": "22", "reps": "10", "done": true },
        { "set": 3, "weight": "24", "reps": "9", "done": true },
        { "set": 4, "weight": "24", "reps": "8", "done": true }
      ],
      "user_note": "Hiệp 4 hơi mỏi vai trước nhưng khớp vai êm"
    }
  ]
}
```

---

## 5. Mobile Web App Specification (`app/`)

### 5.1. Ngôn ngữ Thị giác (Editorial Logbook Aesthetic)
Lấy cảm hứng từ triết lý tối giản, ấm áp và sắc nét của sổ tay biên tập (tránh kiểu giao diện neon rối mắt thường gặp):
- **Bảng màu:** Nền giấy ấm dịu mắt dưới đèn phòng tập (`#FAF9F5`), thẻ bài tập trắng ngà (`#FFFFFF`) viền mảnh (`#E6E4DC`), chữ mực đen sâu dễ đọc (`#141413`), điểm nhấn cam đất (`#C96442`) và xanh lá trầm (`#2D6A4F`) cho trạng thái hoàn thành hiệp. Hỗ trợ tự động giao diện tối (`prefers-color-scheme: dark`) dịu mắt.
- **Chữ số thẳng hàng:** Áp dụng `font-variant-numeric: tabular-nums` cho toàn bộ cột Set, Kg, Rep để con số thẳng cột tuyệt đối.
- **Vùng chạm một tay:** Mọi nút bấm tương tác (`Copy`, `Hướng dẫn`, `Ghi chú`, nút tích `✓`, ô nhập số) đều đạt chiều cao tối thiểu `44px` chuẩn di động.

### 5.2. Bố cục chi tiết từng khu vực trên màn hình điện thoại

```text
┌──────────────────────────────────────────────┐
│ [2026-11-29 • Push — Ngực, Vai... ▾] [↻] [⚙] │  <- Thanh chọn buổi tập
│ Push — Ngực, Vai, Tay sau                    │
│ Lời dặn: Khởi động kỹ khớp vai 5 phút...     │
├──────────────────────────────────────────────┤
│ 1. Incline Dumbbell Bench Press    [📋 Copy] │  <- Bấm Copy tên bài tìm YouTube
│    4 sets × 8–10 reps • 20–24 kg             │  <- Khoảng rep & khoảng số ký
│    [📖 Hướng dẫn ▾]   [✏️ Ghi chú]           │  <- Cả hai mặc định ĐÓNG/ẨN
│                                              │
│    (Khung hướng dẫn chỉ mở khi bấm Hướng dẫn)│
│                                              │
│    SET     MỨC TẠ (kg)    SỐ REP      XONG   │
│     1      [   20   ]     [  8  ]     [ ✓ ]  │
│     2      [   20   ]     [  8  ]     [   ]  │
│     3      [   20   ]     [  8  ]     [   ]  │
│     4      [   20   ]     [  8  ]     [   ]  │
│    [+ Thêm set]  [− Bớt set]                 │
│                                              │
│    (Ô nhập user_note chỉ hiện khi bấm Ghi chú│
│     hoặc khi đã có chữ bên trong)            │
├──────────────────────────────────────────────┤
│ Ghi chú tổng kết buổi tập                    │  <- Cuối danh sách các bài
│ ┌──────────────────────────────────────────┐ │
│ │ Nhập cảm nhận chung toàn buổi tập...     │ │
│ └──────────────────────────────────────────┘ │
│ Trạng thái: Đã lưu nháp trên máy • 18:42     │
│ [         Lưu buổi tập lên GitHub          ] │
└──────────────────────────────────────────────┘
```

### 5.3. Quy tắc tương tác chi tiết
1. **Nút `Copy` cạnh tên mỗi bài tập:** Sao chép chính xác chuỗi `exercise.name` vào clipboard (`navigator.clipboard.writeText` kèm cơ chế dự phòng `textarea + execCommand('copy')` cho iOS WebView/PWA). Đổi nhãn nút thành `✓ Đã chép` trong 1.5 giây để phản hồi rõ ràng.
2. **Nút `Hướng dẫn` (`guide_note`):**
   - Chỉ hiển thị nút nếu `guide_note` có nội dung.
   - Mặc định thu gọn (`hidden`). Bấm vào mới mở khung hướng dẫn kỹ thuật của bài đó; bấm lần nữa thu gọn lại.
3. **Nút `Ghi chú` (`user_note`):**
   - Mặc định ẩn vùng nhập liệu bên dưới bài tập để danh sách bài gọn gàng.
   - Bấm vào nút `Ghi chú` sẽ mở `<textarea>` ngay dưới phần hiệp tập của bài đó và đưa con trỏ vào ô nhập.
   - Nếu bài tập đã có nội dung `user_note` (từ lần gõ trước trong buổi hoặc tải lại từ log cũ), khung ghi chú tự động giữ mở để người tập nhìn thấy ngay ghi chú của mình.
4. **Nhập số ký & số rep mượt mà:**
   - Gợi ý mặc định ban đầu lấy cận dưới từ khoảng mục tiêu (ví dụ `"20-24"` điền sẵn `20`, `"8-10"` điền sẵn `8`; nếu `"Bodyweight"` thì để trống số kg và hiện chữ mờ `BW`).
   - Khi chạm vào ô số, tự chọn toàn bộ giá trị cũ (`select()`) để nhập số mới ngay không cần xóa lùi.
   - Khi người tập đổi mức tạ ở Set `k`, các Set `> k` bên dưới nếu **chưa tích xong (`done: false`) và chưa từng chỉnh tay riêng** sẽ tự cập nhật theo mức tạ mới để không phải nhập lặp lại 4 lần.
5. **Ghi chú tổng kết cuối buổi (`session_note`):** Đặt ở dưới cùng sau tất cả các thẻ bài tập để tổng kết chung cho Agent.

---

## 6. Sync, Offline Resilience & Security

1. **Chọn buổi tập mặc định khi mở app:**
   - Ưu tiên 1: Buổi tập có `date` trùng ngày hôm nay theo múi giờ điện thoại (kể cả đã bấm lưu một phần trong hôm nay).
   - Ưu tiên 2: Buổi tập chưa có mặt trong `logs/` có ngày sớm nhất (hỗ trợ đi tập bù lệch ngày).
   - Ưu tiên 3: Buổi tập mới nhất trong danh sách.
2. **Lưu nháp tức thời (`localStorage`):**
   - Mọi thao tác chạm đều ghi ngay lập tức vào khóa `workout_note:draft:<plan_id>` kèm dấu thời gian `updated_at`.
   - Danh sách `plans/` gần nhất được lưu đệm tại `workout_note:plans_cache` để xem bài tập ngay cả khi mất mạng hoàn toàn trong phòng tập.
3. **Đồng bộ GitHub an toàn & chống xung đột:**
   - Chuyển đổi chuỗi JSON tiếng Việt sang Base64 qua `TextEncoder` (`Uint8Array` -> nhị phân -> Base64) đảm bảo không bao giờ lỗi ký tự UTF-8.
   - Trước mỗi lệnh `PUT /repos/{owner}/{repo}/contents/logs/<id>.json`, gọi `GET` (`cache: "no-store"`) để lấy `sha` mới nhất nếu file đã tồn tại trên GitHub, cho phép bấm **Lưu buổi tập** nhiều lần trong buổi mà không gặp lỗi `409 Conflict`.
4. **An toàn thông tin:**
   - `GitHub Fine-Grained Personal Access Token` (chỉ cấp quyền `Contents: Read and write` trên duy nhất 1 repo `workout`) chỉ lưu trong `localStorage` của điện thoại, không bao giờ nằm trong mã nguồn.

---

## 7. Verification & Evaluation Strategy

1. **Automated Unit & Script Tests (`node --test tests/workout.test.mjs`):**
   - Kiểm thử `utf8-base64.js`: Mã hóa và giải mã hai chiều tiếng Việt có dấu phức tạp và emoji.
   - Kiểm thử `workout-model.js`: Tách cận dưới khoảng tạ `"20-24"`, điền nối tiếp mức tạ sang hiệp sau, thêm/bớt hiệp, ẩn/hiện ghi chú, tính trạng thái `completed`/`partial` và chọn buổi tập mặc định khi lệch ngày.
   - Kiểm thử `github-client.js` & `storage.js`: Lưu nháp offline, đọc danh sách `plans/`, tạo mới `logs/` lần đầu và cập nhật lại `logs/` lần 2 với `sha`.
   - Kiểm thử `validate_plan.mjs`: Chấp nhận file chuẩn và bắt chính xác từng lỗi thiếu trường, sai định dạng ngày, lệch `id` với tên file.
2. **End-to-End Mobile UI Verification:**
   - Khởi chạy máy chủ tĩnh nội bộ, kiểm tra giao diện ở khung hình điện thoại (`390×844`): xác nhận mặc định ẩn hướng dẫn & ghi chú bài tập, bấm nút mở đúng khu vực, nút Copy sao chép chính xác tên bài, nhập hiệp + ghi chú tổng buổi và giữ nguyên dữ liệu sau khi tải lại trang.
