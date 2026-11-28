# Thiết kế Hệ thống Sổ tay Tập Gym Cá nhân & Bộ nhớ AI Agent (`workout-note`)

- **Ngày thiết kế:** 2026-11-28
- **Thư mục dự án:** `/Users/thai/workout`
- **Mục tiêu cốt lõi:** Tạo một "tờ note buổi tập" gọn nhẹ xem và ghi chép trực tiếp trên điện thoại tại phòng gym, đồng bộ hai chiều qua GitHub về thư mục local trên máy Mac để bất kỳ AI Agent nào (hiện tại hoặc tương lai) đều đọc hiểu lịch sử tập luyện và tiếp tục lên lịch tập mới.

---

## 1. Kiến trúc Tổng thể & Luồng Hoạt động

```mermaid
flowchart LR
    subgraph Mac["Máy Mac (/Users/thai/workout)"]
        Agent["AI Coach Agent"]
        Context["AGENTS.md + context/"]
        PlansLocal["plans/*.json"]
        LogsLocal["logs/*.json"]
    end

    subgraph GitHub["Private GitHub Repository"]
        RepoPlans["plans/*.json"]
        RepoLogs["logs/*.json"]
    end

    subgraph Phone["Điện thoại tại Phòng Gym (PWA)"]
        UI["Giao diện Note Buổi Tập"]
        Draft["localStorage (Lưu nháp offline)"]
    end

    Context --> Agent
    LogsLocal --> Agent
    Agent -->|"Tạo lịch & git push"| PlansLocal --> RepoPlans
    RepoPlans -->|"Tải lịch qua GitHub API"| UI
    UI <-->|"Tự lưu mỗi thao tác"| Draft
    UI -->|"Bấm Lưu buổi tập (PUT API)"| RepoLogs
    RepoLogs -->|"git pull trước khi phân tích"| LogsLocal
```

### Nguyên tắc thiết kế hệ thống
1. **Tách biệt quyền ghi (Zero Git Conflict):**
   - AI Agent chỉ tạo/sửa file trong `plans/` và `context/`.
   - Điện thoại chỉ đọc `plans/` và ghi kết quả vào `logs/`.
   - Hai phía không bao giờ ghi đè lên cùng một file nên triệt tiêu hoàn toàn lỗi xung đột Git (`merge conflict`).
2. **Không phụ thuộc máy Mac khi đi tập:** Điện thoại giao tiếp trực tiếp với GitHub qua REST API (bằng Fine-Grained Personal Access Token lưu riêng trên trình duyệt điện thoại). Máy Mac ở nhà tắt nguồn hoàn toàn vẫn dùng bình thường.
3. **Offline-first tại phòng tập:** Mọi thao tác chạm/nhập số trên điện thoại được ghi tức thì vào `localStorage`. Phòng tập mất sóng hoặc trình duyệt bị đóng đột ngột không làm mất dữ liệu đang tập.
4. **Zero-Build Frontend:** Giao diện viết bằng HTML5, CSS3 và Vanilla ES Modules thuần trong thư mục `app/`, không cần bước biên dịch (`npm run build`), dễ triển khai tĩnh (Vercel / Cloudflare Pages / GitHub Pages với thư mục gốc `app/`) và bền vững lâu dài.

---

## 2. Cấu trúc Thư mục Dự án

```text
/Users/thai/workout/
├── AGENTS.md                 # Quy chuẩn vận hành bắt buộc cho mọi AI Agent
├── CLAUDE.md                 # Trỏ về AGENTS.md để Claude tự động nhận diện
├── GEMINI.md                 # Trỏ về AGENTS.md để Gemini/Antigravity tự động nhận diện
├── README.md                 # Hướng dẫn cài đặt lên điện thoại & tạo GitHub Token (1 lần)
├── .gitignore                # Loại trừ file tạm hệ thống (.DS_Store, .superpowers/, .env*)
├── context/
│   ├── profile.md            # Hồ sơ người tập: thể trạng, mục tiêu, chấn thương, thiết bị
│   └── program.md            # Khung giáo án hiện tại, phân chia buổi tập, quy tắc tăng tạ
├── plans/
│   └── YYYY-MM-DD-<slug>.json # Lịch tập từng buổi do Agent tạo
├── logs/
│   └── YYYY-MM-DD-<slug>.json # Kết quả tập thực tế từ điện thoại gửi về (khớp mã với plans/)
├── app/                      # Vỏ ứng dụng Web (PWA) mở trên điện thoại
│   ├── index.html            # Trang giao diện chính
│   ├── styles.css            # Giao diện tối ưu di động, thao tác 1 ngón tay cái
│   ├── app.js                # Điều phối sự kiện giao diện & trạng thái màn hình
│   ├── manifest.json         # Cấu hình PWA để "Thêm vào Màn hình chính" như ứng dụng thật
│   ├── sw.js                 # Service Worker lưu đệm tài nguyên giao diện tĩnh
│   ├── icons/                # Icon màn hình chính cho iOS / Android
│   └── core/                 # Các module logic thuần (dùng chung cho trình duyệt & kiểm thử)
│       ├── workout-model.js  # Chuẩn hóa plan, khởi tạo set, cập nhật set/ghi chú, xuất log
│       ├── storage.js        # Quản lý cấu hình, cache danh sách lịch & bản nháp localStorage
│       ├── github-client.js  # Đọc plans/, kiểm tra logs/, ghi idempotent logs/ qua GitHub API
│       └── utf8-base64.js    # Mã hóa / giải mã Base64 an toàn tuyệt đối cho tiếng Việt UTF-8
└── tests/
    └── core.test.mjs         # Bộ kiểm thử tự động chạy bằng `node --test`
```

---

## 3. Chuẩn Dữ liệu Giao tiếp (`Data Contracts`)

### 3.1. File Kế hoạch Buổi tập (`plans/<id>.json`) — Do Agent tạo
Tên file khớp chính xác với trường `id` (`<id>.json`), định dạng khuyến nghị `YYYY-MM-DD-<slug>.json` (ví dụ: `2026-11-29-push.json`).

```json
{
  "id": "2026-11-29-push",
  "date": "2026-11-29",
  "title": "Push — Ngực, Vai, Tay sau",
  "coach_note": "Khởi động kỹ khớp vai 5 phút. Giữ nhịp hạ tạ có kiểm soát.",
  "exercises": [
    {
      "id": "incline-dumbbell-press",
      "name": "Incline Dumbbell Bench Press",
      "target_sets": 4,
      "target_reps": "8-10",
      "target_weight": "20-24",
      "unit": "kg",
      "guide_note": "Chỉnh ghế dốc 30 độ, ép bả vai sát ghế, hạ tạ chậm 2 giây mở khuỷu tay 45-60 độ."
    }
  ]
}
```

**Quy ước các trường:**
- `id` *(bắt buộc, string)*: Mã định danh duy nhất của buổi tập, trùng tên file (không tính `.json`).
- `date` *(bắt buộc, string `YYYY-MM-DD`)*: Ngày dự kiến tập.
- `title` *(bắt buộc, string)*: Tiêu đề buổi tập hiển thị đầu màn hình.
- `coach_note` *(tùy chọn, string)*: Lời dặn chung đầu buổi từ Agent.
- `exercises` *(bắt buộc, array)*:
  - `id` *(string)*: Mã bài tập dạng slug. Nếu Agent thiếu trường này, app tự sinh từ chỉ số + tên bài để không bao giờ lỗi.
  - `name` *(bắt buộc, string)*: Tên chuẩn của bài tập (dùng để hiển thị và sao chép nhanh sang YouTube).
  - `target_sets` *(bắt buộc, number >= 1)*: Số hiệp mục tiêu.
  - `target_reps` *(bắt buộc, string hoặc number)*: Số lần lặp mục tiêu, hỗ trợ dạng khoảng như `"8-10"` hoặc số cố định `"12"`.
  - `target_weight` *(bắt buộc, string hoặc number)*: Khoảng mức tạ gợi ý từ bao nhiêu đến bao nhiêu (ví dụ `"20-24"`, `"60"`, hoặc `"Bodyweight"`).
  - `unit` *(tùy chọn, string, mặc định `"kg"`)*: Đơn vị mức tạ (`"kg"`, `"lbs"`, `"bw"`).
  - `guide_note` *(tùy chọn, string)*: Hướng dẫn kỹ thuật / lưu ý thực hiện bài tập từ Agent (mặc định ẩn trên giao diện, bấm mới mở).

### 3.2. File Kết quả Thực tế (`logs/<id>.json`) — Do Điện thoại ghi
Khi người dùng lưu kết quả của `plans/<id>.json`, điện thoại ghi vào `logs/<id>.json`:

```json
{
  "plan_id": "2026-11-29-push",
  "planned_date": "2026-11-29",
  "performed_date": "2026-11-29",
  "updated_at": "2026-11-29T18:45:00+07:00",
  "title": "Push — Ngực, Vai, Tay sau",
  "status": "completed",
  "session_note": "Hôm nay ngủ đủ, lên mức 24kg ở 2 hiệp cuối vẫn giữ chuẩn form.",
  "exercises": [
    {
      "id": "incline-dumbbell-press",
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
      "user_note": "Hiệp 4 hơi căng vai phải nhẹ nhưng không đau"
    }
  ]
}
```

**Quy ước trạng thái hoàn thành:**
- Ở cấp bài tập: `completed = true` khi có ít nhất 1 hiệp được đánh dấu `done: true`.
- Ở cấp buổi tập:
  - `status = "completed"` khi **tất cả** bài tập đều có ít nhất 1 hiệp `done: true`.
  - `status = "partial"` khi mới hoàn thành một phần số bài tập (hoặc lưu giữa buổi).
- Khi xuất file log, hệ thống lưu toàn bộ các hiệp đã hiển thị (với cờ `done: true/false` rõ ràng) để Agent biết chính xác hiệp nào thực sự đã tập, hiệp nào bỏ qua.

### 3.3. Bộ nhớ & Giao thức cho Agent (`AGENTS.md` + `context/`)
`AGENTS.md` định nghĩa quy trình bắt buộc cho bất kỳ Agent nào làm việc trong `/Users/thai/workout`:
1. **Đầu phiên làm việc:** Chạy `git pull --rebase` để lấy toàn bộ file `logs/` mới nhất từ điện thoại về máy.
2. **Đọc ngữ cảnh:** Đọc `context/profile.md`, `context/program.md`, danh sách `plans/` chưa tập và 5–10 file mới nhất trong `logs/`.
3. **Phân tích & Lên lịch:** Dựa trên mức tạ thực tế (`sets`), cảm nhận (`user_note`, `session_note`) để điều chỉnh mức tạ/số rep hợp lý và xuất file `plans/YYYY-MM-DD-<slug>.json` đúng chuẩn.
4. **Cập nhật hồ sơ dài hạn:** Nếu người tập thay đổi mục tiêu, lịch sinh hoạt hoặc báo chấn thương mới, cập nhật ngay vào `context/profile.md` hoặc `context/program.md`.
5. **Cuối phiên làm việc:** Kiểm tra cú pháp JSON hợp lệ rồi tự động `git add`, `git commit`, `git push` để bài tập xuất hiện ngay trên điện thoại.

---

## 4. Thiết kế Giao diện Điện thoại (`app/`)

### 4.1. Chọn buổi tập thông minh (Header)
- Khi mở app, hệ thống tải danh sách `plans/` và đối chiếu với danh sách `logs/`:
  1. Nếu có buổi tập trùng ngày hôm nay (`date === YYYY-MM-DD` theo giờ địa phương): ưu tiên mở ngay buổi đó (kể cả khi vừa bấm lưu giữa chừng trong hôm nay).
  2. Nếu không có buổi trùng hôm nay: tự động mở **buổi tập chưa có trong `logs/` sớm nhất** (giúp đi tập lệch ngày vẫn thấy ngay bài cần tập).
  3. Nếu mọi buổi đều đã tập xong: mở buổi gần nhất.
- Có thanh chọn buổi tập (`<select>`) để chuyển nhanh giữa các buổi (hiển thị nhãn `✓ Đã lưu` cho các buổi đã có log).
- Có nút `↻ Làm mới` để kéo lịch mới từ GitHub và nút `⚙️` để mở cài đặt kết nối GitHub.

### 4.2. Bố cục Thẻ từng Bài tập (Exercise Card)
Mỗi bài tập hiển thị dưới dạng một thẻ gọn, rõ ràng trên màn hình dọc điện thoại:

1. **Dòng tiêu đề bài tập:**
   - Số thứ tự + **Tên bài tập** (`exercise.name`).
   - Ngay bên cạnh tên bài là **nút Copy tên bài** (icon sao chép, vùng chạm tối thiểu 40×40px): bấm vào sẽ copy chính xác `exercise.name` vào bộ nhớ tạm để dán tìm trên YouTube, đồng thời hiện phản hồi ngắn `Đã copy ✓` trong 1.5 giây.
2. **Dòng thông số mục tiêu:**
   - Hiển thị rõ số hiệp, khoảng rep và khoảng mức tạ do Agent đề xuất, ví dụ: `4 sets × 8-10 reps • 20-24 kg`.
3. **Cụm nút mở rộng tùy chọn (thu gọn mặc định cho thoáng màn hình):**
   - **Nút `📖 Hướng dẫn`:** Chỉ hiển thị khi bài tập có `guide_note`. **Mặc định đóng/ẩn nội dung**; người dùng bấm vào mới mở khung hướng dẫn kỹ thuật ngay bên dưới, bấm lại thì thu gọn.
   - **Nút `✏️ Ghi chú`:** **Mặc định ẩn ô nhập ghi chú bài tập**; khi bấm vào nút này, bên dưới danh sách hiệp của bài tập mới hiện ra ô nhập `user_note`. *(Nếu bài tập đó đã có sẵn nội dung ghi chú do người dùng nhập trước đó hoặc từ bản nháp thì tự động hiển thị để không bị sót thông tin, người dùng vẫn có thể bấm nút để ẩn/hiện).*
4. **Bảng nhập từng hiệp (`Set 1..N`):**
   - Khởi tạo sẵn `target_sets` dòng.
   - Giá trị gợi ý ban đầu: tự trích xuất cận dưới của khoảng tạ/rep (ví dụ `"20-24"` -> gợi ý `20`, `"8-10"` -> gợi ý `8`; nếu `"Bodyweight"` -> để trống mức tạ và đặt placeholder) để nếu tập đúng mức khởi điểm chỉ cần bấm tích `✓`.
   - Khi chạm vào ô số (`inputmode="decimal"` cho mức tạ, `inputmode="numeric"` cho số rep), tự bôi đen toàn bộ số cũ (`select()`) để gõ đè ngay không cần bấm xóa lùi.
   - **Điền nối tiếp thông minh:** Khi sửa mức tạ ở một hiệp (ví dụ đổi Hiệp 1 từ `20` lên `22`), các hiệp phía dưới của cùng bài đó nếu **chưa tích hoàn thành và chưa từng bị chỉnh tay riêng** sẽ tự cập nhật theo mức `22` để tiết kiệm thao tác nhập lặp lại.
   - Cột cuối mỗi dòng là nút tích hoàn thành **`[✓]`** kích thước lớn, đổi màu rõ rệt khi đã hoàn thành hiệp.
   - Dưới bảng hiệp có nút nhỏ `+ Thêm set` / `− Bớt set` phòng khi thực tế tập nhiều hoặc ít hiệp hơn kế hoạch.
5. **Ô ghi chú riêng của bài tập (`user_note`):**
   - Nằm cuối thẻ bài tập, chỉ hiện khi người dùng bật nút `✏️ Ghi chú` (hoặc khi đang có chữ).

### 4.3. Phần Cuối Buổi tập & Thanh Lưu Kết quả
- **Khung Ghi chú Tổng kết Buổi tập (`session_note`):** Nằm ở cuối danh sách tất cả các bài tập, cho phép ghi nhận xét chung của cả buổi (thể lực, giấc ngủ, thời gian tập, cảm giác chung).
- **Trạng thái & Nút Lưu chính:**
  - Hiển thị rõ trạng thái hiện tại: `Đã lưu nháp trên máy lúc HH:MM` hoặc `Đã đồng bộ lên GitHub ✓`.
  - Nút lớn **`Lưu buổi tập`** đẩy dữ liệu lên `logs/<plan_id>.json` trên GitHub.

---

## 5. Bảo mật, Đồng bộ Offline & Xử lý Lỗi

1. **Bảo mật thông tin truy cập:**
   - Thông tin `owner`, `repo`, `branch` và `GitHub Fine-Grained Token` chỉ lưu trong `localStorage` trên thiết bị người dùng, tuyệt đối không lưu trong mã nguồn hay commit lên Git.
   - Hướng dẫn triển khai chỉ xuất bản thư mục `app/` làm trang tĩnh; dữ liệu trong `plans/`, `logs/`, `context/` giữ riêng tư trong Private GitHub Repo.
2. **Cơ chế lưu nháp & khôi phục (`localStorage`):**
   - Mọi thay đổi (sửa kg, sửa rep, tích hiệp, thêm/bớt hiệp, ghi chú bài, ghi chú tổng buổi) đều ghi ngay vào `workout_note:draft:<plan_id>`.
   - Nếu buổi tập đã có `logs/<plan_id>.json` trên GitHub mà chưa có bản nháp mới hơn trên máy, app tải dữ liệu từ `logs/<plan_id>.json` lên để người dùng xem lại hoặc cập nhật tiếp.
   - Bản sao danh sách `plans/` được cache tại `workout_note:plans_cache` để mở xem được ngay cả khi vào phòng tập mất mạng hoàn toàn.
3. **Ghi file an toàn lên GitHub REST API:**
   - Mã hóa nội dung JSON sang Base64 qua `TextEncoder` (`UTF-8` chuẩn) để không bao giờ lỗi ký tự tiếng Việt có dấu.
   - Trước khi `PUT /repos/{owner}/{repo}/contents/logs/<plan_id>.json`, gọi `GET` (với `cache: "no-store"`) để lấy `sha` hiện tại nếu file đã tồn tại, đảm bảo bấm Lưu nhiều lần trong buổi không bao giờ gặp lỗi `409 Conflict`.
   - Mọi lỗi mạng (`Offline`, `401 Token không hợp lệ`, `404 Sai tên repo`, `409`) đều hiển thị thông báo tiếng Việt rõ nguyên nhân và giữ nguyên toàn bộ bản nháp trên điện thoại.

---

## 6. Chiến lược Kiểm thử & Xác minh Chất lượng

1. **Unit Tests tự động (`tests/core.test.mjs` chạy bằng `node --test`):**
   - Kiểm thử mã hóa/giải mã `utf8-base64` với chuỗi tiếng Việt đầy đủ dấu và ký tự đặc biệt.
   - Kiểm thử `workout-model`:
     - Đọc `plan` có khoảng tạ (`"20-24"`), khoảng rep (`"8-10"`), hướng dẫn bài tập (`guide_note`).
     - Logic chọn buổi tập mặc định (trùng ngày hôm nay, lệch ngày chưa tập, đã tập hết).
     - Logic điền nối tiếp mức tạ sang các hiệp chưa tập, thêm/bớt hiệp, cập nhật ghi chú từng bài & ghi chú tổng buổi.
     - Xuất đúng định dạng `logs/<plan_id>.json` với trạng thái `completed` / `partial`.
   - Kiểm thử `storage` & `github-client` (với mock `fetch` và mock `localStorage`):
     - Khôi phục bản nháp khi mất mạng.
     - Gọi `GET` lấy `sha` rồi `PUT` cập nhật lại file log nhiều lần liên tiếp không lỗi.
2. **Kiểm thử giao diện thực tế trên trình duyệt giả lập kích thước điện thoại (Mobile Viewport):**
   - Xác minh mặc định `guide_note` và ô `user_note` đều ẩn gọn; bấm nút `Hướng dẫn` và `Ghi chú` đóng/mở mượt mà.
   - Xác minh nút `Copy` cạnh tên bài sao chép đúng tên bài tập.
   - Xác minh ô ghi chú tổng cuối buổi và lưu nháp hoạt động chính xác sau khi tải lại trang (`reload`).
