# Workout Note — Sổ Tay Phòng Gym & Bộ Nhớ Huấn Luyện Chuẩn Anthropic

Hệ thống ghi chú buổi tập gọn nhẹ trên điện thoại, đồng bộ trực tiếp về thư mục `/Users/thai/workout` trên máy Mac qua Private GitHub Repo để bất kỳ AI Agent nào cũng đọc được kết quả tập thực tế và lên lịch buổi tiếp theo.

---

## 1. Cấu trúc Thư mục

- `CLAUDE.md` / `AGENTS.md` / `GEMINI.md`: Điểm vào tự động cho các AI Agent.
- `.claude/skills/managing-workouts/`: Skill chuẩn Anthropic (gồm `SKILL.md`, `reference/schemas.md`, `scripts/status.mjs`, `scripts/validate_plan.mjs`).
- `context/profile.md` & `context/program.md`: Hồ sơ thể trạng, mục tiêu và khung giáo án dài hạn.
- `plans/<id>.json`: Lịch tập từng buổi do Agent tạo (điện thoại chỉ đọc).
- `logs/<id>.json`: Kết quả tập thực tế từ điện thoại gửi về (Agent chỉ đọc).
- `app/`: Giao diện Web App (PWA) mở trên điện thoại.

---

## 2. Thiết lập Đưa Lên Điện Thoại (Chỉ làm 1 lần — ~2 phút)

### Bước 1: Đẩy thư mục này lên một Private GitHub Repo
Tạo một kho **Private** mới trên GitHub (ví dụ `workout`), sau đó chạy trên máy Mac:

```bash
cd /Users/thai/workout
git remote add origin https://github.com/<username-cua-ban>/workout.git
git push -u origin main
```

### Bước 2: Lấy đường link mở trên điện thoại (Miễn phí, giữ kín dữ liệu)
1. Đăng nhập [Vercel](https://vercel.com) hoặc [Cloudflare Pages](https://pages.cloudflare.com) bằng GitHub.
2. Chọn **Add New Project** → chọn repo `workout`.
3. Ở mục **Root Directory**, chọn **`app`** (nhờ vậy chỉ phần vỏ giao diện rỗng trong `app/` được xuất bản thành trang web, còn toàn bộ `plans/`, `logs/`, `context/` nằm kín trong Private Repo).
4. Bấm **Deploy** → bạn nhận được đường link cố định (ví dụ `https://thai-workout.vercel.app`).

### Bước 3: Tạo mã GitHub Token an toàn (30 giây)
1. Vào GitHub → **Settings** → **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.
2. Đặt tên `workout-phone`, chọn thời hạn tùy ý.
3. Mục **Repository access**: chọn **Only select repositories** → chọn đúng kho `workout`.
4. Mục **Permissions → Repository permissions → Contents**: chọn **Read and write**.
5. Bấm **Generate token** và copy mã `github_pat_...`.

### Bước 4: Gắn ra Màn hình chính điện thoại như App thật
1. Mở đường link ở Bước 2 bằng **Safari** (iPhone) hoặc **Chrome** (Android).
2. Bấm nút **Chia sẻ (Share)** → **Thêm vào Màn hình chính (Add to Home Screen)**.
3. Mở icon **Workout** vừa hiện trên màn hình chính → bấm nút **⚙** → nhập `<username>/workout` và dán Token → **Kiểm tra & Lưu kết nối**.

---

## 3. Sử dụng Hàng Ngày

1. **Ở nhà (trên máy Mac):** Mở bất kỳ Agent nào (Claude Code, Antigravity, Cursor...) ngay tại `/Users/thai/workout` và nhắn yêu cầu lên lịch. Theo quy chuẩn trong `CLAUDE.md`, Agent sẽ tự kéo log mới nhất, phân tích mức tạ, kiểm tra file bằng `validate_plan.mjs` và `git push` lên GitHub.
2. **Ở phòng tập (trên điện thoại):** Mở icon **Workout** → xem bài hôm nay (bấm **Copy** cạnh tên bài để tìm YouTube nếu cần, bấm **Hướng dẫn** để xem kỹ thuật) → tích các hiệp hoàn thành, chỉnh số kg/rep, bấm **Ghi chú** nếu muốn dặn lại Agent → cuối buổi bấm **Lưu buổi tập lên GitHub**.
3. **Kiểm tra nhanh trên máy Mac (tùy chọn):**
   ```bash
   node .claude/skills/managing-workouts/scripts/status.mjs
   node --test tests/*.test.mjs
   ```
