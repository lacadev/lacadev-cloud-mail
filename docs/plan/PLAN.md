# Kế hoạch phát triển Cloud Mail — giai đoạn 2

Người thực hiện: **Antigravity** (code). Người review: **Claude Code**. Người duyệt cuối: chủ dự án.

Làm **từng phase một, theo thứ tự**. Xong một phase thì dừng lại, ghi vào `docs/plan/STATUS.md` (mẫu ở cuối file này) và chờ review. Chỉ sang phase sau khi `docs/plan/REVIEW.md` ghi phase đó là `APPROVED`.

---

## 0. Luật bắt buộc (đọc trước khi code)

### Phạm vi và an toàn
- Chỉ sửa trong `mail-vue/src`, `mail-worker/src`, `mail-worker/test`, `docs/`. Không sửa tay `mail-worker/dist` (đó là output của build frontend).
- **Không xoá file hay thư mục** (`rm`, `unlink`, `git clean`...). File không còn dùng thì ghi vào STATUS.md để chủ dự án tự xoá.
- **Không cài, gỡ hay nâng cấp package.** Cần thư viện mới thì dừng lại và ghi vào STATUS.md mục "Cần duyệt". Mọi thứ trong plan này đều làm được bằng code tự viết (`crypto.subtle`, SQL của D1).
- **Không `git commit`, `push`, `reset`, `checkout --`, `stash drop`, không đổi branch.** Commit do chủ dự án duyệt.
- **Không chạy `pnpm test` trong `mail-worker`:** script đó là `wrangler deploy`, nó deploy thật. Chạy test bằng `npx vitest run`.
- Không đưa secret thật vào code, file `.toml` hay tài liệu.

### Migration DB
- Theo đúng kiểu đang có trong `mail-worker/src/init/init.js`: mỗi phiên bản là một method (`v3_2DB`, `v3_3DB`...), gọi trong `init()` theo thứ tự, `ALTER TABLE ... ADD COLUMN` bọc trong `try/catch`, `CREATE ... IF NOT EXISTS`.
- Migration phải chạy lại nhiều lần mà không lỗi và không đổi kết quả.
- Không `DROP`, không `DELETE` hay `UPDATE` hàng loạt dữ liệu người dùng trong migration. Nếu buộc phải backfill thì chỉ ghi vào cột mới.
- Cột mới thì thêm luôn vào entity Drizzle tương ứng trong `mail-worker/src/entity/`.

### Câu chữ và đa ngôn ngữ
- Mọi câu người dùng nhìn thấy (nhãn, nút, placeholder, `title`, `aria-label`, thông báo) đều đi qua i18n. Không viết câu trần trong template hay JS, không viết `if (lang === 'vi')`.
- Frontend: thêm key vào **cả ba** file `mail-vue/src/i18n/en.js`, `vi.js`, `zh.js`.
- Backend: thêm key vào **cả ba** file `mail-worker/src/i18n/en.js`, `vi.js`, `zh.js`, dùng `t('key')`.
- **vue-i18n coi `@ { } | $` là cú pháp.** Câu nào cần ký tự `@` thì viết `{'@'}`. Lỗi này từng làm trắng trang Cài đặt hệ thống.
- Tiếng Anh là ngôn ngữ mặc định. Câu tiếng Việt viết tự nhiên và ngắn, như trong `vi.js` hiện có.

### Giao diện
- Dùng token trong `mail-vue/src/style.css` (`--laca-*` và biến `--el-*` của Element Plus). Không đặt mã màu mới. Phong cách đơn sắc zinc, phẳng, viền 1px, bo 4–6px, không gradient, không bóng (trừ lớp nổi như dropdown và dialog).
- Dùng component Element Plus sẵn có, không tự dựng lại button, input hay dialog.
- Nút chỉ có icon thì bắt buộc có `el-tooltip` và `aria-label`, cả hai lấy từ i18n.
- Mỗi màn phải ổn ở 1280px và 375px (không cuộn ngang), ở cả chế độ sáng lẫn tối.

### Kiểm tra trước khi báo xong một phase
1. `cd mail-vue && pnpm run build`: phải build thành công.
2. Kiểm cú pháp file backend đã sửa: `cd mail-worker && node_modules/.pnpm/esbuild@0.17.19/node_modules/esbuild/bin/esbuild <file> --log-level=error > /dev/null`.
3. `cd mail-worker && npx vitest run` nếu phase có test.
4. Chạy thử bằng `pnpm dev` ở cả hai thư mục (worker ở 8787, vite ở 3001), làm đúng các tiêu chí nghiệm thu của phase. **Tắt dev server khi xong.**
5. Ghi output thật của các lệnh trên vào STATUS.md. Lỗi thì ghi nguyên văn, không giấu.

---

## Phase 1 — Bảo mật (làm trước tiên)

### 1.1 Đưa `jwt_secret` ra khỏi `wrangler.toml`
- **Hiện trạng:** `mail-worker/wrangler.toml` mục `[vars]` có `jwt_secret` thật, và file này đã vào git.
- **Việc làm:**
  - Xoá dòng `jwt_secret` khỏi `[vars]` trong `wrangler.toml`. Giữ `keep_vars = true`.
  - Thay bằng comment: `# jwt_secret: set with "wrangler secret put jwt_secret"`.
  - **Không động vào** `wrangler-dev.toml`: khoá ở đó là khoá dev, dùng cho local.
  - Thêm mục "Secrets" vào README (hoặc tạo `docs/deploy.md`), hướng dẫn `wrangler secret put jwt_secret` và `wrangler secret put resend_webhook_secret` (dùng ở 1.3).
  - Ghi vào STATUS.md, mục "Việc chủ dự án phải tự làm": tạo khoá mới bằng `openssl rand -base64 48`, rồi `wrangler secret put jwt_secret`. Khoá cũ đã lộ trong lịch sử git nên phải thay. Đổi khoá thì mọi người dùng bị đăng xuất.
- **Nghiệm thu:** không còn chuỗi secret nào trong file `.toml` ngoài `wrangler-dev.toml`. Worker dev vẫn đăng nhập được.

### 1.2 Endpoint `/api/init/:secret`
- **Hiện trạng:** `init-api.js` và `init.js` so sánh secret nằm ngay trên URL GET, nên secret lọt vào log và lịch sử trình duyệt.
- **Việc làm:** nhận thêm `POST /api/init` với header `x-init-secret`. Vẫn giữ GET cũ để không phá cách đang dùng, nhưng mỗi lần gọi GET thì `console.warn` báo cách này sắp bỏ. So sánh secret theo thời gian hằng (tự viết hàm so sánh từng byte).
- **Nghiệm thu:** `curl -X POST -H "x-init-secret: <dev secret>" http://127.0.0.1:8787/api/init` trả về `success`, sai secret thì bị từ chối.

### 1.3 Link xem mail của Telegram phải hết hạn và đúng mục đích
- **Hiện trạng:** `telegram-service.js` gọi `jwtUtils.generateToken(c, { emailId })` không truyền `exp`, nên link xem mail sống mãi.
- **Việc làm:**
  - Tạo token kèm `purpose: 'tg-email'` và `exp` là 7 ngày.
  - `getEmailContent` chỉ nhận token có `purpose === 'tg-email'` và chưa hết hạn. Kiểm tra `jwtUtils.verifyToken` có xét `exp` hay chưa; chưa thì bổ sung.
  - Trong `security/security.js`, token đăng nhập phải từ chối mọi token có `purpose`, để token Telegram không dùng làm token đăng nhập được.
- **Nghiệm thu:** test vitest cho bốn trường hợp: token còn hạn thì đọc được; token hết hạn bị từ chối; token đăng nhập không mở được link Telegram; token Telegram không gọi được API cần đăng nhập.

### 1.4 Kiểm chữ ký webhook của Resend
- **Hiện trạng:** `POST /api/webhooks` (`resend-api.js`) nằm trong danh sách bỏ qua xác thực và tin mọi body gửi tới, nên ai cũng giả được trạng thái gửi.
- **Việc làm** (Resend ký theo chuẩn Svix):
  - Đọc **body thô** (`await c.req.text()`) trước khi parse JSON.
  - Header: `svix-id`, `svix-timestamp`, `svix-signature` (dạng `v1,<base64> v1,<base64>`).
  - Secret lấy ở `c.env.resend_webhook_secret` (dạng `whsec_<base64>`). Bỏ tiền tố `whsec_`, rồi base64-decode ra khoá.
  - Chữ ký đúng là `base64(HMAC_SHA256(key, "${svix-id}.${svix-timestamp}.${rawBody}"))`. Khớp với bất kỳ chữ ký `v1` nào là hợp lệ, so sánh theo thời gian hằng.
  - Timestamp lệch quá 5 phút thì từ chối.
  - Chưa cấu hình secret thì trả 401 và `console.warn`. Thêm key i18n backend nếu cần trả câu cho người dùng.
  - Đặt logic trong `utils/webhook-verify.js` để test được.
- **Nghiệm thu:** test vitest gồm chữ ký đúng, chữ ký sai, timestamp cũ và thiếu header.

### 1.5 Giới hạn số lần thử
- **Việc làm:** viết `utils/rate-limit.js` dùng KV, key theo IP (`cf-connecting-ip`) và theo email.
  - Đăng nhập sai: quá 10 lần trong 15 phút theo IP, hoặc quá 5 lần trong 15 phút theo email, thì trả HTTP 429 kèm câu i18n `tooManyAttempts`. Đăng nhập đúng thì xoá bộ đếm theo email.
  - Đăng ký: quá 5 lần mỗi giờ theo IP.
  - Gửi thư: quá 30 lần trong 10 phút theo user. Đây là giới hạn chống spam, độc lập với hạn mức theo role đang có.
  - Các ngưỡng đặt thành hằng số ở đầu file.
- **Nghiệm thu:** test vitest cho bộ đếm. Chạy thử 11 lần đăng nhập sai liên tiếp thì lần thứ 11 nhận 429.

---

## Phase 2 — Làm lại UI/UX cho gọn, đẹp, dễ dùng

Giữ nguyên bố cục tổng (menu trái, header, nội dung). Chỉ sửa những chỗ dưới đây. Chụp ảnh **trước và sau** từng màn ở 1280px và 375px, cả sáng lẫn tối, lưu vào `docs/plan/shots/phase2/`.

### 2.1 Trang Cài đặt cá nhân (`views/setting/index.vue`)
- **Hiện trạng:** cột nhãn quá hẹp nên "Tên người dùng" và "Mật khẩu" xuống 2–3 dòng. Các mục trải trơn, không chia khối. Nút "Xoá" tài khoản màu đen, nặng ngang nút thường.
- **Làm:**
  - Chia thành các card giống trang Cài đặt hệ thống: **Hồ sơ**, **Tuỳ chọn** (ngôn ngữ, và sau này chữ ký, chế độ hội thoại), **Vùng nguy hiểm**.
  - Nội dung rộng tối đa 720px, căn trái.
  - Mỗi dòng gồm nhãn (rộng 180px, `white-space: nowrap`) và giá trị. Ở 375px thì nhãn nằm trên, giá trị nằm dưới.
  - Nút xoá tài khoản dùng `type="danger" plain` và nằm trong card "Vùng nguy hiểm" có viền `--el-color-danger-light-5`.

### 2.2 Nút Soạn thư
- **Hiện trạng:** nút bút tròn màu đen đặt cạnh tên trang trên header, nhìn không ra là nút soạn thư.
- **Làm:**
  - Desktop (≥ 992px): đặt nút **Soạn thư** to, rộng hết menu, ở đầu menu trái, dưới logo. Dùng `el-button type="primary"`, kèm icon bút và chữ.
  - Mobile: nút tròn nổi (FAB) 56px ở góc dưới phải, có `aria-label`.
  - Bỏ nút bút trên header ở cả hai kích thước.

### 2.3 Nút chỉ có icon
- Thêm `el-tooltip` và `aria-label` (lấy từ i18n) cho mọi nút chỉ có icon: thêm, làm mới, sắp xếp, xoá, dọn, chế độ tối, thông báo, mở menu, các icon trong khung đọc thư.
- Vùng bấm tối thiểu 32×32px trên desktop, 40×40px trên mobile.

### 2.4 Danh sách thư (`components/email-scroll/index.vue`)
- **Thư chưa đọc:** tên người gửi và tiêu đề đậm 600, kèm chấm màu nhấn bên trái. **Thư đã đọc:** chữ thường, màu `--el-text-color-regular`.
- **Rê chuột vào dòng (desktop):** ở chỗ đang hiện thời gian, thay bằng các nút nhanh: gắn sao, đánh dấu đã đọc/chưa đọc, xoá. Mỗi nút có tooltip.
- **Checkbox:** chỉ hiện khi rê chuột, hoặc khi đã chọn ít nhất một thư. Mobile thì nhấn giữ để bắt đầu chọn.
- Đang tải thì hiện skeleton 6 dòng, không dùng spinner giữa màn.

### 2.5 Cột tài khoản email (bên trái hộp thư)
- **Hiện trạng:** thẻ tài khoản có bóng, icon emoji màu vàng và xanh.
- **Làm:** thẻ phẳng, viền 1px. Đổi icon sang icon nét (Iconify, đang dùng sẵn trong dự án), màu `--el-text-color-secondary`. Tài khoản đang chọn có viền trái 2px màu `--laca-accent` và nền `--el-fill-color-light`.

### 2.6 Nút thao tác trong bảng (Người dùng, Vai trò, Mã mời)
- **Hiện trạng:** mỗi dòng có nút "Thao tác" đặc màu đen, nhìn nặng.
- **Làm:** thay bằng nút icon `⋯` (ghost, có tooltip), bấm vào mở đúng dropdown đang có.

### 2.7 Trang Cài đặt hệ thống (`views/sys-setting/index.vue`)
- **Hiện trạng:** rất nhiều nút icon đặc màu đen (bánh răng, bút, danh sách, dấu cộng).
- **Làm:** đổi sang nút `size="small"` dạng mặc định (viền, nền trắng) hoặc dạng text. Màu nhấn chỉ dùng cho nút Lưu trong dialog.

### 2.8 Trạng thái rỗng
- Gom về một component `components/empty-state/index.vue` gồm icon nét, một câu chính và một câu phụ (tuỳ chọn). Dùng cho hộp thư rỗng, kết quả tìm kiếm rỗng, bảng rỗng.

### 2.9 Mobile 375px
- Rà mọi route, không trang nào được cuộn ngang. Bảng rộng thì cuộn ngang **bên trong khung bảng**, không để cả trang cuộn.

**Nghiệm thu Phase 2:** đủ ảnh trước/sau. Không cuộn ngang ở 375px. Mọi nút icon có tooltip. Không còn nút đặc màu đen trong bảng hay trong trang cài đặt hệ thống, trừ nút chính.

---

## Phase 3 — Tính năng hộp thư cốt lõi

### 3.1 Chọn nhiều thư, đánh dấu chưa đọc
- **Backend:** thêm endpoint thao tác hàng loạt cho danh sách `emailIds`, gồm đánh dấu đã đọc, đánh dấu chưa đọc, gắn hoặc bỏ sao, xoá. Mọi thao tác phải lọc `userId` của người đang đăng nhập. Xem ý nghĩa giá trị của cột `unread` trong `const/entity-const.js` trước khi viết.
- **Frontend:** chọn từ 1 thư trở lên thì thanh công cụ đổi thành "Đã chọn N", kèm các nút thao tác. Có nút chọn tất cả trong trang và nút bỏ chọn.
- **Nghiệm thu:** user A không đổi được thư của user B, kể cả khi truyền id thư của B (có test).

### 3.2 Thùng rác
- Thư bị xoá hiện đã được đánh `is_del = 1` (xoá mềm).
- Thêm mục **Thùng rác** vào menu, liệt kê thư đã xoá của user. Trong đó có thể **Khôi phục** hoặc **Xoá vĩnh viễn**. Xoá vĩnh viễn thì xoá dòng thư, dòng đính kèm và object trên R2 hoặc KV.
- Cron hằng ngày (`0 16 * * *` trong `index.js`): xoá vĩnh viễn thư đã nằm trong thùng rác quá 30 ngày. Để tính 30 ngày cần thêm cột `del_time`, ghi lúc xoá. Thư đã xoá từ trước khi có cột này thì bỏ qua, không đụng tới.
- **Nghiệm thu:** xoá rồi khôi phục được. Xoá vĩnh viễn thì file R2 cũng mất. Có test cho truy vấn cron.

### 3.3 Thư mục Spam
- Thêm cột `email.folder TEXT NOT NULL DEFAULT 'inbox'`.
- Thêm cài đặt hệ thống "Thư bị chặn", có hai lựa chọn: **Từ chối** (mặc định, giữ cách làm hiện tại) và **Đưa vào Spam**.
- Thêm bảng `user_block (id, user_id, pattern, create_time)`. Mỗi user tự chặn được một địa chỉ hoặc một tên miền.
- Thêm nút **Báo spam** (chuyển thư vào spam và hỏi có chặn người gửi không) và nút **Không phải spam**.
- Hộp thư đến chỉ hiện thư có `folder = 'inbox'`. Thêm mục Spam vào menu.
- **Nghiệm thu:** gửi nội bộ từ một người bị chặn thì thư vào Spam, không vào Hộp thư đến.

### 3.4 Tìm kiếm toàn văn
- Tạo bảng ảo FTS5 `email_fts(subject, text, send_email, name, content='email', content_rowid='email_id')`, kèm trigger insert, update, delete. Backfill trong migration (`INSERT INTO email_fts(email_fts) VALUES('rebuild')`).
- Endpoint `GET /email/search?q=&accountId=&cursor=`, lọc theo `user_id` và chỉ lấy thư chưa xoá. Câu tìm của người dùng phải được escape cho cú pháp FTS: bọc mỗi từ trong ngoặc kép, rồi thêm `*` để tìm theo tiền tố.
- Nếu tạo FTS lỗi thì quay về `LIKE`.
- **Frontend:** ô tìm kiếm trên đầu danh sách thư, chờ 300ms sau khi gõ mới tìm, tô đậm từ khớp. Không có kết quả thì hiện empty state.
- **Nghiệm thu:** tìm được thư theo một từ trong nội dung. Không tìm ra thư của user khác. Gõ ký tự đặc biệt (`"`, `*`, `-`, `NEAR`) không làm lỗi.

### 3.5 Gom thư theo hội thoại
- Thêm cột `thread_id INTEGER`. Khi lưu thư, cả nhận lẫn gửi: nếu `in_reply_to` hoặc `relation` khớp `message_id` của một thư cùng user thì lấy `thread_id` của thư đó; không thì `thread_id = email_id`. Backfill cho thư cũ chỉ ghi vào cột mới.
- Danh sách thư hiện thư mới nhất của mỗi hội thoại, kèm số thư trong hội thoại.
- Khung đọc thư hiện cả hội thoại: các thư cũ thu gọn, thư mới nhất mở sẵn.
- Thêm công tắc **Chế độ hội thoại** trong Cài đặt cá nhân, mặc định bật, lưu theo user.
- **Nghiệm thu:** A gửi, B trả lời, A trả lời lại thì cả ba thư nằm chung một hội thoại ở cả hai phía.

---

## Phase 4 — Tiện ích khi soạn thư

### 4.1 Chữ ký
- Thêm cột `account.signature TEXT`. Soạn chữ ký trong Cài đặt cá nhân, mỗi địa chỉ một chữ ký.
- Tự chèn chữ ký khi soạn thư mới, trả lời hoặc chuyển tiếp, đặt **phía trên** phần trích thư gốc. Đổi địa chỉ gửi thì đổi chữ ký theo.

### 4.2 Tự trả lời khi vắng mặt
- Cài đặt theo user: bật/tắt, tiêu đề, nội dung, ngày bắt đầu, ngày kết thúc.
- Khi nhận thư trong khoảng thời gian đó thì gửi trả lời tự động, mỗi người gửi tối đa một lần trong 4 ngày (đánh dấu bằng key KV).
- **Không** trả lời thư có header `Auto-Submitted` khác `no`, có `List-Id`, có `Precedence: bulk/list/junk`, hoặc gửi từ địa chỉ dạng `noreply`/`no-reply`/`mailer-daemon`.
- Thư tự trả lời không trừ vào hạn mức gửi của user.

### 4.3 Hẹn giờ gửi
- Thêm cột `send_at` và trạng thái mới "đã hẹn giờ". Mở menu cạnh nút Gửi để chọn giờ.
- Thêm cron `*/5 * * * *` vào `wrangler.toml` (giữ nguyên hai cron đang có) để gửi các thư đã đến giờ. Gói Cloudflare miễn phí giới hạn số cron, nên ghi rõ việc này vào STATUS.md.
- Thêm mục **Đã hẹn giờ** vào menu, có thể huỷ hẹn trước giờ gửi.

---

## Phase 5 — Vận hành và test

- **5.1 Dọn file đính kèm mồ côi:** cron hằng ngày xoá object trên R2/KV không còn dòng `attachments` nào trỏ tới. Trước khi xoá thật, chạy chế độ dry-run để log danh sách.
- **5.2 Test backend:** thay file mẫu `mail-worker/test/index.spec.js` bằng test thật, dùng `@cloudflare/vitest-pool-workers` (đã có trong `devDependencies`). Tối thiểu gồm: `normalizeAddressList`, gửi thư có cc/bcc (bản của người nhận Bcc không lộ danh sách Bcc), chuyển tiếp thư không phải của mình bị chặn, các test của Phase 1 và Phase 3.
- **5.3 Tài liệu:** cập nhật `docs/deploy.md` với secret, cron và các bước chạy `init` sau khi nâng cấp.

---

## Phase 6 — Chữ ký kiểu Gmail

Nâng cấp chữ ký của 4.1 (chữ trơn, mỗi địa chỉ một chữ ký) thành: **mỗi user có nhiều chữ ký có
tên, soạn có định dạng, chọn chữ ký mặc định riêng cho từng địa chỉ email, đổi chữ ký ngay trong
khung soạn thư.** Chủ dự án đã chốt: bản Gmail đầy đủ, chữ ký thuộc user, mặc định đặt theo từng địa chỉ.

### 6.1 Dữ liệu và migration (`init.js`, migration mới `v3_5DB`, idempotent như các bản trước)
- Bảng mới `signature`: `signature_id` PK, `user_id`, `name` (≤ 50 ký tự), `content` (HTML),
  `sort`, `create_time`, `update_time`. Index theo `user_id`.
- Thêm cột vào `account`: `sig_new_id INTEGER DEFAULT 0`, `sig_reply_id INTEGER DEFAULT 0`
  (0 = không chữ ký).
- Chuyển dữ liệu cũ: mỗi `account` có `signature` khác rỗng thì tạo một dòng `signature` cho chủ
  account (tên = địa chỉ email, nội dung = chữ trơn đã escape HTML, xuống dòng → `<br>`), rồi đặt
  `sig_new_id` và `sig_reply_id` trỏ tới nó. Chạy lại không tạo trùng. **Không xoá** cột
  `account.signature`.
- Giới hạn: tối đa 20 chữ ký mỗi user; `content` tối đa 200 KB (ảnh logo nhúng dạng base64 nằm
  trong đó).

### 6.2 API (worker)
- `GET /signature/list` → chữ ký của user hiện tại, sắp theo `sort`.
- `POST /signature/add` `{name, content}`, `PUT /signature/set` `{signatureId, name, content}`,
  `DELETE /signature/delete` `{signatureId}`. Xoá thì các account đang trỏ tới nó về 0.
- `PUT /account/setSignatureDefaults` `{accountId, sigNewId, sigReplyId}`.
- **Kiểm quyền sở hữu ở mọi API:** chỉ thao tác chữ ký của chính mình, chỉ đặt mặc định cho account
  của mình và chỉ trỏ tới chữ ký của mình (user B không đọc, sửa, xoá hay dùng được chữ ký của A).
- Lọc phía server trước khi lưu: bỏ `<script>`, `<iframe>`, `<object>`, `<embed>`, `<form>`, mọi
  thuộc tính `on*`, URL `javascript:`/`vbscript:`, chỉ cho `data:image/*` ở `src` của `<img>`.
  Không cài thêm package cho worker; viết hàm lọc trong `utils/` kèm test.
- `GET /account/list` (hoặc API đang nạp account) trả thêm `sigNewId`, `sigReplyId`.
- Bỏ dùng `PUT /account/setSignature` ở frontend; giữ route cũ để không vỡ client cũ.

### 6.3 Cài đặt → Chữ ký (`views/setting/index.vue`)
- Bố cục như Gmail: cột trái là danh sách tên chữ ký + nút "Tạo chữ ký mới"; cột phải là trình soạn
  thảo chữ ký đang chọn. Màn 375px: xếp chồng, danh sách ở trên.
- Trình soạn thảo dùng lại `components/tiny-editor` với toolbar gọn: đậm, nghiêng, màu chữ, cỡ chữ,
  link, ảnh, căn lề. Ảnh chèn vào lưu base64 trong `content` (khi gửi, `att-service` đã đổi ảnh
  base64 sang `cid:`).
- Đổi tên, xoá (có hộp xác nhận), nút Lưu. Báo lỗi khi vượt 200 KB hoặc 20 chữ ký.
- Bên dưới: khối **"Chữ ký mặc định"**, mỗi địa chỉ email của user một dòng gồm 2 ô chọn:
  "Thư mới" và "Trả lời/chuyển tiếp" (giá trị: Không có chữ ký, hoặc tên một chữ ký).
- Xem trước chữ ký luôn đi qua `utils/sanitize-email.js` (DOMPurify).

### 6.4 Khung soạn thư (`layout/write/index.vue`)
- Soạn thư mới: chèn chữ ký `sigNewId` của địa chỉ gửi. Trả lời/chuyển tiếp: chèn `sigReplyId`,
  đặt **phía trên** phần trích thư gốc.
- Nút chữ ký (icon bút) ở thanh dưới khung soạn, mở menu: danh sách chữ ký, "Không có chữ ký",
  "Quản lý chữ ký" (mở Cài đặt). Chọn thì thay khối chữ ký hiện có, không chèn thêm khối thứ hai.
- Đổi địa chỉ gửi: đổi sang chữ ký mặc định của địa chỉ mới, trừ khi user đã tự chọn chữ ký khác
  trong thư này.
- Bỏ dòng `--` bắt buộc ở `buildSignatureHtml`; khối chữ ký vẫn bọc
  `<div class="laca-signature" data-signature="1">` để tìm và thay.
- Nội dung chữ ký chèn vào editor phải qua DOMPurify trước.

### 6.5 Câu chữ, test, nghiệm thu
- Mọi chữ mới có key ở cả `en.js`, `vi.js`, `zh.js` (frontend và worker). Không dùng `@ { } | $`
  trong câu i18n.
- Test worker: migration chuyển chữ ký cũ (và chạy lại không trùng); quyền sở hữu ở cả 5 API; giới
  hạn 20 chữ ký và 200 KB; hàm lọc HTML (script, `onerror`, `javascript:`, `data:text/html` bị bỏ,
  `data:image/png` giữ); xoá chữ ký thì account về 0.
- Nghiệm thu UI (Claude chụp ảnh khi review): 1280px và 375px, en và vi, dark mode; tạo 2 chữ ký có
  logo; đặt mặc định khác nhau cho thư mới và trả lời; soạn thư mới, trả lời, đổi địa chỉ gửi, đổi
  chữ ký từ menu; thư gửi nội bộ hiển thị đúng logo ở người nhận.

---

## Phase 7 — Nâng cấp chữ ký

Chủ dự án chốt (2026-12-16): sửa thanh ngăn bị mất khi dán chữ ký từ Gmail, thêm **trình tạo chữ ký theo
mẫu**, **dán/sửa mã HTML** và **sửa bảng** ngay trong trình soạn chữ ký.

### 7.1 Thanh ngăn dọc bị mất khi dán từ Gmail — ĐÃ XONG (Claude làm), Antigravity không làm lại
- Nguyên nhân: Chrome copy chữ ký Gmail thành `border-color: initial #333333 initial initial;
  border-style: initial solid initial initial`. Từ khoá `initial` không được đứng chung giá trị khác nên
  trình duyệt bỏ cả khai báo, mất viền phải 3px (thanh ngăn) của ô logo.
- Đã sửa bằng `fixCssWideKeywords` (thay từ khoá bằng giá trị mặc định của thuộc tính) ở 3 chỗ:
  `mail-vue/src/utils/css-fix.js` dùng trong `tiny-editor` (bộ lọc `parser` thuộc tính `style`, chạy cả
  khi dán lẫn `setContent`) và `sanitizeSignatureHtml` phía client; `mail-worker/src/utils/sanitize-html.js`
  trong `sanitizeStyle` phía server. Test ở cuối `test/phase6-signature.spec.js`.
- Việc của Antigravity: KHÔNG xoá/đổi tên các hàm này; khi thêm plugin `code`/`table` (7.2, 7.3) giữ nguyên
  bộ lọc `PreInit` trong `tiny-editor`, và HTML dán qua hộp HTML cũng phải đi qua nó.

### 7.2 Dán / sửa mã HTML
- Thêm plugin `code` vào toolbar gọn của trình soạn chữ ký (`tiny-editor` khi `compact`), nút "HTML".
- Nội dung từ hộp HTML đi qua đúng đường như khi gõ: lưu thì qua `sanitizeSignatureHtml`, xem trước qua
  DOMPurify. Không nới bộ lọc.

### 7.3 Sửa bảng trong trình soạn chữ ký
- Thêm plugin `table` vào chế độ `compact`, toolbar thêm nút bảng (chèn bảng, thuộc tính bảng/ô: độ rộng,
  viền, màu nền, padding, căn dọc). Tắt `table_resize_bars` nếu làm vỡ bố cục khi kéo.
- Toolbar gọn vẫn xuống dòng trên 375px (`toolbar_mode: 'wrap'`).

### 7.4 Trình tạo chữ ký theo mẫu
- Nút **"Tạo từ mẫu"** cạnh "Tạo chữ ký" ở Cài đặt → Chữ ký, mở hộp thoại 2 cột: trái là form, phải là xem
  trước trực tiếp (qua DOMPurify). Màn 375px: xếp chồng, xem trước ở dưới.
- Trường: họ tên, chức danh, công ty, số điện thoại, website, email, địa chỉ; ảnh đại diện hoặc logo (tải lên,
  thu nhỏ phía trình duyệt về tối đa 160px cạnh dài, nén PNG/JPEG để cả chữ ký dưới 200 KB); link mạng xã hội:
  Facebook, Instagram, YouTube, LinkedIn, X, TikTok, GitHub (để trống thì không hiện); màu nhấn; cỡ chữ
  (nhỏ/vừa).
- 3 bố cục:
  A. Logo trái, **thanh ngăn dọc** màu nhấn, thông tin phải (giống ảnh Gmail của chủ dự án).
  B. Xếp dọc: tên + chức danh, đường kẻ ngang màu nhấn, liên hệ, icon mạng xã hội.
  C. Gọn một khối nhỏ: tên | chức danh | sđt | web trên 2 dòng.
- HTML sinh ra phải chạy được trên Gmail/Outlook: **chỉ dùng `<table>` lồng nhau, style inline, độ rộng
  bằng thuộc tính `width`**; không class, không `<style>`, không flex/grid, không SVG. Thanh ngăn dựng bằng
  ô riêng `width="1"` có cả `border-left` lẫn `bgcolor` để client nào cũng hiện.
- Icon mạng xã hội: vẽ từ path SVG (lấy từ Simple Icons, giấy phép CC0, ghi nguồn trong comment) ra PNG
  24px bằng `<canvas>` khi sinh chữ ký, nhúng base64 (khi gửi `att-service` đã đổi sang `cid:`). Không cài
  package mới, không tải icon từ server ngoài.
- Lưu lại các trường để sửa sau: thêm cột `signature.template_json TEXT` (migration `v3_6DB`, idempotent,
  giới hạn 20 KB, server chỉ nhận JSON đúng schema các trường trên). Mở chữ ký có `template_json` thì nút
  "Sửa bằng mẫu" mở lại hộp thoại đã điền sẵn; sửa tay HTML sau đó thì hỏi trước khi ghi đè.
- "Dùng mẫu này" → tạo chữ ký mới (hoặc cập nhật chữ ký đang sửa), áp dụng giới hạn 20 chữ ký / 200 KB.

### 7.5 Câu chữ, test, nghiệm thu
- Key i18n mới ở cả `en.js`, `vi.js`, `zh.js` (frontend và worker); không dùng `@ { } | $` trong câu.
- Test worker: test thanh ngăn của 7.1 vẫn pass; HTML của cả 3 bố cục đi qua
  bộ lọc giữ nguyên `border-left`, `bgcolor`, `width`, ảnh base64; `template_json` sai schema / quá 20 KB bị
  chặn; quyền sở hữu với `template_json` như các API chữ ký khác.
- Nghiệm thu UI (Claude chụp ảnh khi review): 1280px và 375px, en và vi, dark mode; tạo chữ ký từ cả 3 bố
  cục có logo + 3 icon mạng xã hội; sửa lại bằng mẫu; mở hộp HTML; sửa thuộc tính ô bảng; gửi thư nội bộ và
  xem đúng thanh ngăn, logo, icon ở người nhận.

---

## Chưa làm, cần chủ dự án quyết

- Gói ngôn ngữ tiếng Việt cho TinyMCE: phải tải file `vi.js` từ bên ngoài.
- Web Push (thông báo đẩy): cần khoá VAPID và mã hoá payload, khá nhiều code.
- Quy tắc lọc riêng theo user (tự gắn nhãn, tự chuyển tiếp), nhãn và thư mục tuỳ ý, xuất thư ra file `.eml`/mbox.
- Hạn mức dung lượng lưu trữ cho từng user.

---

## Cách phối hợp giữa Antigravity và Claude Code

1. Antigravity làm xong một phase thì **thêm một mục vào cuối** `docs/plan/STATUS.md` theo mẫu dưới, với dòng đầu chính xác là `## PHASE <n> READY FOR REVIEW`.
2. Claude Code đọc diff, chạy lại build và test, chạy app thật để chụp ảnh, rồi ghi kết quả vào `docs/plan/REVIEW.md`, dòng đầu là `## PHASE <n> APPROVED` hoặc `## PHASE <n> CHANGES REQUESTED`, kèm danh sách lỗi (file:dòng, lỗi gì, cách tái hiện).
3. Nếu bị yêu cầu sửa: Antigravity sửa, rồi thêm mục `## PHASE <n> READY FOR REVIEW (round 2)`.
4. Phase được `APPROVED` thì chủ dự án duyệt commit, rồi mới sang phase sau.
5. Antigravity không sửa `REVIEW.md`, Claude Code không sửa code trong lúc phase đang do Antigravity làm.

### Mẫu một mục trong STATUS.md

```
## PHASE 1 READY FOR REVIEW
Thời gian: 2026-12-16 10:30
Đã làm: 1.1, 1.2, 1.3, 1.4, 1.5
Chưa làm / lệch plan (lý do): ...
File đã sửa:
- mail-worker/src/...
File mới:
- ...
Migration mới: v3_2DB (thêm cột ...)
Key i18n mới: tooManyAttempts (en/vi/zh, frontend + backend)
Kiểm tra:
- pnpm run build: <output dòng cuối>
- vitest: <số test pass/fail>
- chạy thử: <đã làm gì, kết quả>
Cần duyệt: (package, quyết định...)
Việc chủ dự án phải tự làm: (vd: wrangler secret put ...)
```
