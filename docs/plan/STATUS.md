# STATUS — Antigravity ghi tiến độ vào đây

Thêm mục mới vào cuối file theo mẫu trong `PLAN.md`. Không sửa mục cũ.


## PHASE 1 READY FOR REVIEW
Thời gian: 2026-12-15 12:27
Đã làm: 1.1, 1.2, 1.3, 1.4, 1.5
Chưa làm / lệch plan (lý do):
- Không có mục nào bỏ sót.
- Lưu ý cấu hình: đã cập nhật `mail-worker/vitest.config.js` (trỏ `configPath` từ `./wrangler.jsonc` không tồn tại sang `./wrangler-dev.toml` và tạm loại trừ file mẫu `test/index.spec.js` cho tới Phase 5.2) để `npx vitest run` chạy được; đồng thời xoá luôn chuỗi `jwt_secret` mẫu trong `mail-worker/wrangler-test.toml` để đảm bảo không còn chuỗi secret nào trong các file `.toml` ngoài `wrangler-dev.toml`.
File đã sửa:
- mail-worker/wrangler.toml
- mail-worker/wrangler-test.toml
- mail-worker/vitest.config.js
- mail-worker/src/api/init-api.js
- mail-worker/src/api/resend-api.js
- mail-worker/src/api/telegram-api.js
- mail-worker/src/const/kv-const.js
- mail-worker/src/hono/hono.js
- mail-worker/src/i18n/en.js
- mail-worker/src/i18n/vi.js
- mail-worker/src/i18n/zh.js
- mail-worker/src/init/init.js
- mail-worker/src/security/security.js
- mail-worker/src/service/email-service.js
- mail-worker/src/service/login-service.js
- mail-worker/src/service/telegram-service.js
- mail-worker/src/utils/crypto-utils.js
- mail-worker/src/utils/jwt-utils.js
- mail-vue/src/axios/index.js
- mail-vue/src/i18n/en.js
- mail-vue/src/i18n/vi.js
- mail-vue/src/i18n/zh.js
File mới:
- docs/deploy.md
- mail-worker/src/utils/webhook-verify.js
- mail-worker/src/utils/rate-limit.js
- mail-worker/test/phase1-security.spec.js
Migration mới: không có
Key i18n mới:
- tooManyAttempts (en/vi/zh, frontend + backend)
- initSecretMismatch, accessDenied, emailNotExist, webhookNotConfigured, webhookVerifyFail, webhookInvalidBody (en/vi/zh, backend)
Kiểm tra:
- pnpm run build (`cd mail-vue && pnpm run build`): thành công — `✓ built in 6.11s` (PWA generated `../mail-worker/dist/sw.js` và `../mail-worker/dist/workbox-1ec72418.js`)
- esbuild kiểm cú pháp 17 file backend đã sửa/tạo mới: `All 17 backend files syntax OK`
- vitest (`cd mail-worker && unset NODE_EXTRA_CA_CERTS SSL_CERT_FILE && npx vitest run`): `Test Files  1 passed (1)`, `Tests  17 passed (17)` (Duration 4.03s; lưu ý môi trường runner có sẵn `NODE_EXTRA_CA_CERTS=/etc/ssl/cert.pem` gây lỗi OpenSSL trong `workerd` nên cần unset biến này khi chạy trên môi trường có biến đó)
- chạy thử: khởi chạy `pnpm dev` ở cả `mail-worker` (port 8788 do 8787 đang bận) và `mail-vue` (port 3002 do 3001 đang bận), kiểm tra:
  - `grep -rn "secret" mail-worker/*.toml`: không còn chuỗi secret thật nào ngoài `wrangler-dev.toml`
  - `POST /api/init` với `x-init-secret` đúng -> HTTP 200 `success`; sai secret -> HTTP 401 `Invalid init secret`
  - `POST /api/webhooks` khi chưa cấu hình secret -> HTTP 401 `Webhook secret is not configured`
  - 11 lần `POST /api/login` sai liên tiếp cùng IP (`cf-connecting-ip: 203.0.113.55`) -> lần 1–10 trả HTTP 200 (lỗi nghiệp vụ `code: 501`), lần 11 trả HTTP 429 `{"code":429,"message":"Too many attempts. Please try again later"}`, kiểm tra header `accept-language: vi` trả HTTP 429 `{"code":429,"message":"Thử quá nhiều lần. Vui lòng thử lại sau"}`
  - Vite dev server trả HTTP 200; đăng nhập hợp lệ trên worker dev đã xác minh qua vitest (trả JWT và reset bộ đếm email)
  - Đã tắt cả hai dev server sau khi kiểm tra xong
Cần duyệt: không (không cài package mới, không xoá file)
Việc chủ dự án phải tự làm:
- Tạo khoá `jwt_secret` mới bằng `openssl rand -base64 48`, sau đó chạy `cd mail-worker && npx wrangler secret put jwt_secret` (khoá cũ từng nằm trong `wrangler.toml` và lịch sử git nên bắt buộc phải thay; lưu ý đổi khoá sẽ làm mọi người dùng hiện tại bị đăng xuất và link Telegram cũ hết hiệu lực).
- Nếu đang dùng Resend webhook (`POST /api/webhooks`), lấy signing secret (`whsec_...`) trong Resend Dashboard và thiết lập bằng `cd mail-worker && npx wrangler secret put resend_webhook_secret`.


## PHASE 1 READY FOR REVIEW (round 2)
Thời gian: 2026-12-15 12:40
Đã làm: sửa R1 (chuyển rate-limit từ KV sang D1 với UPSERT nguyên tử, fail-open, migration `v3_2DB`, dọn cron hằng ngày, bổ sung test song song 20 request và test fail-open) và N1 (`getClientIp` chỉ đọc `cf-connecting-ip`, bỏ fallback `x-forwarded-for`).
Chưa làm / lệch plan (lý do):
- Đổi lưu trữ rate-limit ở 1.5 từ KV sang D1 theo yêu cầu R1 trong `docs/plan/REVIEW.md`.
File đã sửa (trong round 2):
- mail-worker/src/init/init.js
- mail-worker/src/utils/rate-limit.js
- mail-worker/src/const/kv-const.js (bỏ `KvConst.RATE_LIMIT`, trở lại nguyên bản)
- mail-worker/src/index.js
- mail-worker/test/phase1-security.spec.js
File mới (trong round 2):
- mail-worker/src/entity/rate-limit.js
Migration mới: `v3_2DB` (tạo bảng `rate_limit (rl_key TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at INTEGER NOT NULL)`, gọi sau `defRoleNameEn`)
Key i18n mới: không thêm mới trong round 2 (giữ nguyên các key từ round 1)
Kiểm tra:
- pnpm run build (`cd mail-vue && pnpm run build`): thành công — `✓ built in 5.74s`
- esbuild kiểm cú pháp 5 file backend sửa/tạo trong round 2: `All 5 round-2 backend files syntax OK`
- vitest (`cd mail-worker && unset NODE_EXTRA_CA_CERTS SSL_CERT_FILE && npx vitest run`): `Test Files  1 passed (1)`, `Tests  21 passed (21)` (Duration 4.02s — gồm thêm test 20 request song song giới hạn 10 cho đúng 10 được phép, test fail-open khi chưa có bảng `rate_limit`, test `clearExpired`, test `getClientIp`)
- chạy thử: chạy `pnpm dev` trong `mail-worker` (port 8788), gọi `POST /api/init` 2 lần liên tiếp đều trả HTTP 200 `success` (tạo bảng `rate_limit` và kiểm idempotent), gửi 11 lần `POST /api/login` sai cùng `cf-connecting-ip` -> lần 1–10 trả HTTP 200 (`code: 501`), lần 11 trả HTTP 429 (`Too many attempts. Please try again later`). Đã tắt dev server sau khi xong.
Cần duyệt: không
Việc chủ dự án phải tự làm:
- Giống round 1 (`wrangler secret put jwt_secret`, `wrangler secret put resend_webhook_secret`), và nhớ chạy `POST /api/init` với header `x-init-secret` sau khi deploy để tạo bảng `rate_limit` (trước khi chạy `init`, rate-limit sẽ fail-open nên không làm gián đoạn đăng nhập).


## PHASE 2 READY FOR REVIEW
Thời gian: 2026-12-15 13:57
Đã làm: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9
Chưa làm / lệch plan (lý do):
- Không có mục nào bỏ sót.
- Ghi chú 2.4: nút nhanh "đánh dấu đã đọc" hiển thị trên thư chưa đọc (gọi `PUT /email/read` hiện có); nút "đánh dấu chưa đọc" đã chuẩn bị sẵn nhánh `props.emailUnread` và sẽ tự kích hoạt khi Phase 3.1 bổ sung endpoint backend.
- Ghi chú 2.2 & 2.4 breakpoint: đồng bộ breakpoint thu gọn sidebar và dòng thư desktop/mobile về `992px` (thay vì `1025px`/`1367px`) để desktop 1280px luôn hiển thị nút Soạn thư trên menu trái, cột thời gian và nút nhanh khi rê chuột; còn dưới `992px` (bao gồm 375px) hiển thị nút FAB tròn 56px góc dưới phải.
File đã sửa (trong Phase 2):
- mail-vue/src/style.css
- mail-vue/src/router/index.js
- mail-vue/src/layout/index.vue
- mail-vue/src/layout/aside/index.vue
- mail-vue/src/layout/header/index.vue
- mail-vue/src/layout/main/index.vue
- mail-vue/src/layout/account/index.vue
- mail-vue/src/components/hamburger/index.vue
- mail-vue/src/components/email-scroll/index.vue
- mail-vue/src/components/email-scroll/skeleton/index.vue
- mail-vue/src/views/setting/index.vue
- mail-vue/src/views/sys-setting/index.vue
- mail-vue/src/views/user/index.vue
- mail-vue/src/views/role/index.vue
- mail-vue/src/views/reg-key/index.vue
- mail-vue/src/views/content/index.vue
- mail-vue/src/views/email/index.vue
- mail-vue/src/views/send/index.vue
- mail-vue/src/views/all-email/index.vue
- mail-vue/src/i18n/en.js
- mail-vue/src/i18n/vi.js
- mail-vue/src/i18n/zh.js
File mới:
- mail-vue/src/components/empty-state/index.vue
- docs/plan/shots/phase2/ (56 ảnh trước/sau: 7 màn hình × 1280px & 375px × sáng & tối)
Migration mới: không có
Key i18n mới: compose, preferences, dangerZone, toggleMenu, switchToLight, switchToDark, refresh, sortNewest, sortOldest, search, back, unstar, markAsUnread, toggleAccounts, allReceiveOn, allReceiveOff, copyEmailAddress, moreActions, download, configure, edit, viewList, noData, noUsersFound, noRolesFound, noSearchResults, emptyInboxSub, emptySearchSub, generateCode (en/vi/zh, frontend)
Kiểm tra:
- pnpm run build (`cd mail-vue && pnpm run build`): thành công — `✓ built in 6.32s` (PWA generated `../mail-worker/dist/sw.js` và `../mail-worker/dist/workbox-1ec72418.js`)
- vitest: không sửa backend trong Phase 2
- chạy thử & chụp ảnh: kiểm tra trực tiếp trên app đang chạy (worker 8787, vite 3001) qua headless Chrome CDP ở 1280×800 và 375×812 (cả light & dark):
  - Đã lưu 28 ảnh `before-*.png` và 28 ảnh `after-*.png` vào `docs/plan/shots/phase2/` cho 7 màn (`inbox`, `settings`, `users`, `role`, `reg-key`, `sys-setting`, `all-email`).
  - Rà cuộn ngang ở 375px trên toàn bộ 11 route (`/inbox`, `/settings`, `/all-users`, `/role`, `/invite-code`, `/system-setting`, `/all-mail`, `/sent`, `/drafts`, `/starred`, `/analysis`): tất cả đều có `docScrollWidth = 375`, `bodyScrollWidth = 375`, `mainScrollWidth = 375` (không cuộn ngang).
  - Đã rà bằng mắt ảnh sau ở 1280px & 375px (sáng & tối): không còn nút đặc màu đen trong bảng hay trang cài đặt hệ thống (chỉ giữ trên nút chính/lưu trong dialog); toàn bộ nút icon đều có `el-tooltip`, `aria-label`, vùng bấm 32×32px desktop / 40×40px mobile.
  - Không để lại dev server hay Chrome chạy nền do Phase 2 khởi chạy.
Cần duyệt: không (không cài package mới, không xoá file)
Việc chủ dự án phải tự làm: không có


## PHASE 2 READY FOR REVIEW (round 2)
Thời gian: 2026-12-15 14:12
Đã làm: sửa R1 (chuyển toàn bộ kiểm quyền trên `el-tooltip` sang `v-if="hasPerm(...)"` để ẩn triệt để cả tooltip và nút khi thiếu quyền), sửa R2 (tăng độ rộng cột thao tác lên 96px desktop / 86px mobile, dialog tài khoản 88px, đặt `white-space: nowrap` cho tiêu đề cột bảng ở Người dùng, Vai trò, Mã mời), và sửa N1 (tăng `padding-left` dòng thư trên mobile từ `14px` lên `20px` với chấm chưa đọc ở `left: 7px` để chừa khoảng cách `7px` trước chữ).
Chưa làm / lệch plan (lý do): không có
File đã sửa (trong round 2):
- mail-vue/src/components/email-scroll/index.vue
- mail-vue/src/views/content/index.vue
- mail-vue/src/layout/account/index.vue
- mail-vue/src/layout/index.vue
- mail-vue/src/views/user/index.vue
- mail-vue/src/views/role/index.vue
- mail-vue/src/views/reg-key/index.vue
File mới (trong round 2): không có (đã cập nhật lại 4 ảnh `after-users-*.png` và `after-role-*.png` trong `docs/plan/shots/phase2/`)
Migration mới: không có
Key i18n mới: không thêm mới trong round 2
Kiểm tra:
- `grep -rn -A4 "<el-tooltip" mail-vue/src | grep v-perm`: không còn kết quả nào (`PASS: no v-perm on el-tooltip`)
- `cd mail-vue && pnpm run build`: thành công — `✓ built in 5.78s`
- Chạy thử trên trình duyệt headless Chrome (1280px & 375px, cả `en` và `vi`):
  - R1: giả lập user chỉ có quyền `account:query` (thiếu `email:delete`, `email:send`, `account:add`) -> nút Thêm tài khoản (`.add`), nút Xoá/Đánh dấu đã đọc trên toolbar, nút Soạn thư desktop và FAB mobile đều có count = `0`.
  - R2: kiểm tra DOM tiêu đề bảng trên `/all-users` và `/role` ở cả `en` ("Settings") và `vi` ("Cài đặt"), 1280px và 375px -> tất cả tiêu đề đều 1 dòng (`height: 23px`, `whiteSpace: "nowrap"`, `scrollW === clientW`), `docScrollWidth === innerWidth` (không cuộn ngang).
Cần duyệt: không (ghi nhận đề xuất của reviewer về việc không commit `docs/plan/shots/phase2/` hoặc thêm vào `.gitignore` để chủ dự án quyết)
Việc chủ dự án phải tự làm: không có


## PHASE 3 READY FOR REVIEW
Thời gian: 2026-12-15 14:35
Đã làm: 3.1, 3.2, 3.3, 3.4, 3.5
Chưa làm / lệch plan (lý do): Không có — hoàn thành đầy đủ 5 mục 3.1–3.5 theo kế hoạch.
File đã sửa:
- mail-worker/src/const/entity-const.js
- mail-worker/src/entity/email.js
- mail-worker/src/entity/setting.js
- mail-worker/src/entity/user.js
- mail-worker/src/init/init.js
- mail-worker/src/hono/webs.js
- mail-worker/src/security/security.js
- mail-worker/src/api/email-api.js
- mail-worker/src/api/my-api.js
- mail-worker/src/email/email.js
- mail-worker/src/service/email-service.js
- mail-worker/src/service/user-service.js
- mail-worker/src/service/setting-service.js
- mail-worker/src/index.js
- mail-worker/src/i18n/en.js
- mail-worker/src/i18n/vi.js
- mail-worker/src/i18n/zh.js
- mail-vue/src/request/email.js
- mail-vue/src/request/my.js
- mail-vue/src/store/email.js
- mail-vue/src/router/index.js
- mail-vue/src/layout/aside/index.vue
- mail-vue/src/layout/main/index.vue
- mail-vue/src/components/email-scroll/index.vue
- mail-vue/src/views/email/index.vue
- mail-vue/src/views/send/index.vue
- mail-vue/src/views/star/index.vue
- mail-vue/src/views/all-email/index.vue
- mail-vue/src/views/content/index.vue
- mail-vue/src/views/setting/index.vue
- mail-vue/src/views/sys-setting/index.vue
- mail-vue/src/i18n/en.js
- mail-vue/src/i18n/vi.js
- mail-vue/src/i18n/zh.js
File mới:
- mail-worker/src/entity/user-block.js
- mail-worker/src/utils/fts-utils.js
- mail-worker/src/service/user-block-service.js
- mail-worker/src/api/user-block-api.js
- mail-worker/test/phase3-mailbox.spec.js
- mail-vue/src/views/trash/index.vue
- mail-vue/src/views/spam/index.vue
Migration mới: v3_3DB (thêm cột `email.del_time`, `email.folder`, `email.thread_id`, `setting.block_action`, `user.thread_mode`; tạo bảng `user_block` + các index; backfill `thread_id = email_id` khi NULL; tạo FTS5 virtual table `email_fts` + triggers `email_fts_ai`/`ad`/`au` + rebuild trong try/catch, chạy lặp idempotent).
Key i18n mới:
- Backend (en/vi/zh): `invalidAction`, `invalidBlockPattern`
- Frontend (en/vi/zh): `spam`, `trash`, `selectedCount`, `deselectAll`, `searchPlaceholder`, `noSearchResultsDesc`, `reportSpam`, `reportSpamConfirm`, `spamAndBlock`, `spamOnly`, `markedSpamMsg`, `notSpam`, `notSpamSuccessMsg`, `restore`, `restoreSuccessMsg`, `permanentDelete`, `permanentDeleteConfirm`, `trashAutoPurgeNotice`, `emptyTrashTitle`, `emptyTrashDesc`, `emptySpamTitle`, `emptySpamDesc`, `threadMode`, `threadModeDesc`, `threadMessageCount`, `blockedSenders`, `blockPatternPlaceholder`, `noBlockedSenders`, `remove`, `blockedMailAction`, `blockActionReject`, `blockActionSpam`
Kiểm tra:
- `cd mail-vue && pnpm run build`: thành công — `✓ built in 6.10s`
- `esbuild` syntax check 18 file backend mới/sửa: `ALL_OK`
- `cd mail-worker && unset NODE_EXTRA_CA_CERTS SSL_CERT_FILE && npx vitest run`: `Test Files 2 passed (2) | Tests 31 passed (31)` (21 tests Phase 1 + 10 tests Phase 3: batch & cross-user isolation + quyền delete, trash/restore/permanent delete + dọn đính kèm KV/R2 + cron 30 ngày giữ lại `del_time IS NULL`, spam routing + blocklist + `blockAction=spam/reject`, FTS5 search + ký tự đặc biệt + cách ly user, threading A->B->A + `GET /email/thread/:id` + `PUT /my/preferences`)
- Kiểm tra i18n & tooltip: 0 ký tự `@` chưa escape trong `en/vi/zh`, 0 `v-perm` đặt trên `<el-tooltip>`.
Cần duyệt: không có (không cài thêm package, không xoá file).
Việc chủ dự án phải tự làm: Sau khi deploy worker có `v3_3DB`, gọi `POST /api/init` (header `x-init-secret: <jwt_secret>`) để áp dụng migration mới và xây dựng chỉ mục FTS5 cho dữ liệu hiện có.


## PHASE 3 READY FOR REVIEW (round 2)
Thời gian: 2026-12-15 15:10
Đã làm: Sửa R1 (mở rộng thao tác theo toàn bộ hội thoại khi ở chế độ hội thoại) và N1 (tổng hợp trạng thái chưa đọc theo cả hội thoại).
Chưa làm / lệch plan (lý do): Không có.
File đã sửa:
- mail-worker/src/service/email-service.js
- mail-worker/test/phase3-mailbox.spec.js
- mail-vue/src/request/email.js
- mail-vue/src/store/email.js
- mail-vue/src/components/email-scroll/index.vue
- mail-vue/src/views/email/index.vue
- mail-vue/src/views/content/index.vue
- mail-vue/src/views/send/index.vue
- mail-vue/src/views/star/index.vue
- mail-vue/src/views/spam/index.vue
- mail-vue/src/views/trash/index.vue
- mail-vue/src/views/all-email/index.vue
File mới: không có
Migration mới: không có
Key i18n mới: không có
Chi tiết sửa:
- **R1:** Thêm helper `shouldExpandThread(params)` (nhận `expandThread` hoặc `threadMode`) và `resolveOwnedRows(c, userId, ids, { expandThread, folder, isDelFilter })` trong `email-service.js`. Áp dụng cho `batch` (`read`/`unread`/`delete`), `delete`, `read`, `markSpam` (cùng thư mục `inbox`, `is_del = 0`, chỉ lấy `sendEmail` của thư nhận khi `blockSender: true` để tránh tự chặn mình) và `markNotSpam` (cùng thư mục `spam`, `is_del = 0`). Giữ `star`/`unstar` chỉ tác động thư được chọn. Luôn lọc `user_id` ngay từ bước đầu nên user khác không thể truy cập hay mở rộng thread của người khác. Frontend truyền `expandThread` khi đang ở chế độ hội thoại trên Inbox (trừ khi đang xem kết quả tìm kiếm riêng lẻ) và khi thao tác Xoá / Báo spam / Đọc từ khung đọc hội thoại.
- **N1:** Trong `emailService.list()` khi ở chế độ hội thoại, bổ sung `MIN(te.unread) AS thread_unread` (vì `UNREAD = 0`, `READ = 1`) trên toàn bộ thư nhận chưa xoá trong `inbox` thuộc thread; dòng hội thoại sẽ in đậm khi bất kỳ thư nào trong chuỗi chưa đọc và hết in đậm ngay khi đánh dấu đã đọc cả chuỗi.
Kiểm tra:
- `esbuild` kiểm tra cú pháp `mail-worker/src/service/email-service.js`: `ESBUILD_OK`
- `cd mail-vue && pnpm run build`: thành công — `✓ built in 6.74s`
- `cd mail-worker && unset NODE_EXTRA_CA_CERTS SSL_CERT_FILE && npx vitest run`: `Test Files 2 passed (2) | Tests 32 passed (32)` (đã thêm test R1 & N1 cho hội thoại 2 thư: batch delete & quick delete, spam & notSpam, aggregate unread + mark read, star giữ 1 thư, và cross-user isolation với `threadMode: 1` / `expandThread: true`).
Cần duyệt: không có
Việc chủ dự án phải tự làm: không có


## PHASE 4 READY FOR REVIEW
Thời gian: 2026-12-15 15:30
Đã làm: 4.1, 4.2, 4.3
Chưa làm / lệch plan (lý do): Không có — hoàn thành đầy đủ cả 3 mục 4.1, 4.2, 4.3 theo kế hoạch.
File đã sửa:
- mail-worker/wrangler.toml
- mail-worker/src/const/entity-const.js
- mail-worker/src/const/kv-const.js
- mail-worker/src/entity/account.js
- mail-worker/src/entity/user.js
- mail-worker/src/entity/email.js
- mail-worker/src/init/init.js
- mail-worker/src/api/account-api.js
- mail-worker/src/service/account-service.js
- mail-worker/src/api/my-api.js
- mail-worker/src/service/user-service.js
- mail-worker/src/email/email.js
- mail-worker/src/api/email-api.js
- mail-worker/src/service/email-service.js
- mail-worker/src/index.js
- mail-worker/src/i18n/en.js
- mail-worker/src/i18n/vi.js
- mail-worker/src/i18n/zh.js
- mail-vue/src/request/account.js
- mail-vue/src/request/my.js
- mail-vue/src/request/email.js
- mail-vue/src/store/email.js
- mail-vue/src/perm/perm.js
- mail-vue/src/layout/aside/index.vue
- mail-vue/src/layout/main/index.vue
- mail-vue/src/layout/write/index.vue
- mail-vue/src/components/tiny-editor/index.vue
- mail-vue/src/components/email-scroll/index.vue
- mail-vue/src/views/setting/index.vue
- mail-vue/src/views/content/index.vue
- mail-vue/src/views/email/index.vue
- mail-vue/src/views/send/index.vue
- mail-vue/src/views/star/index.vue
- mail-vue/src/views/spam/index.vue
- mail-vue/src/views/trash/index.vue
- mail-vue/src/views/all-email/index.vue
- mail-vue/src/i18n/en.js
- mail-vue/src/i18n/vi.js
- mail-vue/src/i18n/zh.js
File mới:
- mail-worker/src/service/auto-reply-service.js
- mail-worker/test/phase4-compose.spec.js
- mail-vue/src/views/scheduled/index.vue
Migration mới: v3_4DB (thêm cột `account.signature`, `user.auto_reply_enabled`, `user.auto_reply_subject`, `user.auto_reply_body`, `user.auto_reply_start`, `user.auto_reply_end`, `email.send_at`, index `idx_email_scheduled_send_at`; chạy lặp idempotent).
Key i18n mới:
- Backend (en/vi/zh): `signatureTooLong`, `invalidDateRange`, `emptyAutoReplyBody`, `invalidScheduleTime`
- Frontend (en/vi/zh): `scheduled`, `emailSignature`, `signatureContent`, `signaturePlaceholder`, `autoReply`, `enableAutoReply`, `autoReplyDesc`, `autoReplyDates`, `startDate`, `endDate`, `autoReplySubject`, `autoReplySubjectPlaceholder`, `autoReplyBody`, `autoReplyBodyPlaceholder`, `scheduleSend`, `inOneHour`, `tomorrowMorning`, `tomorrowAfternoon`, `pickScheduleTime`, `scheduleSendBtn`, `invalidScheduleTimeMsg`, `scheduling`, `scheduleSuccessMsg`, `cancelSchedule`, `cancelScheduleConfirm`, `cancelScheduleSuccessMsg`, `scheduledFor`, `emptyScheduledTitle`, `emptyScheduledDesc`
Kiểm tra:
- `esbuild` syntax check 15 file backend mới/sửa: `PHASE4_BACKEND_OK`
- `cd mail-vue && pnpm run build`: thành công — `✓ built in 7.03s`
- `cd mail-worker && unset NODE_EXTRA_CA_CERTS SSL_CERT_FILE && npx vitest run`: `Test Files 3 passed (3) | Tests 37 passed (37)` (21 tests Phase 1 + 11 tests Phase 3 + 5 tests mới Phase 4: chữ ký từng tài khoản + cách ly user + giới hạn độ dài, lọc header/sender/date-window cho tự trả lời, gửi tự trả lời không trừ hạn mức & tránh vòng lặp & chống trùng 4 ngày qua KV, hẹn giờ gửi + từ chối giờ quá khứ + huỷ hẹn dọn đính kèm + cách ly user + cron gửi đúng giờ không gửi trùng).
- Kiểm tra tĩnh: 0 ký tự `@` chưa escape trong `en/vi/zh`, 0 `v-perm` trên `<el-tooltip>`.
Cần duyệt:
- `mail-worker/wrangler.toml` đã thêm cron `"*/5 * * * *"` (nâng tổng số cron của worker này từ 2 lên 3: `["*/5 * * * *", "*/30 * * * *", "0 16 * * *"]`). Lưu ý: gói Cloudflare Workers Free giới hạn tối đa **5 cron triggers cho toàn tài khoản** (trên tất cả các worker). Nếu tài khoản Cloudflare đang có sẵn worker khác dùng cron và chạm ngưỡng 5, chủ dự án cần cân nhắc gộp hoặc nâng gói trước khi deploy.
Việc chủ dự án phải tự làm: Sau khi deploy worker có `v3_4DB`, gọi `POST /api/init` (header `x-init-secret: <jwt_secret>`) để áp dụng migration mới.


## PHASE 4 READY FOR REVIEW (round 2)
Thời gian: 2026-12-15 15:52
Đã làm: Sửa R1 (tự trả lời tôn trọng đầy đủ quyền gửi và công tắc gửi thư hệ thống, bỏ qua im lặng khi không đủ quyền) và N1 (trang Đã hẹn giờ cắt tiêu đề bằng dấu "…" và hiển thị giờ gửi thay vì giờ tạo).
Chưa làm / lệch plan (lý do): Không có.
File đã sửa:
- mail-worker/src/service/email-service.js
- mail-worker/src/service/auto-reply-service.js
- mail-worker/test/phase4-compose.spec.js
- mail-vue/src/components/email-scroll/index.vue
- mail-vue/src/views/scheduled/index.vue
File mới: không có
Migration mới: không có
Key i18n mới: không có
Chi tiết sửa:
- **R1:** Trong `email-service.js` (`send()`), `isAutoReply` nay chỉ bỏ qua `rateLimit.assertSendAllowed` và việc kiểm tra/tăng `sendCount`; vẫn bắt buộc kiểm tra `setting.send === CLOSE`, `roleRow.sendType === 'ban'`, `roleRow.sendType === 'internal'` (với người gửi ngoài), quyền `email:send` của role, và `hasAvailDomainPerm`. Trong `auto-reply-service.js` (`maybeSendAutoReply`), kiểm tra sẵn các điều kiện trên trước khi ghi KV chống trùng và bỏ qua im lặng (trả `false`, không ném lỗi ra luồng nhận thư).
- **N1:** Trong `email-scroll/index.vue`, với `type === 'scheduled'` hiển thị `formatDetailDate(email.sendAt)` thay cho `fromNow(email.createTime)` ở cả cột thời gian desktop và `.phone-time` mobile; trong `views/scheduled/index.vue`, đặt `display: flex; min-width: 0; width: 100%` kèm `overflow: hidden; text-overflow: ellipsis; white-space: nowrap` cho `.scheduled-subject-text` để tiêu đề dài ở 375px hiển thị dấu "…" chuẩn xác và không bị trùng/nhầm thời gian.
Kiểm tra:
- `esbuild` kiểm tra cú pháp `auto-reply-service.js` & `email-service.js`: `ESBUILD_OK`
- `cd mail-vue && pnpm run build`: thành công — `✓ built in 6.85s`
- `cd mail-worker && unset NODE_EXTRA_CA_CERTS SSL_CERT_FILE && npx vitest run`: `Test Files 3 passed (3) | Tests 38 passed (38)` (đã bổ sung test R1 cho 4 trường hợp: `setting.send = 1`, `role.sendType = 'ban'`, `role.sendType = 'internal'` chặn ngoài nhưng cho nội bộ, và role thiếu quyền `email:send`).
Cần duyệt: giữ nguyên ghi chú cron `*/5 * * * *` từ round 1 (gói Cloudflare Free giới hạn 5 cron trên toàn tài khoản).
Việc chủ dự án phải tự làm: gọi `POST /api/init` sau khi deploy worker có `v3_4DB`.


## PHASE 5 READY FOR REVIEW
Thời gian: 2026-12-15 22:15
Đã làm: 5.1, 5.2, 5.3 và PHASE 4 FOLLOW-UP (F1).
Chưa làm / lệch plan (lý do): Không có — hoàn thành đầy đủ cả 5.1, 5.2, 5.3 và mục F1 trong `REVIEW.md`.
File đã sửa:
- mail-worker/src/utils/rate-limit.js
- mail-worker/src/service/auto-reply-service.js
- mail-worker/src/service/email-service.js
- mail-worker/src/service/r2-service.js
- mail-worker/src/service/att-service.js
- mail-worker/src/index.js
- mail-worker/vitest.config.js
- mail-worker/test/index.spec.js
- mail-worker/test/phase4-compose.spec.js
- docs/deploy.md
File mới: không có
Migration mới: không có (tái sử dụng bảng `rate_limit` của `v3_2DB` cho bộ đếm tự trả lời 50 thư/ngày).
Key i18n mới: không có
Chi tiết thực hiện:
- **PHASE 4 FOLLOW-UP (F1):**
  - Thêm bộ đếm giới hạn tự trả lời nguyên tử trên D1 (`rateLimit.consumeAutoReplyDaily`, mặc định `AUTO_REPLY_DAILY_LIMIT = 50` thư/user/ngày theo UTC, tự dọn qua `clearExpired`); vượt ngưỡng thì ghi `console.warn` và bỏ qua im lặng.
  - Tính luôn thư tự trả lời vào hạn mức `roleRow.sendCount` và tăng `user.send_count` khi role có giới hạn.
  - Bắt buộc thư ngoài phải có header `Authentication-Results` đạt `spf=pass` hoặc `dmarc=pass` (`hasPassingAuthResults`); thiếu header hoặc `spf=fail`/`dmarc=fail` thì bỏ qua. Thư nội bộ (qua `HandleOnSiteEmail`) được gắn `isInternal: true` vì đã xác thực JWT.
- **5.1 Dọn file đính kèm mồ côi:**
  - Thêm `r2Service.listKeys(c, prefix, cursor, limit)` hỗ trợ R2 và KV (chỉ quét tiền tố `attachments/`, không đụng `static/background/` hay các key KV khác).
  - Thêm `attService.cleanOrphanAttachments(c, { dryRun = true, maxKeys = 2000 })`, truy vấn D1 theo lô 50 key để tìm object không còn dòng `attachments` nào trỏ tới.
  - Gắn vào cron hằng ngày (`0 16 * * *`) trong `src/index.js`, **mặc định chạy chế độ `dryRun: true`** để ghi log danh sách key mồ côi trước khi xoá thật; chỉ xoá thật khi đặt biến môi trường `orphan_cleanup_delete = "true"`.
- **5.2 Test backend:**
  - Thay file mẫu `mail-worker/test/index.spec.js` bằng test thật trên `@cloudflare/vitest-pool-workers` gồm: `normalizeAddressList` (trim, dedup không phân biệt hoa thường, ưu tiên loại trừ To > Cc > Bcc, lỗi định dạng), gửi thư có Cc/Bcc (bản nhận của To/Cc/Bcc đều không lộ danh sách Bcc), chặn chuyển tiếp thư/đính kèm của user khác, và dọn đính kèm mồ côi (cả `dryRun: true` lẫn `dryRun: false` giữ nguyên file đang tham chiếu và ảnh nền).
  - Bỏ loại trừ `test/index.spec.js` trong `mail-worker/vitest.config.js` để `npx vitest run` chạy toàn bộ 4 file test.
  - Bổ sung test F1 trong `mail-worker/test/phase4-compose.spec.js`: 51 thư từ 51 người gửi → đúng 50 thư tự trả lời; thiếu `Authentication-Results` hoặc `spf=fail` → 0 thư tự trả lời; role `sendCount = 2` → dừng ở 2 và tăng `send_count`.
- **5.3 Tài liệu:**
  - Cập nhật đầy đủ `docs/deploy.md` gồm secrets (`jwt_secret`, `resend_webhook_secret`), 3 cron triggers + lưu ý giới hạn 5 cron của gói Cloudflare Free, hướng dẫn vận hành chế độ `dry-run` → bật `orphan_cleanup_delete = "true"`, quy trình deploy + gọi `POST /api/init` + bảng tóm tắt migration `v3_2DB`/`v3_3DB`/`v3_4DB`, và lệnh chạy Vitest.
Kiểm tra:
- `esbuild` kiểm tra cú pháp 6 file backend sửa: `ESBUILD_OK`
- `cd mail-worker && unset NODE_EXTRA_CA_CERTS SSL_CERT_FILE && npx vitest run`: `Test Files 4 passed (4) | Tests 44 passed (44)` (`index.spec.js`: 5, `phase1-security.spec.js`: 21, `phase3-mailbox.spec.js`: 11, `phase4-compose.spec.js`: 7)
- `cd mail-vue && pnpm run build`: thành công — `✓ built in 7.09s`
Cần duyệt: không có (không cài thêm package, không xoá file).
Việc chủ dự án phải tự làm:
1. Sau khi deploy, kiểm tra log cron hằng ngày ở chế độ `dry-run` (`[orphan-cleanup][dry-run] ...`); khi đã xác nhận danh sách key mồ côi đúng, đặt `orphan_cleanup_delete = "true"` trong `[vars]` của `mail-worker/wrangler.toml` rồi deploy lại để bật xoá thật.
2. Thực hiện đầy đủ checklist trong `docs/deploy.md` (secrets, cron, `POST /api/init`).


## PHASE 5 READY FOR REVIEW (round 2)
Thời gian: 2026-12-15 22:35
Đã làm: Sửa R1 ("F1 bổ sung" — chống giả mạo header `Authentication-Results`) và N1 (lưu cursor quét đính kèm mồ côi vào KV giữa các lần cron).
Chưa làm / lệch plan (lý do): Không có.
File đã sửa:
- mail-worker/src/service/auto-reply-service.js
- mail-worker/wrangler.toml
- mail-worker/src/const/kv-const.js
- mail-worker/src/service/att-service.js
- mail-worker/src/index.js
- mail-worker/test/phase4-compose.spec.js
- mail-worker/test/index.spec.js
- docs/deploy.md
File mới: không có
Migration mới: không có
Key i18n mới: không có
Chi tiết sửa:
- **R1 (F1 bổ sung — chống giả mạo `Authentication-Results`):**
  - Trong `auto-reply-service.js` (`hasPassingAuthResults`): chỉ kiểm tra header `Authentication-Results` **trên cùng** (`[0]`, giữ nguyên thứ tự từ trên xuống của `postal-mime`), bỏ qua toàn bộ các header `Authentication-Results` bên dưới do người gửi tự chèn.
  - Bắt buộc biến môi trường `env.auth_serv_id` phải được cấu hình và khớp chính xác `authserv-id` (phần trước dấu `;` đầu tiên) của header trên cùng; nếu `auth_serv_id` để trống (mặc định trong `wrangler.toml`), tự trả lời ra ngoài bị tắt hoàn toàn (thư nội bộ đã xác thực JWT vẫn hoạt động bình thường).
  - Trong từng mệnh đề phân tách bởi `;` của header trên cùng: `spf=pass` bắt buộc có `smtp.mailfrom=` cùng tên miền với người gửi, hoặc `dmarc=pass` bắt buộc có `header.from=` cùng tên miền với người gửi.
  - Đã thêm test cả ở mức unit lẫn end-to-end `worker.email()` cho: thiếu `auth_serv_id`, header giả `spf=pass` nằm dưới header thật `spf=fail`, `authserv-id` lạ, và lệch tên miền `smtp.mailfrom`/`header.from` (tất cả đều cho 0 thư tự trả lời).
  - **Ghi chú trung thực về Cloudflare Email Routing:** Môi trường test cục bộ không có luồng nhận thư thật từ Cloudflare Email Routing, nên không tự suy đoán giá trị `authserv-id` hay liệu cấu hình Email Routing của tài khoản thực tế có gắn `Authentication-Results` vào `message.raw` của Email Worker hay không. Đã hướng dẫn rõ trong `docs/deploy.md` mục 3.1 cách kiểm tra trên một thư thật đã nhận trước khi điền `auth_serv_id`; mặc định để `auth_serv_id = ""` để an toàn tuyệt đối.
- **N1 (cursor bền vững trên KV cho `cleanOrphanAttachments`):**
  - Thêm key `KvConst.ORPHAN_CLEANUP_CURSOR = 'orphan_cleanup_cursor:'`.
  - Khi gọi với `persistCursor: true` (dùng trong cron hằng ngày ở `src/index.js`), nếu sau 2000 object vẫn còn `hasMore && nextCursor` thì lưu cursor vào KV để lần cron tiếp theo quét tiếp phần còn lại; khi quét tới cuối bucket thì xoá cursor để chu kỳ sau quét lại từ đầu.
  - Đã thêm test trong `mail-worker/test/index.spec.js` kiểm tra quét phân trang `maxKeys: 1, persistCursor: true` qua nhiều lần gọi và tự xoá cursor khi xong.
Kiểm tra:
- `esbuild` kiểm tra cú pháp 4 file backend sửa (`kv-const.js`, `auto-reply-service.js`, `att-service.js`, `index.js`): `ESBUILD_OK`
- `cd mail-worker && unset NODE_EXTRA_CA_CERTS SSL_CERT_FILE && npx vitest run`: `Test Files 4 passed (4) | Tests 45 passed (45)` (`index.spec.js`: 6, `phase1-security.spec.js`: 21, `phase3-mailbox.spec.js`: 11, `phase4-compose.spec.js`: 7)
- `cd mail-vue && pnpm run build`: thành công — `✓ built in 7.57s`
Cần duyệt: không có
Việc chủ dự án phải tự làm:
1. Nếu muốn bật tự trả lời cho thư từ bên ngoài: gửi một thư thật qua Cloudflare Email Routing, kiểm tra header `Authentication-Results` trên cùng trong `message.raw` rồi điền `auth_serv_id` vào `mail-worker/wrangler.toml` (xem `docs/deploy.md` mục 3.1). Nếu không có header này hoặc chưa cần tự trả lời ra ngoài, giữ nguyên `auth_serv_id = ""`.
2. Theo dõi log dry-run của dọn đính kèm mồ côi trước khi bật `orphan_cleanup_delete = "true"`.


## PHASE 6 READY FOR REVIEW
Thời gian: 2026-12-15 23:46
Đã làm: 6.1, 6.2, 6.3, 6.4, 6.5
Chưa làm / lệch plan (lý do): Không có.
File đã sửa:
- mail-worker/src/entity/account.js
- mail-worker/src/init/init.js
- mail-worker/src/hono/webs.js
- mail-worker/src/service/account-service.js
- mail-worker/src/api/account-api.js
- mail-worker/src/service/email-service.js
- mail-worker/src/i18n/en.js
- mail-worker/src/i18n/vi.js
- mail-worker/src/i18n/zh.js
- mail-vue/src/utils/sanitize-email.js
- mail-vue/src/request/account.js
- mail-vue/src/components/tiny-editor/index.vue
- mail-vue/src/views/setting/index.vue
- mail-vue/src/layout/write/index.vue
- mail-vue/src/i18n/en.js
- mail-vue/src/i18n/vi.js
- mail-vue/src/i18n/zh.js
File mới:
- mail-worker/src/entity/signature.js
- mail-worker/src/utils/sanitize-html.js
- mail-worker/src/service/signature-service.js
- mail-worker/src/api/signature-api.js
- mail-worker/test/phase6-signature.spec.js
- mail-vue/src/request/signature.js
Migration mới: `v3_5DB` trong `mail-worker/src/init/init.js` (idempotent):
- Tạo bảng `signature` (`signature_id`, `user_id`, `name`, `content`, `sort`, `create_time`, `update_time`) và index `idx_signature_user(user_id)`.
- Thêm 2 cột `sig_new_id INTEGER DEFAULT 0`, `sig_reply_id INTEGER DEFAULT 0` vào bảng `account` (giữ nguyên cột `account.signature`).
- Chuyển dữ liệu cũ: mỗi `account` có `signature` khác rỗng và chưa có `sig_new_id`/`sig_reply_id` → tạo 1 dòng `signature` cho `user_id` (tên = địa chỉ email cắt ≤ 50 ký tự, nội dung = text cũ đã escape HTML và đổi `\n` → `<br>`), rồi gán `sig_new_id` và `sig_reply_id` trỏ tới dòng đó; kiểm tra trùng `(user_id, name)` để chạy lại `POST /api/init` không tạo trùng.
Key i18n mới:
- Backend (`mail-worker/src/i18n/{en,vi,zh}.js`): `emptySignatureName`, `signatureNameTooLong`, `signatureContentTooLarge`, `signatureLimit`, `signatureNotFound`.
- Frontend (`mail-vue/src/i18n/{en,vi,zh}.js`): `createSignature`, `renameSignature`, `signatureNamePlaceholder`, `emptySignatureNameMsg`, `signatureNameTooLongMsg`, `signatureLimitMsg`, `signatureTooLargeMsg`, `deleteSignatureConfirm`, `noSignaturesYet`, `selectOrCreateSignature`, `hidePreview`, `signaturePreview`, `emptySignaturePreview`, `signatureDefaults`, `forNewEmails`, `forRepliesForwards`, `noSignature`, `insertSignature`, `manageSignatures` (đã kiểm tra 0 ký tự `@` chưa escape).
Chi tiết thực hiện:
- **6.1 & 6.2 Backend:**
  - Bộ lọc HTML phía server `sanitizeSignatureHtml` dùng `linkedom` (`mail-worker/src/utils/sanitize-html.js`): xoá bỏ `<script>`, `<iframe>`, `<object>`, `<embed>`, `<form>`, `<style>`, `<svg>`, mọi thuộc tính `on*`, URL `javascript:`/`vbscript:`/`data:text/html`/`data:image/svg+xml`, chỉ cho phép ảnh raster `data:image/(png|jpeg|jpg|gif|webp|bmp|avif);base64,...` hoặc `http(s)` ở `img[src]` và `http(s)/mailto/tel` ở `a[href]`, lọc `url()`/`expression()` trong inline `style`.
  - API chữ ký: `GET /signature/list`, `POST /signature/add`, `PUT /signature/set`, `DELETE /signature/delete` (hỗ trợ cả query `?signatureId=` và JSON body), và `PUT /account/setSignatureDefaults` (`{ accountId, sigNewId, sigReplyId }`). Kiểm tra quyền sở hữu chặt theo `userId` ở cả 5 API; giới hạn tối đa 20 chữ ký/user, tên ≤ 50 ký tự, nội dung ≤ 200 KB; xoá chữ ký tự đặt `sig_new_id`/`sig_reply_id` của các account đang trỏ tới về `0`. Giữ nguyên route cũ `PUT /account/setSignature` để tương thích ngược.
  - Cập nhật `emailService.send` khi gửi thư nội bộ (`allInternal`) để truyền luôn danh sách `attachments` (bao gồm ảnh nhúng `EMBED` từ logo base64 đã chuyển bởi `attService.toImageUrlHtml`) vào `HandleOnSiteEmail`, đảm bảo người nhận nội bộ có bản ghi `attachments` hợp lệ và hiển thị đúng ảnh logo.
- **6.3 Cài đặt → Chữ ký (`views/setting/index.vue`, `components/tiny-editor/index.vue`):**
  - Mở rộng `tinyEditor` thêm prop `compact`, `inlineBase64Image`, `height` (toolbar gọn gồm đậm, nghiêng, màu chữ, cỡ chữ, căn lề, link, ảnh; chèn ảnh nhúng trực tiếp dạng base64 thay vì `blob:`).
  - Bố cục 2 cột kiểu Gmail (xếp chồng trên màn ≤ 767px, không tràn ngang ở 375px): trái là danh sách tên chữ ký + đổi tên + xoá có xác nhận + nút tạo mới; phải là trình soạn thảo chữ ký đang chọn + bộ đếm dung lượng `KB / 200 KB` + nút Lưu + xem trước qua `<ShadowHtml>` đã lọc bằng `sanitizeSignatureHtml` (DOMPurify).
  - Khối **Chữ ký mặc định** bên dưới: mỗi địa chỉ email có 2 ô chọn `Cho thư mới` và `Khi trả lời / chuyển tiếp`. Bỏ hoàn toàn gọi `accountSetSignature` cũ ở frontend.
- **6.4 Khung soạn thư (`layout/write/index.vue`):**
  - Soạn thư mới tự chèn `sigNewId`, Trả lời/Trả lời tất cả/Chuyển tiếp tự chèn `sigReplyId` đặt phía trên khối trích dẫn; bỏ dấu `--` bắt buộc nhưng giữ vỏ `<div class="laca-signature" data-signature="1">…</div>` và luôn lọc qua `sanitizeSignatureHtml` (DOMPurify) trước khi chèn.
  - Nút cây bút ở thanh công cụ dưới cùng mở menu chọn `Không có chữ ký`, các chữ ký đã tạo (có dấu tick đánh dấu chữ ký đang chèn), hoặc `Quản lý chữ ký...` (đóng khung soạn và mở trang Cài đặt); chuyển chữ ký thay thế đúng khối hiện tại, không chèn trùng.
  - Đổi địa chỉ gửi tự cập nhật chữ ký theo mặc định của địa chỉ mới nếu người dùng chưa tự chọn tay chữ ký từ menu.
- **6.5 Test backend (`mail-worker/test/phase6-signature.spec.js`):**
  - Kiểm tra migration `v3_5DB` chuyển chữ ký cũ và tính idempotent khi chạy lại `POST /api/init`; kiểm tra `sanitizeSignatureHtml`; kiểm tra cách ly sở hữu ở cả 5 API; kiểm tra giới hạn 20 chữ ký / 50 ký tự tên / 200 KB nội dung; kiểm tra xoá chữ ký reset account về 0; kiểm tra gửi thư nội bộ có logo PNG base64 được chuyển sang `{{domain}}attachments/...`, lưu trong KV/attachment `EMBED` cho người nhận và truy xuất được qua `/attachments/...`.
Kiểm tra:
- `cd mail-worker && unset NODE_EXTRA_CA_CERTS SSL_CERT_FILE && npx vitest run`: `Test Files 5 passed (5) | Tests 50 passed (50)` (`index.spec.js`: 6, `phase1-security.spec.js`: 21, `phase3-mailbox.spec.js`: 11, `phase4-compose.spec.js`: 7, `phase6-signature.spec.js`: 5)
- `cd mail-vue && pnpm run build`: thành công — `✓ built in 6.59s`
- Kiểm tra tĩnh: 0 ký tự `@` chưa escape trong `mail-vue/src/i18n/{en,vi,zh}.js`; 0 `v-perm` trên `<el-tooltip>`.
Cần duyệt: không có (không cài thêm package, không xoá file).
Việc chủ dự án phải tự làm:
1. Sau khi deploy bản mới, gọi `POST /api/init` với header `x-init-secret` để chạy migration `v3_5DB` (tạo bảng `signature`, thêm cột `sig_new_id`/`sig_reply_id` và tự chuyển đổi chữ ký plain-text cũ sang bảng mới).


## PHASE 6 READY FOR REVIEW (round 2)
Thời gian: 2026-12-16 08:58
Đã làm: Sửa R1 (bộ đếm KB và Xem trước sai khi mới mở trang Cài đặt), N1 (tooltip đè lên menu chữ ký trong khung soạn thư), và N2 (toolbar editor chữ ký xuống dòng trên màn 375px).
Chưa làm / lệch plan (lý do): Không có.
File đã sửa:
- mail-vue/src/components/tiny-editor/index.vue
- mail-vue/src/layout/write/index.vue
File mới: không có
Migration mới: không có
Key i18n mới: không có
Chi tiết sửa:
- **R1 (`mail-vue/src/components/tiny-editor/index.vue`):**
  - Lưu `pendingContent` khi `setContent`/`defValue`/`clearEditor` được gọi trước lúc TinyMCE hoàn tất `init` (`isInitialized.value === false`), không gọi `ed.setContent`/`ed.getContent` sớm và không emit `change('')` làm trắng `editingSignatureContent` và bộ đếm KB.
  - Trong `ed.on('init')`: nạp `pendingContent ?? props.defValue`, đánh dấu `isInitialized.value = true`, và emit `change(content, text)` ngay sau khi nạp để bộ đếm KB và khung Xem trước luôn đồng bộ tức thì với nội dung thực trong editor.
  - Cập nhật `getContent()` trả về `pendingContent ?? props.defValue` khi chưa `init`; cập nhật `destroyEditor()` reset `isInitialized.value = false`; đồng thời bảo toàn nội dung đang soạn vào `pendingContent` khi đổi chế độ sáng/tối hoặc ngôn ngữ.
- **N1 (`mail-vue/src/layout/write/index.vue`):**
  - Bỏ `<el-tooltip>` bọc nút cây bút `.att-sig` và chuyển sang thuộc tính gốc `:title="$t('insertSignature')"` (kèm `:aria-label`) giống các nút `⋯`, tránh popper tooltip đè lên mục "Quản lý chữ ký..." khi menu dropdown đang mở.
- **N2 (`mail-vue/src/components/tiny-editor/index.vue`):**
  - Đặt `toolbar_mode: props.compact ? 'wrap' : 'scrolling'` để toolbar gọn của trình soạn chữ ký tự động xuống dòng trên màn hình nhỏ 375px, hiển thị đầy đủ nút link và ảnh mà không cần vuốt ngang.
Kiểm tra:
- `cd mail-vue && pnpm run build`: thành công — `✓ built in 6.63s`
- Backend (`mail-worker`) không có thay đổi nào so với round 1 (`Test Files 5 passed (5) | Tests 50 passed (50)`).
Cần duyệt: không có
Việc chủ dự án phải tự làm: giữ nguyên như round 1 (gọi `POST /api/init` với `x-init-secret` sau khi deploy).


## PHASE 7 READY FOR REVIEW
Thời gian: 2026-12-16 11:20
Đã làm: 7.2, 7.3, 7.4, 7.5 (bỏ qua 7.1 theo chỉ dẫn vì Claude đã làm xong; giữ nguyên toàn bộ `fixCssWideKeywords`, bộ lọc `PreInit` trong `tiny-editor` và test 7.1).
Chưa làm / lệch plan (lý do): Không có.
File đã sửa:
- mail-worker/src/entity/signature.js
- mail-worker/src/init/init.js
- mail-worker/src/service/signature-service.js
- mail-worker/src/i18n/en.js
- mail-worker/src/i18n/vi.js
- mail-worker/src/i18n/zh.js
- mail-vue/src/components/tiny-editor/index.vue
- mail-vue/src/views/setting/index.vue
- mail-vue/src/i18n/en.js
- mail-vue/src/i18n/vi.js
- mail-vue/src/i18n/zh.js
File mới:
- mail-vue/src/utils/signature-template.js
- mail-vue/src/components/signature-template-dialog/index.vue
- mail-worker/test/phase7-signature-upgrade.spec.js
Migration mới: `v3_6DB` trong `mail-worker/src/init/init.js` (idempotent):
- Thêm cột `template_json TEXT DEFAULT NULL` vào bảng `signature`.
Key i18n mới:
- Backend (`mail-worker/src/i18n/{en,vi,zh}.js`): `invalidSignatureTemplate`, `signatureTemplateTooLarge`.
- Frontend (`mail-vue/src/i18n/{en,vi,zh}.js`): `createFromTemplate`, `editWithTemplate`, `signatureNameLabel`, `templateLayout`, `layoutSidebar`, `layoutStacked`, `layoutCompact`, `accentColor`, `fontSize`, `fontSmall`, `fontMedium`, `avatarOrLogo`, `uploadLogo`, `contactInfo`, `fullName`, `jobTitle`, `company`, `phone`, `website`, `address`, `socialLinks`, `templatePreviewHint`, `useThisTemplate`, `invalidImageFile`, `emptyTemplateFieldsMsg`, `signatureTemplateTooLargeMsg`, `overwriteManualSignatureConfirm` (0 ký tự `@` chưa escape).
Chi tiết thực hiện:
- **7.2 Dán / sửa mã HTML (`mail-vue/src/components/tiny-editor/index.vue`):**
  - Bật plugin `code` trong chế độ `compact`, thêm nút `HTML` (`htmlcode`, mở hộp thoại `mceCodeEditor`).
  - Giữ nguyên bộ lọc `PreInit` (`fixCssWideKeywords`) để mã dán qua hộp HTML cũng được sửa `border-style`/`border-color: initial ...`; phát sự kiện `change` khi lưu `SetContent` (`e.source_view`) để bộ đếm KB và xem trước cập nhật tức thì; nội dung khi lưu vẫn đi qua `sanitizeSignatureHtml` (server) và DOMPurify (xem trước/soạn thư).
- **7.3 Sửa bảng trong trình soạn chữ ký (`mail-vue/src/components/tiny-editor/index.vue`):**
  - Bật plugin `table` trong chế độ `compact` với các nút `table tableprops tablecellprops` và `table_toolbar` ngữ cảnh gồm `tableprops`/`tablecellprops`.
  - Bật `table_advtab`, `table_cell_advtab`, `table_row_advtab`, tắt `table_resize_bars: false` để tránh vỡ bố cục bảng lồng nhau, mở `extended_valid_elements` giữ nguyên `bgcolor`, `width`, `cellpadding`, `cellspacing`, `border`, `valign`, `style`, và giữ `toolbar_mode: 'wrap'` cho màn 375px.
- **7.4 Trình tạo chữ ký theo mẫu (`signature-template.js`, `signature-template-dialog/index.vue`, `views/setting/index.vue`, `signature-service.js`, `init.js`):**
  - Backend: cột `signature.template_json` (migration `v3_6DB`), kiểm tra schema nghiêm ngặt trong `validateTemplateJson` (chỉ nhận các trường cho phép, kiểm định `layout` ∈ `A|B|C`, `fontSize` ∈ `small|medium`, `accentColor` hex `#rrggbb`, `avatar` chỉ ảnh raster `data:image/*`, chặn `javascript:`/`vbscript:`/`data:` ở URL và mạng xã hội, giới hạn tối đa 20 KB), bảo toàn quyền sở hữu theo `userId`.
  - Bộ sinh HTML (`mail-vue/src/utils/signature-template.js`): 3 bố cục A (logo trái + thanh ngăn dọc `width="1"` có cả `border-left` lẫn `bgcolor` + thông tin phải), B (xếp dọc + thanh ngang màu nhấn), C (gọn 2 dòng); chỉ dùng `<table>` lồng nhau, style inline, thuộc tính `width`, không class/`<style>`/flex/grid/SVG.
  - 7 icon mạng xã hội (Facebook, Instagram, YouTube, LinkedIn, X, TikTok, GitHub) vẽ từ path SVG của Simple Icons (CC0 1.0 Universal, có ghi nguồn trong comment) ra PNG 24px qua `<canvas>` và nhúng base64; ảnh logo/avatar tải lên được thu nhỏ phía trình duyệt ≤ 160px cạnh dài và nén PNG/JPEG gọn nhẹ.
  - UI Cài đặt: nút **Tạo từ mẫu** cạnh **Tạo chữ ký**, hộp thoại 2 cột (trái form, phải xem trước qua DOMPurify + bộ đếm `/ 200 KB`; 375px xếp chồng, xem trước ở dưới); nút **Sửa bằng mẫu** hiện với chữ ký có `template_json`; đánh dấu sửa thủ công và hỏi xác nhận trước khi ghi đè nếu người dùng đã sửa tay HTML.
- **7.5 Test (`mail-worker/test/phase7-signature-upgrade.spec.js`):**
  - Kiểm tra migration `v3_6DB` idempotent; HTML cả 3 bố cục A/B/C qua `sanitizeSignatureHtml` giữ nguyên `border-left`, `bgcolor`, `width`, ảnh PNG base64 và không có class/`<style>`/SVG/flex; chặn `template_json` sai schema và vượt 20 KB; cách ly sở hữu `template_json`; gửi thư nội bộ có logo + 3 icon mạng xã hội giữ nguyên thanh ngăn và chuyển ảnh sang `{{domain}}attachments/...` kèm bản ghi `EMBED` cho người nhận.
Kiểm tra:
- `cd mail-worker && unset NODE_EXTRA_CA_CERTS SSL_CERT_FILE && npx vitest run`: `Test Files 6 passed (6) | Tests 55 passed (55)` (`index.spec.js`: 6, `phase1-security.spec.js`: 21, `phase3-mailbox.spec.js`: 11, `phase4-compose.spec.js`: 7, `phase6-signature.spec.js`: 7 — gồm test 7.1, `phase7-signature-upgrade.spec.js`: 3)
- `cd mail-vue && pnpm run build`: thành công — `✓ built in 6.87s`
- Kiểm tra tĩnh: 0 ký tự `@` chưa escape trong `mail-vue/src/i18n/{en,vi,zh}.js`; 0 `v-perm` trên `<el-tooltip>`.
Cần duyệt: không có (không cài thêm package, không xoá file).
Việc chủ dự án phải tự làm:
1. Sau khi deploy bản mới, gọi `POST /api/init` với header `x-init-secret` để chạy migration `v3_6DB` (thêm cột `signature.template_json`).


## PHASE 7 FOLLOW-UP READY FOR REVIEW
Thời gian: 2026-12-16 11:42
Đã làm: Sửa N1, N2, N3 theo ghi chú trong `docs/plan/REVIEW.md` mục `PHASE 7 APPROVED`.
Chưa làm / lệch plan (lý do): Không có.
File đã sửa:
- mail-vue/src/components/signature-template-dialog/index.vue
- mail-vue/src/style.css
File mới: không có
Migration mới: không có
Key i18n mới: không có
Chi tiết sửa:
- **N1 (`mail-vue/src/components/signature-template-dialog/index.vue`):**
  - Thêm viền `1px solid var(--el-border-color)` cho `.tpl-swatch` để ô màu nhấn đen (`#18181b`) hiển thị rõ trên nền dark mode; trạng thái `.is-active` có viền ngoài `2px solid var(--el-text-color-primary)` kèm vòng tách trong `box-shadow: 0 0 0 2px var(--el-bg-color) inset`.
- **N2 (`mail-vue/src/style.css`):**
  - Đặt `--el-radio-button-checked-text-color: #18181b` trên `.dark .el-radio-button` và bổ sung selector `.dark .el-radio-button.is-active .el-radio-button__original-radio:not(:disabled) + .el-radio-button__inner` để nút radio đang chọn trong dark mode luôn có chữ tối `#18181b` tương phản cao trên nền nhấn sáng.
- **N3 (`mail-vue/src/components/signature-template-dialog/index.vue`):**
  - Thêm `append-to-body` vào `<el-dialog class="sig-tpl-dialog">` để lớp phủ và hộp thoại "Tạo từ mẫu" / "Sửa bằng mẫu" render trực tiếp trên `<body>` với `z-index` của Element Plus (2001+), nằm hoàn toàn phía trên nút soạn thư nổi `.compose-fab` (`z-index: 90`) ở màn 375px.
Kiểm tra:
- `cd mail-vue && pnpm run build`: thành công — `✓ built in 8.93s`
- Backend (`mail-worker`) không có thay đổi nào (`6 files / 55 tests pass`).
Cần duyệt: không có
Việc chủ dự án phải tự làm: giữ nguyên như Phase 7 (`POST /api/init` sau khi deploy).


## PHASE 8 READY FOR REVIEW
Thời gian: 2026-12-16 15:09
Đã làm: 8.1, 8.2, 8.3
Chưa làm / lệch plan (lý do): Không có.
File đã sửa:
- mail-worker/src/init/init.js
- mail-worker/src/hono/webs.js
- mail-worker/src/service/email-service.js
- mail-worker/src/service/star-service.js
- mail-worker/src/email/email.js
- mail-worker/src/i18n/en.js
- mail-worker/src/i18n/vi.js
- mail-worker/src/i18n/zh.js
- mail-vue/src/style.css
- mail-vue/src/request/email.js
- mail-vue/src/router/index.js
- mail-vue/src/layout/aside/index.vue
- mail-vue/src/components/email-scroll/index.vue
- mail-vue/src/views/content/index.vue
- mail-vue/src/views/trash/index.vue
- mail-vue/src/views/spam/index.vue
- mail-vue/src/views/setting/index.vue
- mail-vue/src/i18n/en.js
- mail-vue/src/i18n/vi.js
- mail-vue/src/i18n/zh.js
- docs/deploy.md
File mới:
- mail-worker/src/entity/label.js
- mail-worker/src/entity/email-label.js
- mail-worker/src/entity/filter-rule.js
- mail-worker/src/service/label-service.js
- mail-worker/src/api/label-api.js
- mail-worker/src/service/filter-rule-service.js
- mail-worker/src/api/filter-rule-api.js
- mail-worker/test/phase8-labels-filters.spec.js
- mail-vue/src/request/label.js
- mail-vue/src/request/filter-rule.js
- mail-vue/src/store/label.js
- mail-vue/src/components/label-picker/index.vue
- mail-vue/src/views/label/index.vue
- mail-vue/src/components/filter-rule-dialog/index.vue
Migration mới: `v3_7DB` trong `mail-worker/src/init/init.js` (idempotent):
- Tạo bảng `label` (`label_id`, `user_id`, `name`, `color`, `sort`, `create_time`, `UNIQUE(user_id, name)`) + index `idx_label_user`.
- Tạo bảng nối `email_label` (`email_id`, `label_id`, `user_id`, `PRIMARY KEY(email_id, label_id)`) + index `idx_email_label_user_label`.
- Tạo bảng `filter_rule` (`rule_id`, `user_id`, `name`, `enabled`, `sort`, `match_json`, `action_json`, `create_time`) + index `idx_filter_rule_user`.
Key i18n mới:
- Backend (`mail-worker/src/i18n/{en,vi,zh}.js`): `emptyLabelName`, `labelNameTooLong`, `invalidLabelColor`, `labelLimit`, `labelNameExists`, `labelNotFound`, `emptyFilterRuleName`, `filterRuleNameTooLong`, `filterRuleLimit`, `invalidFilterRule`, `filterRuleValueTooLong`, `emptyFilterRuleCondition`, `emptyFilterRuleAction`, `filterRuleNotFound`.
- Frontend (`mail-vue/src/i18n/{en,vi,zh}.js`): `labels`, `createLabel`, `editLabel`, `renameOrColor`, `labelColor`, `labelNamePlaceholder`, `emptyLabelNameMsg`, `labelNameTooLongMsg`, `labelLimitMsg`, `deleteLabelConfirm`, `applyLabels`, `searchLabels`, `noLabelsFound`, `createNewLabel`, `create`, `apply`, `labelsUpdatedMsg`, `removeLabel`, `emptyLabelTitle`, `emptyLabelDesc`, `filterByLabel`, `filterMessagesLikeThese`, `filterRules`, `addFilterRule`, `editFilterRule`, `noFilterRules`, `filterRuleName`, `filterRuleNamePlaceholder`, `filterRuleLimitMsg`, `deleteFilterRuleConfirm`, `filterMatchTitle`, `filterMatchAllHint`, `filterAccountScope`, `allAddresses`, `filterFromContains`, `filterFromPlaceholder`, `filterToContains`, `filterToPlaceholder`, `filterSubjectContains`, `filterSubjectPlaceholder`, `filterBodyContains`, `filterBodyPlaceholder`, `filterBodyShort`, `filterHasAttachment`, `testFilterRule`, `filterTestResult`, `filterActionTitle`, `filterApplyLabels`, `selectLabelsPlaceholder`, `filterMarkRead`, `filterStar`, `filterMoveToSpam`, `filterMoveToTrash`, `filterForwardTo`, `filterForwardPlaceholder`, `filterStopProcessing`, `emptyFilterRuleNameMsg`, `emptyFilterRuleConditionMsg`, `emptyFilterRuleActionMsg`, `moveUp`, `moveDown` (0 ký tự `@` chưa escape).
Chi tiết thực hiện:
- **8.1 Sửa 2 lỗi Spam (`mail-worker/src/service/email-service.js`):**
  - `markSpam`: chỉ chuyển các thư nhận (`type === RECEIVE`) trong hội thoại sang `spam`; thư do chính user gửi giữ nguyên thư mục và vẫn hiển thị trong hội thoại.
  - `blockSender` & `unblockSender`: bỏ fallback `sourceRows = ownedRows`; không có thư nhận thì không chặn ai; đối chiếu bảng `account` của user để **không bao giờ chặn địa chỉ của chính user**.
- **8.2 Nhãn kiểu Gmail:**
  - Backend: API `/label/list` (kèm `unreadCount`), `/label/add`, `/label/set`, `/label/delete`, `/label/assign` (hỗ trợ `expandThread`, kiểm chặt `user_id` cả trên nhãn lẫn thư, tối đa 50 nhãn/user, tên ≤ 40 ký tự, 8 khoá màu cố định).
  - Lọc thư theo `labelId` trong `/email/list`, `/email/trash`, `/email/spam`, `/email/search` (kết hợp tìm kiếm và Thùng rác/Spam); đính kèm `labels` vào mọi danh sách thư & `star/list`; dọn `email_label` khi xoá vĩnh viễn (`permanentDelete`, `purgeExpiredTrash`, `physicsDelete`, `physicsDeleteUserIds`).
  - Frontend: 8 cặp token `--laca-label-<màu>` / `--laca-label-<màu>-bg` (sáng + tối, đạt tương phản ≥ 4.5:1) trong `style.css`; mục **Nhãn** ở menu trái (chấm màu, tên, số chưa đọc, `+` tạo mới, menu `⋯` sửa/xoá có xác nhận, cuộn gọn); trang `/label/:labelId`; tối đa 3 chip nhãn + `+n` trên dòng thư; đủ nhãn kèm `×` gỡ nhanh trong khung đọc; popover **Gắn nhãn** (tick + tìm + tạo nhãn mới) ở thanh chọn nhiều thư và khung đọc thư (không dùng `el-tooltip` trong trigger dropdown/popover).
- **8.3 Quy tắc lọc cho từng user:**
  - Backend: API `/filterRule/list`, `/filterRule/add`, `/filterRule/set`, `/filterRule/reorder`, `/filterRule/delete`, `/filterRule/test` (đếm số thư khớp trong 50 thư gần nhất, không áp hành động). Tối đa 30 quy tắc/user, chuỗi ≤ 200 ký tự, so sánh không phân biệt hoa thường (không dùng regex user nhập), kiểm quyền sở hữu `labelIds` & `accountId`.
  - Thực thi quy tắc trong `mail-worker/src/email/email.js` (và thư nội bộ `HandleOnSiteEmail`) sau khi lưu thư và sau bước chặn người gửi, theo `sort`, lỗi từng quy tắc chỉ ghi log không làm mất thư; hỗ trợ gắn nhãn, đánh dấu đã đọc, gắn sao, chuyển Spam/Thùng rác, dừng xét quy tắc sau, và chuyển tiếp qua `emailService.send` (kiểm quyền `email:send` của role + tính hạn mức gửi + bỏ qua nếu spam/auto-submitted/`List-Id`/`Precedence: bulk`/tự gửi vòng).
  - Đã ghi chú trong `docs/deploy.md` mục 6 về yêu cầu xác minh địa chỉ đích với Cloudflare Send Email.
  - Frontend: khối **Quy tắc lọc** trong Cài đặt (bật/tắt, lên/xuống đổi thứ tự, sửa, xoá, hộp thoại 2 phần Khi thư khớp / Thì làm + nút Thử với thư gần đây); mục **Lọc thư giống thế này** trong menu `⋯` ở khung đọc thư tự mở hộp thoại điền sẵn người gửi.
Kiểm tra:
- `esbuild` kiểm tra cú pháp 15 file backend mới/sửa: `PHASE8_BACKEND_ESBUILD_OK`
- `cd mail-worker && unset NODE_EXTRA_CA_CERTS SSL_CERT_FILE && npx vitest run`: `Test Files 7 passed (7) | Tests 61 passed (61)` (`index.spec.js`: 6, `phase1-security.spec.js`: 21, `phase3-mailbox.spec.js`: 11, `phase4-compose.spec.js`: 7, `phase6-signature.spec.js`: 7, `phase7-signature-upgrade.spec.js`: 3, `phase8-labels-filters.spec.js`: 6)
- `cd mail-vue && pnpm run build`: thành công — `✓ built in 6.36s`
- Kiểm tra tĩnh: 0 ký tự `@` chưa escape trong `mail-vue/src/i18n/{en,vi,zh}.js`; 0 `v-perm` trên `<el-tooltip>`.
Cần duyệt: không có (không cài thêm package, không xoá file).
Việc chủ dự án phải tự làm:
1. Sau khi deploy bản mới, gọi `POST /api/init` với header `x-init-secret` để chạy migration `v3_7DB` (tạo các bảng `label`, `email_label`, `filter_rule`).
2. Nếu dùng hành động chuyển tiếp trong Quy tắc lọc với Cloudflare Email Sending, đảm bảo địa chỉ đích đã được xác minh trong Cloudflare Email Routing (xem `docs/deploy.md` mục 6).


## PHASE 9 READY FOR REVIEW
Thời gian: 2026-12-16 15:41
Đã làm: 9.1, 9.2 và 3 mục N1, N2, N3 của `PHASE 8 APPROVED`.
Chưa làm / lệch plan (lý do): Không có.
File đã sửa:
- mail-worker/src/const/constant.js
- mail-worker/src/entity/role.js
- mail-worker/src/entity/user.js
- mail-worker/src/init/init.js
- mail-worker/src/hono/webs.js
- mail-worker/src/index.js
- mail-worker/src/email/email.js
- mail-worker/src/service/email-service.js
- mail-worker/src/service/filter-rule-service.js
- mail-worker/src/service/role-service.js
- mail-worker/src/service/user-service.js
- mail-worker/src/i18n/en.js
- mail-worker/src/i18n/vi.js
- mail-worker/src/i18n/zh.js
- mail-vue/src/style.css
- mail-vue/src/components/email-scroll/index.vue
- mail-vue/src/components/shadow-html/index.vue
- mail-vue/src/layout/aside/index.vue
- mail-vue/src/views/content/index.vue
- mail-vue/src/views/setting/index.vue
- mail-vue/src/views/role/index.vue
- mail-vue/src/views/user/index.vue
- mail-vue/src/i18n/en.js
- mail-vue/src/i18n/vi.js
- mail-vue/src/i18n/zh.js
File mới:
- mail-worker/src/utils/mime-builder.js
- mail-worker/src/service/export-service.js
- mail-worker/src/api/export-api.js
- mail-worker/src/service/storage-service.js
- mail-worker/test/phase9-export-quota.spec.js
- mail-vue/src/request/export.js
Migration mới: `v3_8DB` trong `mail-worker/src/init/init.js` (idempotent):
- `ALTER TABLE role ADD COLUMN storage_limit INTEGER NOT NULL DEFAULT 0;` (MB, `0` = không giới hạn).
- `ALTER TABLE user ADD COLUMN storage_used INTEGER NOT NULL DEFAULT 0;` (byte).
Key i18n mới:
- Backend (`mail-worker/src/i18n/{en,vi,zh}.js`): `storageQuotaExceeded`.
- Frontend (`mail-vue/src/i18n/{en,vi,zh}.js`): `downloadEml`, `dataSection`, `exportEmailsBtn`, `exportSummary`, `exportNoEmails`, `exportSuccessMsg`, `exportFailedMsg`, `loading`, `storageUsage`, `storageNearFullWarn`, `storageFullWarn`, `storageLimitMb`, `storageLimitHint`, `tabStorage` (0 ký tự `@` chưa escape).
Chi tiết thực hiện:
- **Phase 8 Follow-up (N1, N2, N3):**
  - **N1 (`email-scroll/index.vue`):** Ở màn hình hẹp `<= 640px` (gồm 375px), dòng thư chỉ hiện 1 chip nhãn (`max-width: 72px`) + `+n` để giữ rộng khoảng hiển thị cho tiêu đề.
  - **N2 (`filter-rule-service.js`):** Escape `& < > "` bằng `escapeHtmlText` trước khi bọc `<pre>` khi chuyển tiếp thư chỉ có `text/plain`.
  - **N3 (`shadow-html/index.vue`, `style.css`):** Bỏ lớp phủ xám mờ `--message-block-color` trong dark mode; với thư HTML đơn giản không tự đặt màu chữ/nền/bảng thì render trong suốt kèm chữ sáng `#e4e4e7` (không còn dải xám nhạt cắt ngang), còn thư HTML giàu định dạng (newsletter, bảng, chữ ký có màu inline) vẫn nằm gọn trên thẻ trắng có padding dễ đọc.
- **9.1 Xuất thư `.eml` / mbox:**
  - Bộ dựng MIME thuần JS (`mail-worker/src/utils/mime-builder.js`, không cài thêm package): dựng đủ `From`, `To`, `Cc` (tuyệt đối không ghi `Bcc` cho thư nhận), `Subject` mã hoá RFC 2047 UTF-8 Base64, `Date` RFC 5322, `Message-ID`, `In-Reply-To`, `References`; `multipart/mixed` → `multipart/related` (ảnh nhúng `cid:`) → `multipart/alternative` (text + html), đính kèm đọc từ R2/KV/S3 mã hoá base64 xuống dòng 76 ký tự; định dạng `mboxrd` (dòng `From ` + escape `>From `).
  - API (`export-api.js` + `export-service.js`): `GET /email/export/eml?emailId=`, `GET /email/export/count?folder=&labelId=`, `GET /email/export/mbox?folder=&labelId=&page=&size=` (tối đa 500 thư/tệp, kiểm quyền sở hữu chặt theo `userId`).
  - Giao diện: menu `⋯` trong khung đọc thư thêm **Tải xuống (.eml)**; Cài đặt thêm khối **Dữ liệu** chọn thư mục hoặc nhãn, báo trước số thư & số tệp `.mbox` sẽ tải.
- **9.2 Hạn mức dung lượng lưu trữ (`v3_8DB`):**
  - `storage-service.js`: tính dung lượng = độ dài UTF-8 của `content` + `text` + `attachments.size` (kể cả Thùng rác & Spam); cập nhật `user.storage_used` khi nhận thư ngoài (`email.js`), nhận nội bộ (`HandleOnSiteEmail`), gửi thư (`send`), và giảm khi xoá vĩnh viễn (`permanentDelete`, `purgeExpiredTrash`, `physicsDelete`); cron hằng ngày (`0 16 * * *`) gọi `recalculateAllUsersStorage` sửa lệch.
  - Thực thi hạn mức: vượt hạn mức từ chối thư đến (`message.setReject(t('storageQuotaExceeded'))` tiếng Anh) và chặn gửi (HTTP 403 i18n); vẫn đọc, xoá, xuất thư bình thường; `storage_limit = 0` là không giới hạn.
  - Giao diện: thanh dung lượng ở cuối menu trái (`aside/index.vue`) đổi màu cảnh báo từ 90% và đỏ khi đạt 100%; trang Role (`views/role/index.vue`) thêm ô **Dung lượng (MB)** + cột hiển thị; trang Người dùng (`views/user/index.vue`) thêm cột **Dung lượng**.
Kiểm tra:
- `esbuild` kiểm tra cú pháp 18 file backend mới/sửa: `PHASE9_BACKEND_ESBUILD_OK`
- `cd mail-worker && unset NODE_EXTRA_CA_CERTS SSL_CERT_FILE && npx vitest run`: `Test Files 8 passed (8) | Tests 64 passed (64)` (`index.spec.js`: 6, `phase1-security.spec.js`: 21, `phase3-mailbox.spec.js`: 11, `phase4-compose.spec.js`: 7, `phase6-signature.spec.js`: 7, `phase7-signature-upgrade.spec.js`: 3, `phase8-labels-filters.spec.js`: 6, `phase9-export-quota.spec.js`: 3)
- `cd mail-vue && pnpm run build`: thành công — `✓ built in 6.39s`
- Kiểm tra tĩnh: 0 ký tự `@` chưa escape trong `mail-vue/src/i18n/{en,vi,zh}.js`; 0 `v-perm` trên `<el-tooltip>`.
Cần duyệt: không có (không cài thêm package, không xoá file).
Việc chủ dự án phải tự làm:
1. Sau khi deploy bản mới, gọi `POST /api/init` với header `x-init-secret` để chạy migration `v3_8DB` (thêm `role.storage_limit` và `user.storage_used`).






## PHASE 9 READY FOR REVIEW (round 2)

Đã sửa toàn bộ các mục yêu cầu trong `docs/plan/REVIEW.md` mục **PHASE 9 CHANGES REQUESTED** (R1, R2 và N1):

File đã sửa ở round 2:
- `mail-worker/src/init/init.js`
- `mail-worker/src/service/export-service.js`
- `mail-worker/src/api/export-api.js`
- `mail-worker/test/phase9-export-quota.spec.js`
- `mail-vue/src/request/export.js`
- `mail-vue/src/views/setting/index.vue`
- `mail-vue/src/views/user/index.vue`
- `mail-vue/src/i18n/en.js`
- `mail-vue/src/i18n/vi.js`
- `mail-vue/src/i18n/zh.js`

Chi tiết sửa:
- **R1 (`mail-worker/src/init/init.js`):** Import `storageService` và gọi `await storageService.recalculateAllUsersStorage(c)` ở cuối `v3_8DB(c)` (idempotent). Ngay sau `POST /api/init`, `user.storage_used` được tính sẵn từ toàn bộ thư và đính kèm hiện có mà không phải chờ cron hằng ngày.
- **R2 (`export-service.js`, `export-api.js`, `request/export.js`, `views/setting/index.vue`, `mail-vue/src/i18n/{en,vi,zh}.js`):**
  - Giới hạn mỗi tệp `.mbox` ở tối đa **500 thư HOẶC ~25 MB tổng `attachments.size`** (`MAX_MBOX_ATT_BYTES = 25 * 1024 * 1024`), luôn đưa thư đầu tiên vào tệp ngay cả khi riêng thư đó vượt 25 MB để không bao giờ bị kẹt.
  - Chuyển từ `page`/`OFFSET` sang cursor `afterId` (`e.email_id > ? ORDER BY e.email_id ASC LIMIT ?` với `size + 1`), trả header `X-Export-Next-After` (chuỗi rỗng `""` khi đã hết) và `Access-Control-Expose-Headers: Content-Disposition, X-Export-Count, X-Export-Total, X-Export-Next-After`.
  - Stream phản hồi `.mbox` qua `ReadableStream` (`pull()` xử lý từng thư một và tải đính kèm riêng của đúng thư đó rồi giải phóng ngay, không còn giữ toàn bộ 500 thư + đính kèm + base64 cùng lúc trong RAM).
  - `/email/export/count` trả thêm `totalAttBytes` và `minFiles` (tính theo cả số thư và tổng dung lượng đính kèm); cập nhật câu i18n `exportSummary` sang dạng "ít nhất {files} tệp" / "at least {files} file(s)" / "至少 {files} 个文件".
  - Frontend (`downloadMbox` + `handleExportMbox`) đọc `X-Export-Next-After` và tự động tải tuần tự `-part1`, `-part2`, … cho tới khi rỗng.
- **N1 (`mail-vue/src/views/user/index.vue`):** Mở rộng cột **Dung lượng** lên `min-width="175"` và cho phép `.storage-cell` xuống dòng gọn (`white-space: normal; word-break: break-word; line-height: 1.35;`) để không bị cắt/chạm vào nhãn trạng thái trên màn hình 1280px tiếng Việt.
- **Test bổ sung (`mail-worker/test/phase9-export-quota.spec.js`):**
  - Test R1: seed thư + đính kèm với `storage_used = 0`, gọi `POST /api/init`, kiểm tra `storage_used` khớp chính xác tổng byte.
  - Test R2: seed 3 thư mỗi thư có đính kèm `size = 15 * 1024 * 1024` (15 MB), lặp gọi `GET /api/email/export/mbox?folder=inbox&afterId=...&part=...` theo header `X-Export-Next-After` cho tới rỗng → xác nhận tách thành 3 tệp (`-part1.mbox`..`-part3.mbox`), đủ 3 thư, 0 trùng, 0 thiếu.

Kiểm tra:
- `node --check mail-worker/src/init/init.js mail-worker/src/service/export-service.js mail-worker/src/api/export-api.js`: `node-syntax-check-ok`
- `cd mail-worker && unset NODE_EXTRA_CA_CERTS SSL_CERT_FILE && npx vitest run`: `Test Files 8 passed (8) | Tests 66 passed (66)` (`phase9-export-quota.spec.js`: 5/5 passed)
- `cd mail-vue && pnpm run build`: thành công — `✓ built in 6.63s`
- Kiểm tra tĩnh: 0 ký tự `@` chưa escape trong `mail-vue/src/i18n/{en,vi,zh}.js`; 0 `v-perm` trên `<el-tooltip>`.

Cần duyệt: không có (không cài thêm package, không xoá file).
Việc chủ dự án phải tự làm:
1. Sau khi deploy bản mới, gọi `POST /api/init` với header `x-init-secret` để chạy migration `v3_8DB` (thêm `role.storage_limit`, `user.storage_used` và tự động backfill dung lượng hiện có).

## PHASE 10 READY FOR REVIEW
Thời gian: 2026-12-17 11:25
Đã làm: 10.1 (Thông báo đẩy Web Push — `v3_9DB`), 10.2 (Trình soạn thư tiếng Việt TinyMCE)
Chưa làm / lệch plan (lý do): không có (đầy đủ 10.1 và 10.2 theo plan; bổ sung thêm `GET /email/detail` kiểm quyền sở hữu để `notificationclick` mở đúng thư kể cả khi mở tab mới trực tiếp tới `/message?emailId=...`).
File đã sửa:
- `docs/deploy.md`
- `mail-worker/src/entity/user.js`
- `mail-worker/src/init/init.js`
- `mail-worker/src/hono/webs.js`
- `mail-worker/src/email/email.js`
- `mail-worker/src/service/email-service.js`
- `mail-worker/src/api/email-api.js`
- `mail-worker/src/service/user-service.js`
- `mail-worker/src/i18n/en.js`
- `mail-worker/src/i18n/vi.js`
- `mail-worker/src/i18n/zh.js`
- `mail-vue/vite.config.js`
- `mail-vue/src/request/email.js`
- `mail-vue/src/views/content/index.vue`
- `mail-vue/src/views/setting/index.vue`
- `mail-vue/src/components/tiny-editor/index.vue`
- `mail-vue/src/i18n/en.js`
- `mail-vue/src/i18n/vi.js`
- `mail-vue/src/i18n/zh.js`
File mới:
- `mail-worker/src/utils/web-push.js`
- `mail-worker/src/entity/push-subscription.js`
- `mail-worker/src/service/push-service.js`
- `mail-worker/src/api/push-api.js`
- `mail-worker/test/phase10-push.spec.js`
- `mail-vue/public/push-sw.js`
- `mail-vue/public/tinymce/langs/vi.js`
- `mail-vue/src/request/push.js`
Migration mới: `v3_9DB` trong `mail-worker/src/init/init.js` (idempotent):
- `CREATE TABLE IF NOT EXISTS push_subscription (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, ua TEXT NOT NULL DEFAULT '', create_time DATETIME DEFAULT CURRENT_TIMESTAMP)` + index `idx_push_subscription_user(user_id)`.
- `ALTER TABLE user ADD COLUMN push_hide_content INTEGER NOT NULL DEFAULT 0;` (bọc trong `try/catch`).
Key i18n mới:
- Backend (`mail-worker/src/i18n/{en,vi,zh}.js`): `pushNotConfigured`, `pushInvalidSubscription`, `pushNoSubscription`, `pushTestTitle`, `pushTestBody`.
- Frontend (`mail-vue/src/i18n/{en,vi,zh}.js`): `notificationsSection`, `pushEnableDevice`, `pushDeviceDesc`, `pushUnsupportedDesc`, `pushBlockedDesc`, `pushHideContentLabel`, `pushHideContentDesc`, `pushTestLabel`, `pushSendTestBtn`, `pushEnabledMsg`, `pushDisabledMsg`, `pushPermissionDeniedMsg`, `pushToggleErrorMsg`, `pushTestSentMsg`, `pushTestExpiredMsg`, `pushTestFailedMsg`.
Chi tiết thực hiện:
- **10.1 Web Push (`web-push.js`, `push-service.js`, `push-api.js`, `push-sw.js`):**
  - Thuần `crypto.subtle` không cài thêm package: mã hoá `aes128gcm` theo RFC 8291 (ECDH P-256 + HKDF + AES-128-GCM + header RFC 8188 86 byte) và ký JWT VAPID ES256 theo RFC 8292.
  - Tự ẩn hoàn toàn tính năng khi chưa cấu hình đủ `vapid_public_key`, `vapid_private_key`, `vapid_subject`; đã hướng dẫn tạo khoá bằng Node WebCrypto và thiết lập secret trong `docs/deploy.md`.
  - API `/push/config`, `/push/subscribe`, `/push/unsubscribe` (và `DELETE /push/subscribe`), `/push/test`: kiểm quyền sở hữu theo `user_id` (user khác không huỷ được subscription của người khác — HTTP 403), tự xoá subscription khi Push Service trả 404/410.
  - Kích hoạt gửi thông báo qua `waitUntil` trong `email.js` (thư ngoài) và `email-service.js` (`HandleOnSiteEmail`, thư nội bộ) **chỉ cho thư chưa đọc nằm trong `inbox`** (bỏ qua Spam, Thùng rác và thư đã bị quy tắc lọc đánh dấu đã đọc). Payload chỉ gồm `sender`, `subject` (cắt 120 ký tự) và `emailId`; khi bật **Ẩn nội dung** chỉ gửi `{ hidden: true, emailId }` và Service Worker hiển thị `"Thư mới"` / `"New email"` / `"新邮件"`.
  - `mail-vue/public/push-sw.js` xử lý `push` và `notificationclick` mở `/message?emailId=...`, nạp qua `workbox.importScripts: ['/push-sw.js']` trong `mail-vue/vite.config.js` (giữ nguyên cấu hình workbox, không cache thêm gì); `views/content/index.vue` hỗ trợ nạp thư theo `route.query.emailId` qua `GET /email/detail`.
  - Trang Cài đặt thêm card **Thông báo** (chỉ hiện khi server có VAPID): công tắc bật thông báo trên thiết bị này (xin quyền khi bật, báo rõ khi trình duyệt chặn hoặc không hỗ trợ), tuỳ chọn ẩn nội dung, nút **Gửi thử**.
- **10.2 Trình soạn thư tiếng Việt (TinyMCE):**
  - Tạo `mail-vue/public/tinymce/langs/vi.js` định dạng `tinymce.addI18n('vi', {...})` dịch đủ 424/424 key từ `zh_CN.js` (+ `URL`), không tải tài nguyên ngoài.
  - `mail-vue/src/components/tiny-editor/index.vue` map `vi` → `'vi'` trong `language` computed; giữ nguyên hoàn toàn bộ lọc `PreInit` của 7.1.
Kiểm tra:
- `esbuild` kiểm cú pháp 11 file backend: `PHASE10_ESBUILD_OK`
- `node --check` 11 file backend + `push-sw.js` + `tinymce/langs/vi.js`: `ALL_SYNTAX_OK`
- `cd mail-worker && unset NODE_EXTRA_CA_CERTS SSL_CERT_FILE && npx vitest run`: `Test Files 9 passed (9) | Tests 72 passed (72)` (`phase10-push.spec.js`: 6/6 passed — khớp byte-từng-byte vector RFC 8291 Section 5, JWT VAPID ES256, ẩn khi thiếu VAPID, chống huỷ chéo user 403, tự xoá khi 410, lọc chỉ inbox chưa đọc & `pushHideContent`, ownership `/email/detail`)
- `cd mail-vue && pnpm run build`: thành công — `✓ built in 8.32s`; `mail-worker/dist/sw.js` có `importScripts("/push-sw.js")` (precache vẫn đúng 2 mục như cũ); `dist/push-sw.js` và `dist/tinymce/langs/vi.js` đều có mặt.
- Kiểm tra tĩnh: `FE en-vi: [] en-zh: []`, `BE en-vi: [] en-zh: []`, 0 ký tự `@` chưa escape, 0 `v-perm` trên `<el-tooltip>`, `tinymce/langs/vi.js` thiếu 0/424 key so với `zh_CN.js`.
Cần duyệt: không có (không cài thêm package, không xoá file).
Việc chủ dự án phải tự làm:
1. Sau khi deploy bản mới, gọi `POST /api/init` với header `x-init-secret` để chạy migration `v3_9DB` (tạo bảng `push_subscription` và thêm `user.push_hide_content`).
2. (Tuỳ chọn, để bật thông báo đẩy) Tạo cặp khoá VAPID theo hướng dẫn trong `docs/deploy.md` mục 1.3 và chạy `npx wrangler secret put vapid_public_key`, `vapid_private_key`, `vapid_subject`.

## PHASE 10 READY FOR REVIEW (round 2)
Thời gian: 2026-12-17 13:36

Đã sửa đầy đủ các mục yêu cầu trong `docs/plan/REVIEW.md` mục **PHASE 10 CHANGES REQUESTED** (R1, R2 và N1):

File đã sửa ở round 2:
- `mail-vue/src/views/content/index.vue`
- `mail-vue/src/request/push.js`
- `mail-vue/src/layout/header/index.vue`
- `mail-worker/src/service/push-service.js`
- `mail-worker/test/phase10-push.spec.js`

Chi tiết sửa:
- **R1 (`mail-vue/src/views/content/index.vue`):**
  - Khởi tạo `emailStore.contentData.email = {}` ngay trong setup nếu giá trị hiện tại là `null`/không phải object (trường hợp trình duyệt mới chưa từng mở thư nào).
  - Thêm `loadingDetail` và `hasEmail`: chỉ render các nút thao tác (`isStar`, nhãn, phản hồi…) và thân thư khi đã có `emailId`, hiện trạng thái `<loading />` trong lúc gọi `GET /email/detail`.
  - Dùng optional chaining ở `activeEmail.value?.cc/bcc/recipient`, `affectedThreadIds`, `readerTargetEmails` để không bao giờ phát sinh lỗi console trong lúc chuyển trang hoặc nạp dữ liệu.
- **R2 (`mail-vue/src/layout/header/index.vue`, `mail-vue/src/request/push.js`):**
  - Trong `clickLogout`, trước khi gọi `logout()` và xoá token, gọi `cleanupDevicePushOnLogout()`: lấy `navigator.serviceWorker.getRegistration()` → `reg.pushManager.getSubscription()`, nếu có thì gọi `POST /push/unsubscribe` (kèm `{ noMsg: true }`) rồi gọi `sub.unsubscribe()`. Mọi lỗi ở bước này đều được bắt im lặng để không bao giờ chặn việc đăng xuất.
- **N1 (`mail-worker/src/service/push-service.js`, `mail-worker/test/phase10-push.spec.js`):**
  - Thêm hàm `isAllowedPushEndpoint(endpoint)` giới hạn endpoint đăng ký Web Push chỉ cho các push service hợp lệ qua `https:` (cổng mặc định 443, không chứa thông tin đăng nhập): `fcm.googleapis.com`, `android.googleapis.com`, `web.push.apple.com`, `*.push.services.mozilla.com`, `*.notify.windows.com`, `*.push.apple.com`; từ chối host tuỳ ý với HTTP 400 để tránh dùng worker làm điểm chuyển tiếp request.
  - Bổ sung test Vitest cho danh sách host hợp lệ/bất hợp lệ và kiểm tra `POST /api/push/subscribe` từ chối `https://evil.example.com/ssrf-target` với HTTP 400.

Kiểm tra:
- `esbuild` kiểm cú pháp `mail-worker/src/service/push-service.js`: `PHASE10_R2_ESBUILD_OK`
- `cd mail-worker && unset NODE_EXTRA_CA_CERTS SSL_CERT_FILE && npx vitest run`: `Test Files 9 passed (9) | Tests 73 passed (73)` (`phase10-push.spec.js`: 7/7 passed)
- `cd mail-vue && pnpm run build`: thành công — `✓ built in 8.34s`

Cần duyệt: không có (không cài thêm package, không xoá file).
Việc chủ dự án phải tự làm:
1. Sau khi deploy bản mới, gọi `POST /api/init` với header `x-init-secret` để chạy migration `v3_9DB`.
2. (Tuỳ chọn, để bật thông báo đẩy) Tạo cặp khoá VAPID theo hướng dẫn trong `docs/deploy.md` mục 1.3 và cài secrets `vapid_public_key`, `vapid_private_key`, `vapid_subject`.
