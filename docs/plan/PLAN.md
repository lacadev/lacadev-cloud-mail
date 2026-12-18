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

## Phase 8 — Sửa lỗi Spam, nhãn và quy tắc lọc

Chủ dự án chốt (2026-12-16): làm hết các phần còn lại. Thứ tự: Phase 8 → 9 → 10, mỗi phase dừng chờ review
như các phase trước. Migration tiếp theo là `v3_7DB`, `v3_8DB`, `v3_9DB` (mỗi phase một bản).

### 8.1 Sửa 2 lỗi Spam còn mở từ Phase 3 (`email-service.js`, `markSpam`)
- Khi mở rộng theo hội thoại, **chỉ chuyển thư nhận** (`type` nhận) sang `spam`. Thư do chính user gửi giữ
  nguyên thư mục, vẫn hiện trong khung đọc hội thoại.
- `blockSender`: chỉ lấy người gửi từ thư nhận. Bỏ dự phòng `sourceRows = ownedRows` (2 chỗ, quanh dòng 1817
  và 1855). Không có thư nhận nào thì không chặn ai, và **không bao giờ chặn địa chỉ thuộc chính user**
  (so với bảng `account` của user đó).
- "Không phải spam" vẫn đưa cả hội thoại về `inbox` như hiện tại.
- Test: đánh spam hội thoại có thư gửi → thư gửi không đổi thư mục; spam + chặn trên thư gửi → không thêm
  dòng `user_block` nào; chặn không bao giờ chứa địa chỉ của chính user.

### 8.2 Nhãn (kiểu Gmail) — `v3_7DB`
- Bảng `label` (`label_id`, `user_id`, `name` ≤ 40 ký tự, `color` là khoá trong bảng màu cố định 8 màu, `sort`, `create_time`); `UNIQUE(user_id, name)`. Tối đa 50 nhãn mỗi user.
- Bảng nối `email_label` (`email_id`, `label_id`, `user_id`), `PRIMARY KEY(email_id, label_id)`, index theo
  `(user_id, label_id)`. Một thư có nhiều nhãn. Thư mục cố định (inbox/sent/spam/trash) giữ nguyên, nhãn là lớp
  thêm.
- API (`label-api.js` + `label-service.js` mới): danh sách kèm số thư chưa đọc, tạo, đổi tên/màu, xoá (xoá nhãn
  thì xoá dòng nối của chính nhãn đó, thư không bị xoá), gắn/bỏ nhãn cho nhiều thư (theo hội thoại thì áp cho
  cả hội thoại). **Mọi API kiểm `user_id`**: không gắn được nhãn của người khác, không gắn vào thư của người khác.
- Danh sách thư lọc theo nhãn (`labelId` trong query hiện có), kết hợp được với tìm kiếm và Thùng rác/Spam.
  Xoá vĩnh viễn thư (cron dọn Thùng rác) thì xoá luôn dòng `email_label` của thư đó.
- Bảng màu nhãn: thêm đúng 8 cặp token `--laca-label-<tên>` / `--laca-label-<tên>-bg` (xám, đỏ, cam, vàng,
  xanh lá, xanh ngọc, xanh dương, tím) vào `style.css`, có bản dark mode, chữ trên nền đạt tương phản 4.5:1.
  DB chỉ lưu tên khoá (`gray`, `red`...), không lưu mã màu.
- Giao diện:
  - Menu trái: mục "Nhãn" dưới các thư mục, mỗi nhãn một dòng (chấm màu + tên + số chưa đọc), nút `+` tạo nhãn,
    menu `⋯` của từng nhãn: đổi tên, đổi màu, xoá (hỏi xác nhận). Nhiều nhãn thì cuộn trong khu vực đó.
  - Dòng thư hiện tối đa 3 chip nhãn (màu nhạt, chữ nhỏ), quá thì `+n`. Khung đọc thư hiện đủ nhãn, bấm `×` để bỏ.
  - Thanh thao tác khi chọn nhiều thư và khung đọc thư: nút "Gắn nhãn" mở danh sách có ô tick + ô tìm + "Tạo
    nhãn mới".
  - Không dùng `el-tooltip` bọc trong trigger `el-dropdown` (lỗi menu không mở ở Phase 2); dùng `title`.

### 8.3 Quy tắc lọc cho từng user — `v3_7DB`
- Bảng `filter_rule` (`rule_id`, `user_id`, `name`, `enabled`, `sort`, `match_json`, `action_json`,
  `create_time`). Tối đa 30 quy tắc mỗi user.
- Điều kiện (`match_json`, tất cả điều kiện điền vào phải khớp — AND): người gửi chứa, người nhận chứa (to/cc),
  tiêu đề chứa, nội dung chứa, có đính kèm; áp cho địa chỉ nào của user (một hoặc tất cả). So sánh không phân
  biệt hoa thường, mỗi chuỗi ≤ 200 ký tự, **không dùng regex do user nhập** (tránh treo worker).
- Hành động (`action_json`): gắn nhãn (nhiều), đánh dấu đã đọc, gắn sao, chuyển vào Spam, chuyển vào Thùng rác,
  chuyển tiếp tới một địa chỉ, dừng xét các quy tắc sau.
- Chạy ở `mail-worker/src/email/email.js` **sau** khi lưu thư và sau bước chặn người gửi, theo `sort`. Lỗi của một
  quy tắc chỉ ghi log, không làm mất thư.
- Chuyển tiếp theo quy tắc: gửi qua đường gửi thư hiện có (như nút Chuyển tiếp), **kiểm quyền gửi của role và
  tính vào hạn mức gửi**; hết hạn mức thì bỏ qua và ghi log. Không chuyển tiếp thư đã bị đánh là Spam, không
  chuyển tiếp thư tự động (`Auto-Submitted`, `List-Id`, `Precedence: bulk`) để tránh vòng lặp. Ghi rõ trong
  `docs/deploy.md`: với Cloudflare Send Email, địa chỉ đích phải được xác minh trong Cloudflare.
- Giao diện: Cài đặt → khối "Quy tắc lọc": danh sách quy tắc (bật/tắt, kéo hoặc nút lên/xuống để đổi thứ tự,
  sửa, xoá), hộp thoại tạo/sửa chia 2 phần "Khi thư khớp" / "Thì làm", có nút "Thử với thư gần đây" hiện số thư
  trong 50 thư mới nhất khớp quy tắc (chỉ đếm, không áp). Khung đọc thư có mục "Lọc thư giống thế này" trong menu
  `⋯`, mở hộp thoại điền sẵn người gửi.
- Test: khớp/không khớp từng điều kiện; thứ tự và "dừng"; quyền sở hữu nhãn trong `action_json` (nhãn của user
  khác bị từ chối khi lưu); chuyển tiếp bị chặn khi role cấm gửi hoặc hết hạn mức; thư auto-submitted không bị
  chuyển tiếp.

## Phase 9 — Xuất thư và hạn mức dung lượng

### 9.1 Xuất thư `.eml` / mbox
- DB không lưu bản thư gốc, nên dựng lại MIME từ dữ liệu đang có (không cài package): `From`, `To`, `Cc`
  (không bao giờ ghi `Bcc` cho thư nhận), `Subject` (mã hoá RFC 2047 khi có ký tự ngoài ASCII), `Date`,
  `Message-ID`, `In-Reply-To`; `multipart/mixed` gồm `multipart/alternative` (text + html) và đính kèm (đọc từ
  R2/KV, base64 xuống dòng 76 ký tự); ảnh nhúng là `multipart/related` với `Content-ID`.
- API: `GET /email/export/eml?emailId=` (một thư) và `GET /email/export/mbox?folder=&labelId=` (một thư mục
  hoặc nhãn, tối đa 500 thư mỗi file, có tham số trang). Trả về dạng tải xuống, kiểm quyền sở hữu.
- mbox dùng định dạng mboxrd (dòng `From ` mở đầu, escape `>From `).
- Giao diện: khung đọc thư `⋯` → "Tải xuống (.eml)"; Cài đặt → khối "Dữ liệu" → "Xuất thư" chọn thư mục/nhãn,
  báo số file sẽ tải.
- Test: thư có tiếng Việt, có đính kèm, có ảnh nhúng dựng ra MIME mà `postal-mime` (đã có) đọc lại đúng tiêu đề,
  nội dung, số đính kèm; user khác không tải được.

### 9.2 Hạn mức dung lượng lưu trữ — `v3_8DB`
- Cột `role.storage_limit` (MB, `0` = không giới hạn, mặc định `0` để không đổi hành vi bản đang chạy) và
  `user.storage_used` (byte).
- Dung lượng = độ dài `content` + `text` của thư + `size` đính kèm của user, kể cả Thùng rác và Spam. Cập nhật
  `storage_used` khi nhận, gửi, xoá vĩnh viễn; cron hằng ngày (`0 16 * * *`) tính lại để sửa lệch.
- Vượt hạn mức: từ chối thư đến (`message.setReject` với câu i18n tiếng Anh), chặn gửi và báo lỗi i18n; vẫn đọc,
  xoá, xuất thư được. Từ 90% thì cảnh báo trên giao diện.
- Giao diện: thanh dung lượng ở cuối menu trái (dùng / tổng, đổi màu cảnh báo ở 90%); Role → ô "Dung lượng (MB)";
  Người dùng → cột dung lượng đã dùng.
- Test: vượt hạn mức thì thư đến bị từ chối và gửi bị chặn; xoá vĩnh viễn giảm `storage_used`; `0` là không giới hạn.

## Phase 10 — Thông báo đẩy và trình soạn thư tiếng Việt

### 10.1 Thông báo đẩy khi có thư mới (Web Push) — `v3_9DB`
- Không cài package. Backend tự làm bằng `crypto.subtle`: JWT VAPID (ES256) và mã hoá payload `aes128gcm`
  theo RFC 8291 (ECDH P-256 + HKDF). Viết riêng `mail-worker/src/utils/web-push.js`, có test với vector mẫu
  trong RFC 8291.
- Khoá VAPID là secret: `vapid_public_key`, `vapid_private_key`, `vapid_subject` (mailto). Chưa đặt thì tính năng
  tự ẩn. Ghi cách tạo khoá vào `docs/deploy.md` (lệnh `openssl` hoặc một đoạn Node dùng WebCrypto). Không đưa
  khoá vào code.
- Bảng `push_subscription` (`id`, `user_id`, `endpoint` UNIQUE, `p256dh`, `auth`, `ua`, `create_time`). API đăng
  ký/huỷ, kiểm `user_id`. Gửi thông báo trong `email.js` qua `ctx.waitUntil`, chỉ cho thư vào `inbox` (không cho
  Spam/Thùng rác, không cho thư bị quy tắc lọc đánh dấu đã đọc). Endpoint trả 404/410 thì xoá subscription đó.
- Payload chỉ có tên người gửi, tiêu đề (cắt 120 ký tự) và `emailId`; tuỳ chọn "Ẩn nội dung trong thông báo"
  thì chỉ ghi "Thư mới".
- Service worker: thêm `mail-vue/public/push-sw.js` (xử lý `push` và `notificationclick` mở đúng thư) và nạp qua
  `workbox.importScripts` trong `vite.config.js`. Giữ nguyên cấu hình workbox hiện có (không cache thêm gì).
- Giao diện: Cài đặt → "Thông báo": công tắc bật thông báo trên thiết bị này (xin quyền khi bật, báo rõ khi trình
  duyệt chặn), tuỳ chọn ẩn nội dung, nút "Gửi thử".
- Test: mã hoá khớp vector RFC 8291; JWT VAPID đúng header/claim; endpoint 410 bị xoá; user khác không huỷ được
  subscription của người khác.

### 10.2 Trình soạn thư tiếng Việt (TinyMCE)
- Không tải file từ ngoài: tạo `mail-vue/public/tinymce/langs/vi.js` bằng cách dịch các key của file
  `zh_CN.js` đang có (key là câu tiếng Anh), giữ đúng định dạng `tinymce.addI18n('vi', {...})`.
- `tiny-editor/index.vue`: map ngôn ngữ `vi` → `vi` (hiện chọn tiếng Việt thì rơi về tiếng Anh). Không đụng bộ lọc
  `PreInit` của 7.1.
- Nghiệm thu: chọn tiếng Việt thì menu, tooltip, hộp thoại link/bảng/HTML của trình soạn hiện tiếng Việt.

### Nghiệm thu chung cho Phase 8–10
- Key i18n đủ en/vi/zh ở frontend và worker, không dùng `@ { } | $` trong câu.
- `npx vitest run` pass toàn bộ (cả test cũ), `pnpm run build` thành công.
- Claude chụp ảnh khi review: 1280px và 375px, en và vi, sáng và tối; không cuộn ngang, 0 lỗi console.

---

## Phase 11 — Bảo mật tài khoản, tiện ích kiểu Gmail, giao diện đa thiết bị và webapp di động

Phase này gộp nhiều mảng, **làm một lượt** rồi mới báo review. Trong lúc làm, sau mỗi mục lớn (11.1 → 11.8) thêm một dòng ngắn vào cuối `docs/plan/STATUS.md` dạng `PHASE 11 PROGRESS: xong 11.x (tóm tắt)`, **không dừng chờ**. Xong hết mới ghi `## PHASE 11 READY FOR REVIEW`.

Mọi luật ở mục 0 vẫn áp dụng: không cài package, không xoá file, không commit, i18n đủ en/vi/zh, migration chạy lại được nhiều lần.

Migration của phase này: **`v3_10DB`** (một method, gọi sau `v3_9DB` trong `init()`). Thêm cột nào thì thêm luôn vào entity Drizzle.

### 11.1 Xác thực 2 lớp (TOTP) và mã khôi phục

**Backend**
- Tự viết TOTP chuẩn RFC 6238 bằng `crypto.subtle` (HMAC-SHA1, 6 số, chu kỳ 30 giây, chấp nhận lệch ±1 chu kỳ). Mã base32 tự viết. File gợi ý: `mail-worker/src/utils/totp.js`.
- Cột mới trên `user`: `totp_secret` (TEXT, mã hoá AES-GCM bằng khoá dẫn xuất từ `jwt_secret` qua HKDF; không lưu bản rõ), `totp_enabled` (INTEGER 0/1), `totp_last_step` (INTEGER, chặn dùng lại cùng một mã), `recovery_codes` (TEXT JSON, mỗi mã lưu dạng hash SHA-256, dùng xong thì xoá khỏi danh sách).
- API (đều cần đăng nhập, trừ bước xác minh khi login):
  - `POST /my/2fa/setup`: tạo secret tạm (lưu KV 10 phút), trả `secret` base32 và `otpauthUrl` (`otpauth://totp/<tên site>:<email>?secret=...&issuer=<tên site>`).
  - `POST /my/2fa/enable {code, password}`: kiểm mật khẩu + mã, bật 2FA, trả về **10 mã khôi phục** (8 ký tự, chỉ hiện một lần).
  - `POST /my/2fa/disable {password, code}`: tắt 2FA, cần mật khẩu và mã TOTP hoặc mã khôi phục.
  - `POST /my/2fa/recovery-codes {password, code}`: tạo lại bộ mã mới (bộ cũ mất hiệu lực).
- **Luồng đăng nhập:** đúng mật khẩu mà user có 2FA thì **không** trả token, mà trả `{ require2fa: true, ticket }` (ticket ngẫu nhiên lưu KV 5 phút, gắn userId). `POST /login/2fa {ticket, code}` nhận mã TOTP hoặc mã khôi phục, đúng thì cấp token như login bình thường. Sai quá 5 lần/ticket hoặc 10 lần/15 phút/user thì khoá tạm, dùng bảng `rate_limit` đang có.
- Đăng nhập OAuth (nếu có) cũng phải qua bước 2FA khi user đã bật.
- Admin: trong trang **Người dùng** có thao tác "Tắt xác thực 2 lớp" cho user khác (cần quyền quản lý user), ghi vào nhật ký (11.4).

**Frontend**
- Trang **Cài đặt** thêm thẻ **Bảo mật** gồm: Đổi mật khẩu (đã có thì chuyển vào đây), Xác thực 2 lớp, Phiên đăng nhập (11.2).
- Bật 2FA: hộp thoại 3 bước — (1) hiện mã bí mật dạng nhóm 4 ký tự có nút sao chép và nút **"Mở bằng ứng dụng xác thực"** (link `otpauth://`, trên điện thoại mở thẳng Google Authenticator/Authy...); (2) nhập mã 6 số để xác nhận; (3) hiện 10 mã khôi phục, có nút Sao chép và Tải xuống `.txt`, phải tick "Tôi đã lưu" mới đóng được.
- **Không có mã QR** vì cần package (xem "Cần duyệt" bên dưới). Nếu chủ dự án duyệt package QR thì thêm QR ở bước (1).
- Trang đăng nhập: khi nhận `require2fa`, chuyển sang ô nhập 6 số (`inputmode="numeric"`, `autocomplete="one-time-code"`), có link "Dùng mã khôi phục".

### 11.2 Phiên đăng nhập và đổi mật khẩu

- KV `auth-uid:<userId>` hiện lưu `tokens` là mảng chuỗi. Đổi phần tử thành object `{ token, createTime, lastActive, ua, ip, country }` (`country` lấy từ `c.req.raw.cf?.country`). **Phải đọc được cả dữ liệu cũ dạng chuỗi** (coi như phiên không rõ thiết bị), không bắt mọi người đăng nhập lại khi nâng cấp. Sửa mọi chỗ đang dùng `authInfo.tokens.includes(token)` / `findIndex`.
- `lastActive` chỉ ghi lại KV khi đã cách lần trước ≥ 10 phút (tránh ghi KV mỗi request).
- Giới hạn 10 phiên giữ nguyên (bỏ phiên cũ nhất).
- API: `GET /my/sessions` (đánh dấu phiên hiện tại; **không trả token đầy đủ**, chỉ trả id rút gọn là hash), `DELETE /my/sessions/:id`, `POST /my/sessions/revoke-others`.
- Đổi mật khẩu: bắt buộc nhập mật khẩu hiện tại; xong thì huỷ mọi phiên khác, giữ phiên hiện tại. Admin đặt lại mật khẩu cho user thì huỷ hết phiên của user đó.
- Giao diện (thẻ Bảo mật): danh sách phiên với tên trình duyệt + hệ điều hành (tự phân tích UA, không dùng package), quốc gia, IP, "Hoạt động lần cuối"; nút "Đăng xuất" từng phiên và "Đăng xuất khỏi mọi thiết bị khác".

### 11.3 Cảnh báo đăng nhập lạ và nhật ký hoạt động

- **Cảnh báo:** khi đăng nhập thành công từ tổ hợp (trình duyệt + hệ điều hành + quốc gia) chưa gặp trong 90 ngày (lưu danh sách rút gọn trong KV theo user), thì: gửi thông báo đẩy tới các thiết bị khác của user (dùng `push-service`, nội dung "Có đăng nhập mới từ <thiết bị>, <quốc gia>"), và hiện banner trong thẻ Bảo mật cho tới khi user bấm "Đúng là tôi". Không gửi email.
- **Nhật ký:** bảng mới `audit_log` (`log_id`, `user_id` người bị tác động, `actor_id` người làm, `action`, `target`, `detail` JSON ngắn, `ip`, `ua`, `create_time`; index theo `create_time` và `user_id`).
  - Ghi các sự kiện: đăng nhập thành công/thất bại, bật/tắt 2FA, dùng mã khôi phục, đổi mật khẩu, huỷ phiên, xoá vĩnh viễn thư, xuất mbox, admin sửa user/vai trò/quyền/cài đặt hệ thống, admin tắt 2FA hoặc đặt lại mật khẩu cho user.
  - **Không** ghi nội dung thư, mật khẩu, mã TOTP hay token vào `detail`.
  - Cron hằng ngày xoá log cũ hơn 90 ngày (theo lô, như `purgeExpiredTrash`).
  - Trang admin mới **Nhật ký** (quyền mới `audit:view`, chỉ admin mặc định có): lọc theo user, loại hành động, khoảng ngày; phân trang; trên điện thoại hiển thị dạng thẻ.
  - User thường xem được nhật ký của chính mình (chỉ các sự kiện bảo mật) trong thẻ Bảo mật.

### 11.4 Soạn thư: hoàn tác gửi, nháp trên server, danh bạ, mẫu trả lời nhanh

**Hoàn tác gửi**
- Cài đặt cá nhân "Thời gian hoàn tác gửi": Tắt / 5 / 10 / 20 / 30 giây (mặc định 10).
- Khi gửi: server lưu thư theo đúng đường "hẹn giờ" đang có với `send_at = now + N giây` và đánh dấu là gửi có hoàn tác; rồi `ctx.waitUntil` chờ N giây và gọi **cùng bước claim nguyên tử** mà `processScheduledEmails` đang dùng để gửi. Cron 5 phút là đường dự phòng nếu worker bị dừng giữa chừng. **Không được gửi trùng.**
- Frontend hiện toast "Đã gửi · **Hoàn tác**" đếm ngược. Bấm Hoàn tác → `POST /email/cancel-scheduled` (đang có) → mở lại khung soạn với đầy đủ người nhận, nội dung, đính kèm.
- Thư hoàn tác-gửi không hiện trong mục **Đã hẹn giờ**.

**Nháp lưu trên server**
- Bảng mới `draft` (`draft_id`, `user_id`, `account_id`, `to_json`, `cc_json`, `bcc_json`, `subject`, `content`, `reply_email_id`, `forward_email_id`, `attachments_json`, `create_time`, `update_time`).
- Đính kèm của nháp lưu R2 dưới tiền tố riêng `draft-att/<userId>/...` (**không** nằm dưới `attachments/` để bước dọn file mồ côi không xoá nhầm); xoá nháp hoặc gửi đi thì dọn file của nháp. Tính vào dung lượng user.
- Tự lưu khi đang soạn (debounce 2 giây và khi đóng khung soạn), hiện "Đã lưu lúc HH:mm" / "Đang lưu…" / "Lưu thất bại, thử lại".
- Mục **Nháp** đọc từ server, mở trên máy khác vẫn thấy. Hai máy cùng sửa một nháp: lưu sau thắng, máy kia thấy cảnh báo "Nháp đã được sửa ở nơi khác" khi lưu.
- **Chuyển nháp cũ:** lần đầu mở app sau nâng cấp, đẩy các nháp đang nằm trong IndexedDB (`mail-vue/src/db/db.js`) lên server; chỉ xoá bản local sau khi server xác nhận.
- Gửi thư thành công thì xoá nháp tương ứng.

**Danh bạ**
- Bảng mới `contact` (`contact_id`, `user_id`, `email`, `name`, `note`, `use_count`, `last_used`, `create_time`; unique `(user_id, email)`).
- Gửi thư thì tự thêm/cập nhật người nhận vào danh bạ (`use_count`, `last_used`); có cài đặt tắt tự thêm.
- Trang **Danh bạ** (menu trái): tìm kiếm, thêm, sửa, xoá, chọn nhiều; nhập/xuất **CSV** (cột `name,email,note`) và xuất **vCard** (`.vcf`). Giới hạn 5.000 liên hệ/user.
- Ô người nhận khi soạn: gõ 1 ký tự là gợi ý từ danh bạ (ưu tiên `use_count`, `last_used`), điều hướng được bằng phím ↑ ↓ Enter, trên điện thoại chạm để chọn. Thay hộp thoại "Liên hệ gần đây" hiện tại bằng bộ chọn từ danh bạ. Chuyển "Liên hệ gần đây" đang lưu ở trình duyệt vào danh bạ một lần.

**Mẫu trả lời nhanh**
- Bảng mới `reply_template` (`template_id`, `user_id`, `name`, `content`, `sort`, `create_time`, `update_time`). Tối đa 50 mẫu/user, mỗi mẫu ≤ 100 KB, lọc HTML ở server bằng cùng bộ lọc của chữ ký.
- Quản lý trong Cài đặt (thêm/sửa/xoá/sắp xếp), soạn bằng trình soạn đang dùng cho chữ ký.
- Khung soạn thư có nút **Mẫu** trên thanh công cụ: chọn mẫu thì chèn vào vị trí con trỏ (không thay cả nội dung).

### 11.5 Hộp thư: lưu trữ, tạm ẩn, phím tắt

**Lưu trữ (Archive)**
- Thêm thư mục `archive` (dùng cột `folder` sẵn có). Menu trái thêm **Lưu trữ**.
- Thao tác Lưu trữ ở dòng thư, khung đọc và thao tác hàng loạt; áp dụng cả hội thoại như Spam/Xoá. Có "Chuyển vào Hộp thư" để đưa lại.
- Thư mới thuộc một hội thoại đã lưu trữ vẫn vào Hộp thư như bình thường.
- Tìm kiếm có bao gồm Lưu trữ. Quy tắc lọc thêm hành động "Bỏ qua Hộp thư (lưu trữ)". Thông báo đẩy không gửi cho thư bị quy tắc lưu trữ.
- Xuất mbox chọn được thư mục Lưu trữ.

**Tạm ẩn (Snooze)**
- Cột mới `email.snooze_until` (INTEGER ms, NULL = không tạm ẩn) và `email.snooze_returned_at`.
- Chọn: Chiều nay (18:00), Tối nay (20:00), Ngày mai (08:00), Cuối tuần (Thứ Bảy 08:00), Tuần sau (Thứ Hai 08:00), hoặc chọn ngày giờ. Giờ tính theo múi giờ của trình duyệt, lưu UTC.
- Thư đang tạm ẩn không hiện ở Hộp thư; có mục **Tạm ẩn** ở menu trái, hiện giờ quay lại.
- Cron 5 phút: thư đến hạn thì xoá `snooze_until`, đặt `snooze_returned_at = now`, đánh dấu chưa đọc, gửi thông báo đẩy.
- Vì danh sách đang phân trang theo `email_id`, **không đổi thứ tự sắp xếp**. Thay vào đó Hộp thư hiện nhóm **"Nhắc lại"** ở đầu trang 1 (tối đa 50 thư, có `snooze_returned_at` trong 7 ngày và chưa xử lý), thư đó không lặp lại trong danh sách bên dưới. Đọc, lưu trữ hoặc xoá thì thư rời nhóm.

**Phím tắt** (chỉ trên máy có bàn phím; tắt khi con trỏ đang ở ô nhập hoặc trình soạn)
- `c` soạn thư, `/` tìm kiếm, `j`/`k` thư sau/trước, `Enter` hoặc `o` mở, `u` quay lại danh sách, `r` trả lời, `a` trả lời tất cả, `f` chuyển tiếp, `e` lưu trữ, `#` xoá, `!` spam, `s` gắn sao, `x` chọn, `Shift+i` / `Shift+u` đánh dấu đã đọc/chưa đọc, `b` tạm ẩn, `l` gắn nhãn, `?` mở bảng phím tắt.
- Cài đặt bật/tắt phím tắt (mặc định bật). Bảng phím tắt là dialog liệt kê theo nhóm, đủ 3 ngôn ngữ.

### 11.6 Giao diện đa thiết bị (PC, laptop, tablet, mobile)

**Mốc màn hình** — gom các `@media` đang rải rác (767, 991, 1024, 640, 440, 540, 480, 500, 560, 1620, 1023...) về 4 mốc dùng chung, khai báo một chỗ trong `style.css` (comment rõ):
- Mobile `< 768px`, Tablet `768–1023px`, Laptop `1024–1439px`, PC `≥ 1440px`.

**Yêu cầu theo thiết bị**
- **Mobile:** menu trái thành ngăn kéo trượt; danh sách → bấm vào → trang đọc thư (có nút quay lại, vuốt từ mép trái để quay lại nếu làm được không cần package); khung soạn thư toàn màn hình; mọi dialog `≤ 767px` toàn màn hình hoặc bottom sheet; bảng (Người dùng, Vai trò, Mã mời, Nhật ký, Danh bạ) chuyển thành danh sách thẻ; thanh công cụ khung đọc gom nút phụ vào menu ⋯ để không tràn.
- **Tablet:** dọc như mobile nhưng thoáng hơn; ngang dùng menu trái thu gọn (chỉ icon, có tooltip).
- **Laptop/PC:** menu đầy đủ; nội dung có độ rộng tối đa hợp lý để dòng thư không quá dài trên màn 1920px+.
- **Chạm:** `@media (pointer: coarse)` vùng chạm tối thiểu 44×44px; thao tác đang chỉ hiện khi hover (sao, xoá trên dòng thư...) phải có cách khác trên cảm ứng (chọn dòng rồi dùng thanh thao tác, hoặc nhấn giữ để chọn).
- **iOS:** ô nhập cỡ chữ ≥ 16px để Safari không tự phóng to; dùng `100dvh` thay `100vh`; chừa `env(safe-area-inset-*)` cho tai thỏ và thanh home khi chạy dạng app.
- **Làm mới:** chế độ app không có nút tải lại của trình duyệt, nên danh sách thư phải có kéo-xuống-để-làm-mới trên cảm ứng (tự viết, không package) và nút làm mới hiện rõ.
- Xoay ngang điện thoại không vỡ bố cục.

**Làm đẹp, gọn**
- Thống nhất thanh công cụ, khoảng cách, cỡ chữ giữa các trang; trạng thái rỗng (Hộp thư trống, chưa có nhãn, chưa có danh bạ...) có icon + một câu + nút hành động chính; danh sách thư dùng khung chờ (skeleton) khi tải thay vì spinner giữa màn; số thư chưa đọc trên menu.
- Dark mode đồng bộ ở mọi màn mới (Bảo mật, Danh bạ, Nhật ký, Tạm ẩn, Lưu trữ, dialog 2FA).
- Giữ đúng phong cách mục 0 (zinc đơn sắc, phẳng, viền 1px, không gradient).

**Nghiệm thu giao diện:** mỗi màn chính (đăng nhập, Hộp thư, đọc thư, soạn thư, Cài đặt các thẻ, Danh bạ, Nhật ký, Người dùng, Vai trò, Cài đặt hệ thống) **không cuộn ngang và không chữ bị cắt** ở các bề rộng **360, 390, 768, 820, 1024, 1280, 1440, 1920**, cả sáng và tối, cả en và vi; 0 lỗi console. Ghi lại vào STATUS.md đã kiểm những bề rộng nào.

### 11.7 Webapp trên điện thoại (PWA) và thông báo trên điện thoại

**Cài được như app**
- Manifest (`vite.config.js` → `VitePWA.manifest`): `id: '/'`, `start_url: '/inbox'`, `scope: '/'`, `display: 'standalone'`, `orientation: 'any'`, `background_color`/`theme_color` lấy theo token sáng, `description`, `lang`, `categories: ['productivity']`, `shortcuts` (Soạn thư → `/inbox?compose=1`, Hộp thư → `/inbox`).
- Icon: hiện chỉ có `mail-pwa.png` 192px. Tạo bộ icon mới đơn sắc theo phong cách dự án: nguồn SVG `mail-vue/public/icons/icon.svg`, xuất PNG **192, 512, 512 maskable** (chừa vùng an toàn 80%) và **apple-touch-icon 180**. Chuyển SVG sang PNG bằng công cụ có sẵn trên máy (`sips`/`qlmanage` của macOS hoặc Chrome headless), **không cài package**. Giữ `mail-pwa.png` cũ (không xoá).
- `index.html`: `apple-touch-icon`, `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style` (`default`), `apple-mobile-web-app-title`, `mobile-web-app-capable`, `viewport` thêm `viewport-fit=cover`; `theme-color` theo sáng/tối (đã có script, giữ đồng bộ).
- Service worker: thêm trang **offline** tối giản (một file HTML tĩnh trong `public/`, đủ 3 ngôn ngữ theo `navigator.language`, nút "Thử lại") làm fallback khi mất mạng; **không** cache API hay nội dung thư. Có phiên bản mới thì hiện thông báo "Đã có bản cập nhật · Tải lại" thay vì tự reload giữa lúc đang soạn.
- **Nút "Cài ứng dụng":**
  - Chrome/Edge (Android, PC): bắt `beforeinstallprompt`, hiện nút trong Cài đặt và một banner nhỏ có thể tắt (tắt rồi thì 30 ngày sau mới hiện lại).
  - iPhone/iPad Safari (không có `beforeinstallprompt`): hiện hướng dẫn có hình icon: **Chia sẻ → Thêm vào Màn hình chính**.
  - Đang chạy dạng app (`display-mode: standalone` hoặc `navigator.standalone`) thì ẩn mọi lời mời cài.

**Thông báo trên điện thoại**
- Android (Chrome, Edge, Samsung Internet): bật được cả trong trình duyệt lẫn khi đã cài.
- iPhone/iPad: chỉ iOS/iPadOS **16.4 trở lên** và **chỉ khi đã cài ra Màn hình chính**. Thẻ **Thông báo** phải nhận ra trường hợp này: nếu là iOS mà chưa cài, thay nút bật bằng hướng dẫn cài; nếu iOS < 16.4 thì nói rõ không hỗ trợ.
- Xin quyền thông báo chỉ khi user bấm nút (yêu cầu của iOS), không tự hỏi lúc mở app.
- Bấm thông báo: nếu app đang mở thì focus cửa sổ đó và chuyển tới thư; chưa mở thì mở app tại thư (giữ cách đã làm ở Phase 10).
- **Huy hiệu số thư chưa đọc** trên icon app: `navigator.setAppBadge(n)` / `clearAppBadge()` ở nơi hỗ trợ; cập nhật khi tải danh sách và khi nhận push (trong service worker).
- Thông báo có `tag` theo hội thoại để nhiều thư cùng hội thoại không chồng nhiều thông báo.

### 11.8 Tài liệu, sửa lỗi nhỏ còn tồn và test

**Tài liệu** (`README.md` và `docs/deploy.md`, viết tiếng Việt như README hiện tại)
- **DKIM/DMARC/SPF** để thư không vào Spam: bản ghi cần thêm khi dùng Resend (link <https://resend.com/domains>) và khi dùng Cloudflare; bản ghi DMARC gợi ý bắt đầu `p=none` rồi nâng dần; cách kiểm bằng "Show original" của Gmail.
- **Sao lưu và khôi phục D1:** `npx wrangler d1 time-travel info cloud-mail-db`, `npx wrangler d1 time-travel restore cloud-mail-db --timestamp=...` (link tài liệu <https://developers.cloudflare.com/d1/reference/time-travel/>), và `npx wrangler d1 export` để tải bản sao lưu về máy; khuyến nghị xuất mbox định kỳ.
- Hướng dẫn **cài app trên điện thoại** (Android, iPhone) và bật thông báo; ghi rõ giới hạn iOS 16.4+.
- Hướng dẫn bật 2FA và việc admin tắt 2FA cho user bị mất điện thoại.
- Bảng migration thêm `v3_10DB`.

**Sửa lỗi còn tồn**
- Lưu đính kèm có tên tiếng Việt làm wrangler cảnh báo header ngoài ASCII (ghi chú ở Phase 9): đặt `Content-Disposition` theo RFC 5987 (`filename*=UTF-8''...` kèm `filename` ASCII dự phòng) ở mọi chỗ ghi/đọc R2.

**Test (Vitest, `mail-worker/test/phase11-*.spec.js`)**
- TOTP: đúng vector mẫu RFC 6238 (SHA1), chấp nhận ±1 chu kỳ, từ chối dùng lại cùng mã, mã khôi phục dùng một lần.
- Login có 2FA không cấp token trước bước 2; ticket hết hạn/sai quá số lần bị khoá.
- Phiên: dữ liệu KV cũ dạng chuỗi vẫn đăng nhập được; huỷ phiên khác; đổi mật khẩu huỷ phiên khác.
- Nhật ký: các sự kiện chính được ghi, không chứa mật khẩu/mã/token; user thường không xem được log của người khác.
- Hoàn tác gửi: huỷ trước hạn thì không gửi; không huỷ thì gửi đúng một lần kể cả khi cron chạy trùng lúc.
- Nháp: lưu/đọc/xoá, user khác không đọc được; đính kèm nháp không bị bước dọn file mồ côi xoá.
- Danh bạ: unique theo user, nhập CSV, giới hạn số lượng, cô lập giữa user.
- Lưu trữ, tạm ẩn (cron trả thư về, nhóm "Nhắc lại"), mẫu trả lời (lọc HTML, giới hạn).

### Cần duyệt
- **Mã QR cho 2FA:** cần một package tạo QR (gợi ý `uqr` — MIT, không phụ thuộc, rất nhỏ). Plan mặc định **không** cài; dùng mã bí mật + link `otpauth://`. Chủ dự án duyệt thì mới cài và thêm QR.

### Việc chủ dự án phải tự làm sau phase này
- Chạy `POST /api/init` (migration `v3_10DB`) ở máy và trên bản thật.
- Thử thật trên điện thoại: cài app (Android + iPhone), bật thông báo, gửi một thư tới mình để kiểm thông báo và huy hiệu.

### Tiêu chí nghiệm thu Claude Code sẽ kiểm
1. Build và toàn bộ Vitest pass; `/api/init` chạy 2 lần liên tiếp không lỗi.
2. Bật 2FA bằng mã tính từ secret, đăng xuất, đăng nhập lại phải qua bước mã; mã khôi phục dùng được đúng một lần; admin tắt 2FA cho user được và có log.
3. Danh sách phiên đúng, huỷ phiên làm token đó hết hiệu lực ngay; token cũ dạng chuỗi trong KV vẫn chạy.
4. Gửi có hoàn tác: bấm Hoàn tác trong hạn thì người nhận không nhận gì và khung soạn mở lại đủ nội dung; không bấm thì nhận đúng 1 thư.
5. Nháp soạn ở trình duyệt A hiện ở trình duyệt B; nháp cũ trong IndexedDB được chuyển lên.
6. Danh bạ tự thêm khi gửi, gợi ý khi gõ, nhập/xuất CSV, xuất vCard mở được.
7. Lưu trữ / tạm ẩn / nhóm "Nhắc lại" / phím tắt chạy đúng như mô tả.
8. Chụp các màn chính ở 8 bề rộng × sáng/tối × en/vi: không cuộn ngang, không chữ bị cắt, 0 lỗi console; giả lập iPhone, iPad, Android bằng Playwright.
9. Chrome báo trang **cài được** (không có lỗi installability), manifest có đủ icon 192/512/maskable; iOS có đủ meta và apple-touch-icon; trang offline hiện khi mất mạng.
10. Thẻ Thông báo hiển thị đúng hướng dẫn cho iOS chưa cài / iOS cũ.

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
