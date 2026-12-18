# REVIEW — Claude Code ghi kết quả review vào đây

Mỗi phase một mục, dòng đầu là `## PHASE <n> APPROVED` hoặc `## PHASE <n> CHANGES REQUESTED`.

## PHASE 1 CHANGES REQUESTED
Thời gian: 2026-12-15 12:40
Reviewer đã chạy lại: `npx vitest run` cho 17/17 pass, `pnpm run build` thành công, đọc toàn bộ diff.

### Đạt, không cần sửa
- 1.1: `jwt_secret` đã ra khỏi `wrangler.toml` và `wrangler-test.toml`. `docs/deploy.md` rõ ràng.
- 1.2: `POST /api/init` kèm header, so sánh thời gian hằng, GET cũ có cảnh báo.
- 1.3: token Telegram có `purpose` và `exp`. `security.js` từ chối token có `purpose`. `user-context.getToken` chỉ chạy sau `security.js` nên an toàn. `verifyToken` thêm kiểm `exp` và kiểm tra thiếu secret, tốt.
- 1.4: kiểm chữ ký Svix đúng: đọc body thô, lệch timestamp tối đa 5 phút, nhiều chữ ký `v1`, so sánh thời gian hằng, chưa cấu hình secret thì trả 401.
- Key i18n đủ en/vi/zh. Axios xử lý 429.

### Bắt buộc sửa

**R1. Bộ đếm giới hạn số lần thử không được dùng KV. Chuyển sang D1 với một câu lệnh tăng nguyên tử.**
(Lỗi gốc nằm ở plan: plan chỉ định KV. Reviewer nhận phần đó.)

`utils/rate-limit.js` đang đọc, cộng rồi ghi lại vào KV. Trên Cloudflare thật, cách này có ba vấn đề:
1. **Không nguyên tử.** N request song song cùng đọc `count = 9` rồi cùng ghi `10`, nên kẻ tấn công gửi song song là vượt giới hạn 10 lần.
2. **KV đồng bộ chậm,** có thể tới khoảng 60 giây giữa các vùng, nên bộ đếm bị trễ.
3. **KV chỉ nhận khoảng 1 lần ghi mỗi giây cho mỗi key.** Ghi nhanh hơn thì `kv.put` ném lỗi, nên người dùng bấm Gửi hai lần liền tay sẽ gặp lỗi 500. Đăng nhập đúng ngay sau một lần sai cũng có thể lỗi ở `kv.delete`.

Cách sửa:
- Thêm migration `v3_2DB` trong `init.js` (gọi sau `defRoleNameEn`):
  `CREATE TABLE IF NOT EXISTS rate_limit (rl_key TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at INTEGER NOT NULL)`.
- Tăng bộ đếm bằng **một** câu lệnh, `?1` = key, `?2` = giây hiện tại, `?3` = độ dài cửa sổ:
  ```sql
  INSERT INTO rate_limit (rl_key, count, reset_at) VALUES (?1, 1, ?2 + ?3)
  ON CONFLICT(rl_key) DO UPDATE SET
    count    = CASE WHEN reset_at <= ?2 THEN 1 ELSE count + 1 END,
    reset_at = CASE WHEN reset_at <= ?2 THEN ?2 + ?3 ELSE reset_at END
  RETURNING count, reset_at
  ```
  Đăng ký và gửi thư: `allowed = count <= limit`. Đăng nhập: giữ nguyên luồng hiện tại (kiểm bằng `SELECT`, ghi khi thất bại, xoá theo key khi đăng nhập đúng).
- **Bỏ qua khi lỗi (fail-open):** mọi lệnh DB của rate-limit bọc `try/catch`. Lỗi thì `console.error` rồi cho qua. Lý do: bản đã deploy nhưng chưa chạy `init` thì chưa có bảng, không được làm hỏng đăng nhập.
- Cron hằng ngày (`0 16 * * *`): `DELETE FROM rate_limit WHERE reset_at < ?now`. Bảng này chỉ là bộ đếm tạm, không phải dữ liệu người dùng, nên xoá hàng loạt ở đây được.
- Bỏ `KvConst.RATE_LIMIT` nếu không còn dùng.
- Cập nhật `test/phase1-security.spec.js`. Thêm test: 20 request **song song** (`Promise.all`) với giới hạn 10 thì đúng 10 request được phép. Thêm test: chưa có bảng `rate_limit` thì đăng nhập vẫn chạy.

### Không bắt buộc (làm nếu tiện)
- N1. `getClientIp`: bỏ fallback `x-forwarded-for`. Trên Cloudflare luôn có `cf-connecting-ip`, còn `x-forwarded-for` thì client tự đặt được.

### Ghi chú cho chủ dự án (không phải lỗi)
- Giới hạn theo email (5 lần sai trong 15 phút) đồng nghĩa người khác có thể cố tình nhập sai để khoá tạm tài khoản của bạn trong 15 phút. Đây là cái giá thường gặp của kiểu chống dò mật khẩu này.
- Link Telegram cũ (tạo trước bản này) sẽ không mở được nữa, do thiếu `purpose`.

Khi sửa xong, ghi `## PHASE 1 READY FOR REVIEW (round 2)` vào STATUS.md.

## PHASE 1 APPROVED
Thời gian: 2026-12-15 12:50 (round 2)
Reviewer đã chạy lại: `npx vitest run` cho 21/21 pass, esbuild kiểm 4 file backend đạt, đọc lại diff của round 2.

- R1 đạt: bộ đếm nằm trong D1 và tăng bằng một câu UPSERT nguyên tử (`RETURNING`). Mọi lệnh DB đều fail-open kèm `console.error`. Migration `v3_2DB` chạy lại được nhiều lần. Cron hằng ngày dọn bản ghi hết hạn. Đã có test 20 request song song và test khi thiếu bảng.
- N1 đạt: chỉ đọc `cf-connecting-ip`.
- Ghi nhận, không cần sửa: đăng nhập vẫn theo kiểu "kiểm trước, ghi sau khi sai", nên một loạt request bắn cùng lúc đúng ngưỡng có thể lọt vài lần thử. Sau loạt đó thì bị chặn. Chấp nhận được.
- `entity/rate-limit.js` hiện chưa được import, để sẵn cho sau này cũng được.

Phase 1 hoàn tất. **Chờ chủ dự án duyệt commit rồi mới làm Phase 2.**

## PHASE 2 CHANGES REQUESTED
Thời gian: 2026-12-15 14:20
Reviewer đã chạy lại: `pnpm run build` thành công. Đọc diff. Chạy app thật trên worker dev riêng (DB riêng), tự chụp inbox, settings (vi), users, sys-setting ở 1280px, inbox ở 375px, inbox dark, rê chuột vào dòng thư. Không trang nào cuộn ngang, console không có lỗi. Kiểm tĩnh: 389 key i18n đủ ở en/vi/zh, không có ký tự cú pháp vue-i18n, không có mã màu mới, không có câu chữ ghi cứng.

### Đạt
- 2.1 Trang Cài đặt chia 3 card, nhãn không còn xuống dòng, có Vùng nguy hiểm với nút danger plain. Đẹp.
- 2.2 Nút Soạn thư trên menu (desktop) và nút tròn nổi (mobile) đúng spec.
- 2.4 Thư chưa đọc in đậm kèm chấm. Rê chuột hiện nút nhanh thay chỗ thời gian. Checkbox chỉ hiện khi rê chuột hoặc khi đã chọn. Nhấn giữ trên mobile để chọn.
- 2.5, 2.6, 2.7, 2.8 đúng spec. Dark mode ổn.

### Bắt buộc sửa

**R1. `v-perm` gắn lên `el-tooltip` không có tác dụng, nên nút bị lộ cho người không có quyền.** Đây là lỗi mới do Phase 2 gây ra.
Directive `perm/perm.js` xoá `el` khi thiếu quyền, nhưng `el-tooltip` không render ra một phần tử gốc duy nhất, nên nút bên trong không bị xoá.
Đã tái hiện: user có role chỉ gồm `email:send` và `account:query` (không có `email:delete`), chọn 1 thư trong inbox thì thanh công cụ vẫn hiện nút Xoá và nút Đánh dấu đã đọc (`.icon-btn.delete` đếm được 2). Trước Phase 2 hai nút này bị ẩn đúng.
Bảy chỗ cần sửa:
- `components/email-scroll/index.vue` khoảng dòng 21 và 32 (`email:delete`)
- `views/content/index.vue` dòng 9 (`email:delete`), dòng 20, 25, 30 (`email:send`)
- `layout/account/index.vue` dòng 4 (`account:add`)

Cách sửa: chuyển `v-perm` vào **phần tử `<button>` bên trong** tooltip, hoặc dùng `v-if="... && hasPerm('...')"`. File `email-scroll` đã import sẵn `hasPerm`.
Sau khi sửa, `grep -rn -A4 "<el-tooltip" mail-vue/src | grep v-perm` phải không còn kết quả nào trỏ vào chính thẻ `el-tooltip`.
Kiểm thử bằng một role thiếu lần lượt `email:delete`, `email:send`, `account:add`: nút tương ứng phải biến mất ở inbox, khung đọc thư và cột tài khoản.

**R2. Bảng Người dùng ở 1280px tiếng Anh: tiêu đề cột "Settings" bị gãy thành "Settin / gs".** Cột `⋯` quá hẹp so với chữ tiêu đề. Sửa bằng cách cho cột đủ rộng để chứa tiêu đề, hoặc đặt `white-space: nowrap` cho tiêu đề. Kiểm cả hai ngôn ngữ en/vi và các bảng Vai trò, Mã mời.

### Không bắt buộc
- N1. Ở 375px, chấm chưa đọc dính sát chữ tiêu đề ("•Fwd: Test CC"). Nên chừa khoảng 6px.

### Ghi chú cho chủ dự án
- Thư mục `docs/plan/shots/phase2/` có 56 ảnh, khoảng 5MB. Reviewer đề xuất **không commit** các ảnh này vào git (chỉ để xem lúc review), hoặc thêm `docs/plan/shots/` vào `.gitignore`.

Khi sửa xong, ghi `## PHASE 2 READY FOR REVIEW (round 2)` vào STATUS.md.

## PHASE 2 APPROVED
Thời gian: 2026-12-15 14:30 (round 2)
Reviewer đã chạy lại: `pnpm run build` thành công. Chạy app thật trên worker dev riêng.

- R1 đạt: không còn `v-perm` nào gắn trên `el-tooltip`. Đã chuyển sang `v-if="hasPerm(...)"` ở cả 7 chỗ. Tái hiện lại với user thiếu `email:delete`: chọn thư xong thì nút Xoá và nút Đánh dấu đã đọc trên thanh công cụ đều không còn (đếm được 0), nút xoá nhanh trên dòng cũng không có.
- R2 đạt: tiêu đề bảng Người dùng ở 1280px en, 1280px vi và 375px en đều nằm trên một dòng (cao 23px), không cuộn ngang.
- N1 đạt.

Phase 2 hoàn tất. **Chờ chủ dự án duyệt commit rồi mới làm Phase 3.**

## PHASE 3 CHANGES REQUESTED
Thời gian: 2026-12-15 14:45
Reviewer đã chạy lại: `npx vitest run` 31/31 pass, `vite build --mode release` thành công. Chạy app thật trên worker dev riêng (DB riêng), gọi API bằng 4 user và chụp màn inbox, Thùng rác, Spam, Cài đặt, tìm kiếm, khung đọc hội thoại ở 1280px và 375px, cả en và vi.

**Đạt:**
- Mọi truy vấn mới đều lọc theo `userId`. User khác không xoá, khôi phục, xoá vĩnh viễn, đánh Spam hay đọc hội thoại của người khác được (mọi lệnh trả về 0). User thiếu `email:delete` gọi `DELETE /email/permanent` nhận 403.
- Xoá vĩnh viễn và cron dọn rác chỉ xoá file R2 khi không còn thư nào khác dùng chung `key`, nên không làm hỏng file đính kèm của thư đã chuyển tiếp. Cron bỏ qua thư cũ có `del_time` NULL.
- Migration `v3_3DB` chạy lại được nhiều lần, không có thao tác phá dữ liệu.
- Thư bị chặn (theo cài đặt hệ thống hoặc danh sách chặn riêng) vào Spam, không chuyển tiếp sang Telegram hay email. Bỏ chặn khi "Không phải spam" chạy đúng.
- Tìm kiếm FTS chỉ trả thư của chính user, chuỗi lạ như `"zeb) OR *` không gây lỗi.
- Không cuộn ngang ở 375px, không lỗi console, câu chữ đủ en/vi.

### Phải sửa
**R1. Chế độ hội thoại: thao tác trên một dòng hội thoại chỉ áp dụng cho thư mới nhất, các thư cũ trong chuỗi hiện lại.**
Đã tái hiện: hội thoại 2 thư (id 16 và 22), inbox hiện 1 dòng `22 (2)`. Gọi `POST /email/batch {action:'delete', emailIds:[22]}` thì inbox hiện lại dòng `16: Invoice for December (1)`. Người dùng thấy như xoá không ăn. Cùng lỗi với: đánh Spam, đánh dấu đã đọc/chưa đọc trên dòng hội thoại, nút xoá nhanh trên dòng, và nút Xoá/Spam trong khung đọc hội thoại.
Cách sửa đề xuất (backend, một chỗ):
- `batch`, `markSpam`, `markNotSpam` nhận thêm `threadMode: 1` (hoặc `expandThread`). Khi có cờ này, server mở rộng `ownedIds` thành mọi thư của chính user có `COALESCE(thread_id, email_id)` thuộc tập thread của các id đó, `is_del = 0`, và cùng thư mục với thao tác (inbox với delete/spam/read, spam với notSpam). Vẫn lọc `user_id`.
- Frontend gửi cờ này khi danh sách đang ở chế độ hội thoại (inbox) và khi thao tác từ khung đọc hội thoại. Gắn sao thì giữ như hiện tại (chỉ thư mới nhất).
- Thêm test: hội thoại 2 thư, xoá theo dòng thì cả 2 vào Thùng rác và inbox không còn dòng nào của hội thoại đó; tương tự với Spam và đánh dấu đã đọc. Thêm một test chứng minh user khác gửi cờ này vẫn không đụng được thư của người kia.

### Không bắt buộc
- N1. Dòng hội thoại hiện in đậm theo trạng thái của thư mới nhất. Nếu thư cũ hơn chưa đọc mà thư mới nhất đã đọc thì dòng không in đậm. Gmail in đậm khi bất kỳ thư nào trong chuỗi chưa đọc. Có thể thêm `MAX(unread)` theo thread vào truy vấn danh sách.

Khi sửa xong, ghi `## PHASE 3 READY FOR REVIEW (round 2)` vào STATUS.md.

## PHASE 3 APPROVED
Thời gian: 2026-12-15 15:20 (round 2)
Reviewer đã chạy lại: `npx vitest run` 32/32 pass, `vite build --mode release` thành công. Chạy app thật trên worker dev riêng.

- R1 đạt: hội thoại 2 thư, đánh Spam theo dòng thì cả 2 thư vào Spam và inbox không còn dòng nào; "Không phải spam" đưa cả 2 về. Xoá qua `DELETE /email/delete?expandThread=1` thì cả 2 vào Thùng rác. User khác gửi `expandThread: true` vẫn nhận `affected: 0`.
- N1 đạt: chỉ đánh dấu đã đọc thư mới nhất thì dòng hội thoại vẫn in đậm vì thư cũ hơn chưa đọc.

### Ghi chú (không chặn, có thể làm ở Phase sau)
- Khi mở rộng theo hội thoại, `markSpam` cũng chuyển thư trả lời do chính user gửi (type gửi) sang thư mục spam. Thư đó vẫn hiện ở Đã gửi, nhưng biến khỏi khung đọc hội thoại cho tới khi bấm "Không phải spam". Có thể giới hạn `markSpam` mở rộng chỉ với thư nhận.
- `markSpam` với `blockSender` khi tất cả thư được chọn đều là thư gửi sẽ chặn chính địa chỉ của user. Nút Spam hiện chỉ có ở inbox nên khó gặp, nhưng nên bỏ phần `sourceRows = ownedRows` dự phòng.

Phase 3 hoàn tất. **Chờ chủ dự án duyệt commit rồi mới làm Phase 4.**

## PHASE 4 CHANGES REQUESTED
Thời gian: 2026-12-15 15:50
Reviewer đã chạy lại: `npx vitest run` 37/37 pass, `vite build --mode release` thành công. Chạy app thật trên worker dev riêng (`--test-scheduled`), gọi cron `*/5` bằng `/__scheduled`, gửi thư ngoài vào bằng `/cdn-cgi/handler/email`.

**Đạt:**
- Hẹn giờ gửi: thư hẹn vào mục Đã hẹn giờ, không hiện ở Đã gửi. Đến giờ, cron gửi đúng một lần, người nhận nội bộ nhận được, thư chuyển sang Đã gửi. User khác huỷ hẹn của người khác nhận `cancelled: 0`.
- Tự trả lời nội bộ: bob gửi cho alice thì nhận đúng một thư tự trả lời; gửi lần hai không nhận thêm (chống trùng 4 ngày chạy đúng). Thư tự trả lời có header `Auto-Submitted: auto-replied`.
- Giao diện Cài đặt (chữ ký, tự trả lời), menu Hẹn giờ gửi cạnh nút Gửi, trang Đã hẹn giờ: không cuộn ngang ở 1280px vi và 375px en, không lỗi console.

### Phải sửa
**R1. Tự trả lời bỏ qua toàn bộ kiểm tra quyền gửi, kể cả khi admin tắt gửi thư.**
`send()` với `isAutoReply` bỏ qua `send === CLOSE`, bỏ qua `sendType === 'ban'` và `sendType === 'internal'`. Plan chỉ yêu cầu **không trừ hạn mức**, không yêu cầu bỏ qua lệnh cấm.
Đã tái hiện: bật tự trả lời cho carol, admin đặt `send = 1` (tắt gửi). Gửi thư thường thì nhận 403 `Email sending feature is disabled`. Gửi một thư từ ngoài vào carol thì luồng tự trả lời vẫn chạy tiếp, chỉ dừng ở `Email sending service is not configured` vì máy test không có Resend. Trên production có Resend thì thư sẽ đi ra ngoài.
Hậu quả: user bị cấm gửi, hoặc chỉ được gửi nội bộ, vẫn gửi được thư ra ngoài tới bất kỳ ai gửi thư cho mình (kẻ gửi có thể giả địa chỉ `From`, gây backscatter và làm xấu uy tín tên miền).
Cách sửa: tự trả lời chỉ bỏ qua `rateLimit.assertSendAllowed` và phần kiểm tra/tăng `sendCount`. Vẫn phải tôn trọng `send === CLOSE`, `sendType === 'ban'`, `sendType === 'internal'` (chỉ trả lời nếu người gửi là địa chỉ nội bộ) và quyền `email:send` của role. Không đủ điều kiện thì bỏ qua im lặng (không ném lỗi ra luồng nhận thư). Thêm test cho ba trường hợp trên.

### Không bắt buộc
- N1. Trang Đã hẹn giờ ở 375px: tiêu đề bị cắt cụt ("Scheduled report for next we") thay vì có dấu "…". Thời gian bên phải hiện thời điểm tạo ("Just now"), dễ nhầm với giờ gửi; nên bỏ hoặc thay bằng giờ gửi.

### Cần chủ dự án duyệt (không phải lỗi)
- `wrangler.toml` thêm cron `*/5 * * * *`, tổng 3 cron cho worker này. Gói Free giới hạn 5 cron trên toàn tài khoản.

Khi sửa xong, ghi `## PHASE 4 READY FOR REVIEW (round 2)` vào STATUS.md.

## PHASE 4 APPROVED
Thời gian: 2026-12-15 16:00 (round 2)
Reviewer đã chạy lại: `npx vitest run` 38/38 pass, `vite build --mode release` thành công. Chạy app thật trên worker dev riêng.

- R1 đạt: admin tắt gửi thư, gửi một thư từ ngoài vào user đang bật tự trả lời thì không còn lần thử gửi tự trả lời nào (log không có dòng gửi). Khi bật gửi lại, tự trả lời nội bộ vẫn chạy: hai thư liên tiếp chỉ nhận đúng một thư tự trả lời.
- N1 đạt: trang Đã hẹn giờ ở 375px hiện giờ gửi ("Wed, Dec 16, 3:32 PM") thay cho giờ tạo, tiêu đề nằm gọn một dòng.

Phase 4 hoàn tất. **Chờ chủ dự án duyệt commit (kèm cron `*/5` trong `wrangler.toml`) rồi mới làm Phase 5.**

## PHASE 4 FOLLOW-UP (bắt buộc làm cùng Phase 5)

**F1 — Tự trả lời không bị tính hạn mức gửi** (`mail-worker/src/service/email-service.js:526, 606, 788`).
`isAutoReply` bỏ qua `rateLimit.assertSendAllowed` và `sendCount`. Dedup trong
`auto-reply-service.js` chỉ tính theo từng người gửi, nên kẻ xấu gửi N thư từ N địa chỉ giả
(không cần thật) sẽ làm hệ thống gửi N thư trả lời ra ngoài từ địa chỉ của user: dùng hết hạn
mức Resend/Cloudflare và biến hộp thư thành nguồn spam dội ngược (backscatter).
Cách sửa:
- Thêm hạn mức riêng cho tự trả lời: bộ đếm theo `userId` + ngày (D1 upsert như rate limit Phase 1,
  hoặc KV), mặc định tối đa 50 thư/ngày, vượt thì bỏ qua và ghi log, không báo lỗi.
- Đếm luôn tự trả lời vào `sendCount` của role khi role có giới hạn (`roleRow.sendCount`).
- Chỉ tự trả lời khi thư đến qua kiểm tra SPF/DKIM/DMARC: đọc header `Authentication-Results`
  (Cloudflare Email Routing có thêm), không có `dmarc=pass` hoặc `spf=pass` thì bỏ qua.
- Test: 51 thư từ 51 người gửi khác nhau → đúng 50 thư tự trả lời; thư thiếu `Authentication-Results`
  hoặc `spf=fail` → 0 thư tự trả lời.

**F1 bổ sung — `Authentication-Results` giả được** (`auto-reply-service.js` `hasPassingAuthResults`).
Người gửi tự thêm được header `Authentication-Results: x; spf=pass` vào thư, nên kiểm `.some(...)` trên
mọi header là vô tác dụng. Sửa:
- Chỉ tin header **trên cùng** (do hạ tầng nhận thư của mình thêm) và có authserv-id khớp cấu hình
  (biến `auth_serv_id` trong wrangler.toml, ghi vào docs/deploy.md cách xem giá trị thật từ một thư
  Cloudflare đã nhận). Không cấu hình thì không tự trả lời ra ngoài.
- Domain trong kết quả pass (`smtp.mailfrom=` / `header.from=`) phải khớp domain của người gửi.
- Test: thư có header giả ở dưới header thật `spf=fail` → 0 thư tự trả lời; authserv-id lạ → 0.

## PHASE 5 CHANGES REQUESTED
Thời gian: 2026-12-15 22:40
Đã kiểm: đọc diff 12 file; `npx vitest run` → 4 files / 44 tests pass.

Đạt: 5.1 dọn đính kèm (mặc định dry-run, chỉ quét `attachments/`, ảnh nhúng EMBED cũng có dòng
`attachments` nên không bị xoá nhầm), 5.2 test thật thay file mẫu, 5.3 docs/deploy.md, F1 phần
hạn mức 50 thư/ngày và tính vào `sendCount`.

**R1 — chưa làm mục "F1 bổ sung"** (ghi trong REVIEW.md ngay dưới F1): `hasPassingAuthResults`
vẫn dùng `.some(...)` trên mọi header `Authentication-Results`. Thư có header thật
`mx.cloudflare.net; spf=fail` ở trên và header tự chèn `x; spf=pass` ở dưới vẫn được tự trả lời.
`email.headers` (postal-mime) giữ thứ tự từ trên xuống, nên header đầu tiên là của hạ tầng nhận.
Sửa theo đúng 3 gạch đầu dòng của "F1 bổ sung": chỉ header trên cùng + authserv-id khớp
`env.auth_serv_id`; domain `smtp.mailfrom=`/`header.from=` khớp domain người gửi; thiếu cấu hình
thì không tự trả lời ra ngoài. Thêm 2 test đã nêu. Ghi vào docs/deploy.md cách lấy authserv-id thật
(xem header gốc của một thư đã nhận qua Cloudflare); nếu Cloudflare Email Routing không gắn
`Authentication-Results` cho worker thì ghi rõ điều đó trong STATUS.md, đừng đoán.

N1 (không chặn) — `cleanOrphanAttachments` luôn quét lại từ đầu với `maxKeys = 2000` và không lưu
cursor, nên bucket có hơn 2000 object thì phần sau không bao giờ được kiểm. Nếu tiện: lưu cursor vào
KV giữa các lần cron.

## PHASE 5 APPROVED
Thời gian: 2026-12-15 22:50
Đã kiểm: đọc diff vòng 2; `npx vitest run` → 4 files / 45 tests pass.
- R1 đạt: chỉ tin header `Authentication-Results` trên cùng, authserv-id phải khớp `auth_serv_id`,
  domain `smtp.mailfrom`/`header.from` phải khớp người gửi; `auth_serv_id` trống thì tắt tự trả lời
  ra ngoài. Có test header giả nằm dưới header thật `spf=fail`, authserv-id lạ, lệch domain.
- N1 đạt: cursor lưu KV giữa các lần cron, quét hết thì xoá cursor.
Lưu ý cho chủ dự án: mặc định `auth_serv_id = ""` nên **tự trả lời cho thư từ bên ngoài đang tắt**
cho tới khi điền giá trị thật (docs/deploy.md mục 3.1). Thư nội bộ vẫn tự trả lời bình thường.

## PHASE 6 CHANGES REQUESTED
Thời gian: 2026-12-16 00:10
Đã kiểm: đọc diff 24 file; `npx vitest run` → 5 files / 50 tests pass; build OK. Chạy worker riêng
(migration `v3_5DB` qua `POST /api/init` → success) + Playwright.

Đạt:
- API: lọc HTML đúng (giữ `<b>`, link https, logo PNG base64; bỏ `onerror`, `javascript:`, `<script>`,
  `<svg onload>`, `data:image/svg+xml`). User khác sửa/xoá/dùng chữ ký của alice → "Signature not found";
  đặt mặc định cho account của alice → "does not belong"; không thấy trong list; 210 KB → bị chặn.
- Cài đặt: 2 cột, danh sách + trình soạn + khối "Chữ ký mặc định" (2 ô chọn mỗi địa chỉ). en/vi,
  1280/375, dark: không cuộn ngang, không lỗi console.
- Soạn thư mới chèn chữ ký `Work` (có logo); menu bút đổi sang `Short` rồi về `Work`, luôn chỉ 1 khối;
  trả lời chèn `Short` (mặc định trả lời) **phía trên** phần trích dẫn.

**R1 — Bộ đếm KB và Xem trước sai khi mới mở trang** (`views/setting/index.vue` `selectSignature`,
`components/tiny-editor/index.vue`). Tái hiện: mở Cài đặt, chữ ký đầu tiên tự chọn, editor hiện nội dung
nhưng bộ đếm ghi `0.0 KB / 200 KB`, bấm "Xem trước" ra "chữ ký trống". Nguyên nhân: `selectSignature`
gọi `setContent` trong `nextTick` khi TinyMCE chưa `init` → `getContent()` trả '' và emit `change('')`;
sau đó `init` đặt `defValue` nhưng không emit. Sửa: trong `ed.on('init')` emit `change` sau khi
`setContent(props.defValue)` (hoặc `setContent` chờ `isInitialized`). Lưu vẫn đúng vì
`saveActiveSignature` đọc `getContent()`, nên đây là lỗi hiển thị.

N1 (không chặn) — Tooltip "Insert signature" của nút bút đè lên mục "Quản lý chữ ký..." khi menu mở
(ảnh compose-menu). Ẩn tooltip khi menu đang mở, hoặc dùng `title` như các nút ⋯ (xem commit 077fdc4).
N2 (không chặn) — Màn 375px: toolbar editor chữ ký bị cắt sau nút căn phải, nút link và ảnh phải vuốt
ngang mới thấy. Cho toolbar xuống dòng (`toolbar_mode: 'wrap'`) khi `compact`.

## PHASE 6 APPROVED
Thời gian: 2026-12-16 09:15
Đã kiểm: đọc diff vòng 2 (tiny-editor, write); build OK; chạy lại Playwright trên worker riêng.
- R1 đạt: mở Cài đặt, bộ đếm hiện `0.3 KB / 200 KB`, Xem trước có nội dung (không còn "chữ ký trống").
- N1 đạt: menu chữ ký mở, không còn tooltip đè "Manage signatures...".
- N2 đạt: 375px toolbar chữ ký xuống 2 dòng, thấy đủ nút link và ảnh.
- Hồi quy khung soạn thư (tiny-editor dùng chung): thư mới chèn `Work` có logo, đổi `Short` ↔ `Work`
  luôn 1 khối, trả lời chèn `Short` phía trên trích dẫn; en/vi, 1280/375, dark không cuộn ngang, 0 lỗi console.

## PHASE 7 APPROVED
Thời gian: 2026-12-16
Người review: Claude

Đã kiểm:
- `npx vitest run`: 6 file, 55/55 pass. `vite build --mode release` thành công.
- Đọc diff: `validateTemplateJson` kiểm khoá cho phép, layout/fontSize/màu hex, avatar chỉ raster base64, chặn
  `javascript:`/`vbscript:`/`data:` ở website và mạng xã hội, giới hạn 20 KB; update không gửi `templateJson`
  thì giữ nguyên giá trị cũ. Migration `v3_6DB` idempotent. Avatar nén ≤ 15 KB nên vừa 20 KB.
- Chạy thật (worker test riêng, đã tắt):
  - Chữ ký Gmail thật của chủ dự án vẫn giữ thanh ngăn 3px sau khi bật `table`/`code` và `extended_valid_elements`.
  - Toolbar gọn có Table, Table properties, Cell properties, HTML; nút HTML mở hộp mã nguồn.
  - Tạo từ mẫu: điền form + logo + 3 mạng xã hội, xem trước đúng cả 3 bố cục A/B/C; lưu ra chữ ký 15 KB có
    `width="1"` + `bgcolor` (thanh ngăn) và `template_json`; "Sửa bằng mẫu" mở lại form đã điền sẵn.
  - Đặt làm mặc định thư mới: khung soạn thư chèn đúng 1 khối chữ ký, 4 ảnh (logo + 3 icon), thanh ngăn hiện.
  - en/vi, 1280/375, dark: không cuộn ngang, 0 lỗi console.

Ghi chú (không chặn duyệt, làm khi tiện):
- N1. Dark mode: ô màu nhấn đen (`#18181b`) gần như biến mất trên nền tối; thêm viền 1px cho ô màu.
- N2. Dark mode: nút đang chọn của "Cỡ chữ" (el-radio-button) nền xám nhạt chữ trắng, tương phản thấp.
- N3. Màn 375px: nút soạn thư tròn nổi (FAB) đè lên hộp thoại "Tạo từ mẫu"; nên ẩn FAB khi có dialog mở
  hoặc hạ z-index của nó dưới lớp phủ dialog.

## PHASE 7 FOLLOW-UP APPROVED
Thời gian: 2026-12-16
Người review: Claude

Đã kiểm: build thành công; chụp hộp thoại "Tạo từ mẫu" ở light/dark, 1280/375, en/vi (worker test riêng, đã tắt).
- N1 đạt: ô màu đen có viền, thấy rõ trên nền tối; ô đang chọn vẫn nổi bật.
- N2 đạt: dark mode, nút "Cỡ chữ" đang chọn chữ đậm trên nền sáng, đọc rõ; light mode không đổi.
- N3 đạt: 375px, nút soạn thư nổi không còn đè lên hộp thoại.
- `append-to-body` không làm mất style của hộp thoại (bố cục 2 cột / xếp chồng giữ nguyên), không cuộn ngang, 0 lỗi console.

## PHASE 8 APPROVED
Thời gian: 2026-12-16
Người review: Claude

Đã kiểm:
- `npx vitest run`: 7 file, 61/61 pass. `vite build` thành công. Migration `v3_7DB` chạy trên DB test, trả `success`.
- API trên worker test (alice, bob, carol):
  - 8.1: alice trả lời thư của bob rồi đánh Spam cả hội thoại kèm chặn: thư nhận vào `spam`, thư alice gửi giữ
    nguyên thư mục; `user_block` chỉ có `bob@example.com`, không có địa chỉ của alice. Đánh Spam bắt đầu từ thư
    alice gửi cũng không chặn alice.
  - 8.2: màu ngoài 8 khoá và tên trùng bị từ chối. bob không gắn được nhãn của alice vào thư của mình, không gắn
    nhãn của mình vào thư của alice, không xoá được nhãn của alice. Lọc danh sách theo `labelId` đúng.
  - 8.3: quy tắc "người gửi chứa bob@" gắn nhãn + đánh dấu đã đọc + gắn sao + chuyển tiếp carol: thư bob gửi
    nhận đủ nhãn, đã đọc, có sao; carol nhận "Fwd: ...". carol đặt quy tắc chuyển ngược về alice: alice không
    nhận bản lặp (chặn vòng `isFilterForward` hoạt động). Quy tắc dùng nhãn của người khác, hoặc có khoá lạ
    (`regex`) bị từ chối. bob không đọc/xoá được quy tắc của alice. "Thử với thư gần đây" trả số đếm, không áp.
  - Chuyển tiếp theo quy tắc vẫn kiểm `email:send`, `sendType` của role và giới hạn gửi.
- Giao diện (1280/375, en/vi, sáng/tối): menu Nhãn, chip nhãn trên dòng thư, trang nhãn, khung đọc có chip `×`,
  hộp Gắn nhãn (tick + tìm + tạo mới), hộp tạo nhãn 8 màu, hộp Quy tắc lọc. Không cuộn ngang, 0 lỗi console.

Ghi chú (không chặn duyệt, làm khi tiện — có thể gộp vào Phase 9):
- N1. Màn 375px: 3 chip nhãn cùng hàng với tiêu đề làm tiêu đề chỉ còn vài chữ ("Rule te..."). Trên màn hẹp nên
  đưa chip xuống dòng riêng dưới tiêu đề, hoặc chỉ hiện 1 chip + `+n`.
- N2. `filter-rule-service.js`, chuyển tiếp: `<pre>${emailRow.text}</pre>` chèn text thô vào HTML không escape.
  Nên escape `& < > "` trước khi bọc `<pre>` (thư chỉ có text/plain mà chứa `<` sẽ hiển thị sai ở người nhận).
- N3. (có thể có từ trước, không do Phase 8) Dark mode, khung đọc thư: dòng nội dung "reply" có dải nền xám nhạt.
  Cần xem lại style nền của thân thư trong dark mode.

## PHASE 9 CHANGES REQUESTED
Thời gian: 2026-12-16
Người review: Claude Code

### Đã kiểm, đạt
- `npx vitest run`: 8 file, 64/64 pass. `vite build` thành công. `POST /api/init` (`v3_8DB`) trả `success`.
- Chạy thật trên worker test riêng (alice/bob/carol/admin):
  - **.eml:** thư tiếng Việt, có Cc, Bcc, đính kèm. Tải về `message/rfc822`, tên tệp UTF-8 đúng. `postal-mime` đọc lại đúng tiêu đề, người gửi, Cc, HTML, text, đính kèm (byte giống hệt bản gốc). Bản của người nhận **không có `Bcc`**; bản Đã gửi của người gửi có `Bcc` (đúng plan). bob tải thư của alice → 404.
  - **mbox:** Hộp thư 14 thư → 1 tệp `inbox.mbox`, 14 dòng `From `, tách từng thư và `postal-mime` đọc lại đúng (cả đính kèm). alice xuất theo nhãn của bob → "Label not found".
  - **Hạn mức:** nhận một thư tăng `storage_used` đúng 1007 byte; xoá vào Thùng rác không đổi; xoá vĩnh viễn giảm đúng 1007. Vượt hạn mức: thư nội bộ bob→alice bị trả (bản Đã gửi của bob ghi "Mailbox storage quota exceeded"), thư ngoài qua handler email bị từ chối (không có dòng nào trong DB), alice gửi bị 403 i18n; vẫn đọc, xoá, xuất được. `storage_limit = 0` gửi bình thường.
  - **Giao diện** (1280/375, en/vi, sáng/tối): thanh dung lượng menu trái (cam từ 90%), menu ⋮ khung đọc → "Tải xuống (.eml)" tải được ở cả 1280 và 375, khối "Dữ liệu" báo "14 thư — sẽ tải xuống 1 tệp" và tải được `inbox.mbox`, ô "Dung lượng (MB)" trong hộp sửa vai trò, cột Dung lượng ở trang Vai trò và Người dùng. Không cuộn ngang, 0 lỗi console.
  - **N1–N3 của Phase 8:** đạt. 375px chỉ còn 1 chip + `+3`, tiêu đề đủ chỗ; chuyển tiếp text/plain đã escape; dark mode không còn dải xám ở thân thư.

### Phải sửa
- **R1 — `storage_used` = 0 cho mọi thư cũ cho tới lần cron đầu tiên.** `v3_8DB` chỉ thêm cột với mặc định `0`, không tính lại. Sau khi deploy, mọi user hiện gần 0 (trên DB test: carol 5 thư nhận mà hiện 1.52 KB, alice thật là 3443 byte mà hiện 1555) và hạn mức không có tác dụng tới 16:00 UTC hôm sau. Sửa: cuối `v3_8DB` gọi `storageService.recalculateAllUsersStorage(c)` (chạy được nhiều lần, vô hại).
- **R2 — Xuất mbox đọc hết đính kèm của tối đa 500 thư vào bộ nhớ.** `loadAttachmentsWithBytes` giữ toàn bộ byte đính kèm, rồi `buildEml` nhân thêm base64 (~1,37 lần) và `chunks.join('')` thêm một bản nữa. Worker chỉ có 128 MB: thư mục có vài chục thư kèm tệp vài MB là worker chết (lỗi 1102), user không xuất được gì. Sửa:
  - Mỗi tệp mbox dừng khi đủ 500 thư **hoặc** tổng `attachments.size` của các thư đã lấy vượt ~25 MB (thư đầu tiên luôn được lấy dù lớn hơn).
  - Phân trang bằng con trỏ `afterId` (`email_id > ?` ORDER BY `email_id`) thay cho `page/offset`; trả `X-Export-Next-After` (rỗng khi hết). Frontend tải lần lượt `-part1`, `-part2`… theo con trỏ.
  - `count` vẫn trả tổng số thư; câu "sẽ tải xuống N tệp" đổi thành "ít nhất N tệp" hoặc tính theo cả dung lượng, miễn không hứa sai.
  - Test: 3 thư mỗi thư đính kèm 15 MB (giả lập `size`) → ra 2 tệp trở lên, không thư nào bị lặp hay bị sót.

### Ghi chú (không chặn duyệt, làm cùng nếu tiện)
- **N1:** trang Người dùng 1280px tiếng Việt, cột "Dung lượng" hẹp: "957.03 KB / 1.00 MB" bị cắt và dính vào badge "Đang hoạt động". Nới cột hoặc cho xuống dòng.

## PHASE 9 APPROVED
Thời gian: 2026-12-17
Người review: Claude Code (round 2)

- `npx vitest run`: 8 file, 66/66 pass. `vite build` thành công.
- **R1 đạt:** đặt `storage_used = 0` cho mọi user rồi gọi `POST /api/init` → tính lại ngay (admin 2125, alice 4459, bob 10902, carol 1594 byte), không phải chờ cron.
- **R2 đạt:** bob gửi alice 4 thư, mỗi thư đính kèm 7 MB byte ngẫu nhiên thật. `count` báo 18 thư, ~28 MB, "ít nhất 2 tệp". Tải theo con trỏ: `inbox-part1.mbox` (17 thư, 3 tệp lớn, next=78) rồi `inbox-part2.mbox` (1 thư, next rỗng). Tổng 18/18 thư, không trùng, không sót; `postal-mime` đọc lại cả 4 đính kèm, MD5 khớp từng byte. Không có lỗi bộ nhớ trong log worker.
- Giao diện: nút "Xuất thư (.mbox)" tải đủ 2 phần ở 1280 sáng và 375 tối, câu "18 thư — sẽ tải xuống ít nhất 2 tệp" đúng. 0 lỗi console, không cuộn ngang.
- **N1 đạt:** cột Dung lượng trang Người dùng đủ rộng, không còn dính badge.

Ghi chú (có từ trước Phase 9, không chặn): khi lưu đính kèm có tên tiếng Việt vào KV, wrangler cảnh báo header `CF-KV-Metadata`/`Content-Disposition` chứa ký tự ngoài ASCII. Nên mã hoá tên tệp theo `filename*=UTF-8''…` ở nơi ghi KV.

## PHASE 10 CHANGES REQUESTED
Thời gian: 2026-12-17
Người review: Claude Code

### Đã kiểm và đạt
- `npx vitest run`: 72/72 pass. `vite build --mode release` thành công; `dist/sw.js` có `importScripts("/push-sw.js")`, có `dist/push-sw.js` và `dist/tinymce/langs/vi.js`.
- `POST /api/init` (`v3_9DB`) chạy được: có bảng `push_subscription` (endpoint UNIQUE, index theo user) và cột `user.push_hide_content`.
- **Mã hoá kiểm độc lập:** gửi payload tiếng Việt + emoji qua `sendWebPush`, giải mã lại bằng một bản cài RFC 8291 riêng viết bằng `node:crypto` (ECDH + HKDF + AES-128-GCM) → khớp từng ký tự; header RFC 8188 đúng (rs 4096, idlen 65, delimiter 0x02). JWT VAPID verify bằng `node:crypto` → đúng `alg ES256`, `aud` = origin endpoint, `exp` 12h, `k` khớp public key.
- **Chạy thật trên worker test** (receiver HTTP giả lập push service, giải mã từng request nhận được):
  - "Gửi thử" → 1 request, payload test. bob gửi alice → 1 request, `sender`/`subject`/`emailId` đúng thư trong DB. Thư ngoài (`/cdn-cgi/handler/email`) → 1 request.
  - bob gửi carol → alice không nhận gì. Quy tắc lọc đánh dấu đã đọc → không gửi. Người gửi bị chặn (thư vào Spam) → không gửi.
  - Bật "Ẩn nội dung" → payload chỉ còn `{hidden:true, emailId}`.
  - Endpoint trả 410 → subscription bị xoá, endpoint còn lại vẫn nhận. Endpoint `http:` hoặc key sai → 400. bob huỷ subscription của alice → 403, bob "Gửi thử" khi không có subscription → 400.
  - alice mở `/message?emailId=` của bob → server trả 404, không lộ nội dung.
- **Giao diện:** thẻ "Thông báo" ở 1280/375, en/vi, sáng/tối: không cuộn ngang, câu báo trình duyệt chặn hiển thị rõ, nút "Gửi thử" bị khoá khi chưa bật. Thẻ tự ẩn khi server chưa có VAPID.
- **10.2 TinyMCE tiếng Việt:** thanh công cụ ("In đậm", "Chèn/sửa liên kết", "Bảng", "Mã nguồn HTML"…) và hộp thoại liên kết ("Đường dẫn", "Văn bản hiển thị", "Huỷ", "Lưu") đều tiếng Việt.

### Phải sửa
- **R1. Bấm thông báo trên trình duyệt chưa từng mở thư nào thì không mở được thư, quay về Hộp thư.**
  - Tái hiện: trình duyệt mới (localStorage không có `contentData.email`), đăng nhập, mở thẳng `/message?emailId=<id thư của mình>` → bị `router.replace('/inbox')`, console có 2 lỗi: `Cannot convert undefined or null to object` (từ `Object.keys(email)` trong `loadCurrentEmail`) và `Cannot read properties of null (reading 'isStar')` (template đọc `activeEmail.isStar` khi `email` là `null`).
  - Nếu trước đó đã mở một thư (store persist còn object `email`) thì link chạy đúng, nên dễ bị bỏ sót khi test trên trình duyệt đã dùng.
  - Hướng sửa (`views/content/index.vue`): khi `emailStore.contentData.email` là `null` thì gán một object reactive rỗng vào store trước khi lấy `const email = ...`, hoặc đổi `email` thành `ref` và thay cả object; template chỉ render phần đọc thư khi đã có `emailId` (hiện trạng thái đang tải trong lúc gọi `GET /email/detail`). Thêm kiểm tra: trình duyệt mới mở `/message?emailId=` → hiện đúng thư, 0 lỗi console.
- **R2. Đăng xuất không huỷ thông báo trên thiết bị.**
  - Đăng xuất xong, máy đó vẫn nhận thông báo có tên người gửi và tiêu đề thư của tài khoản vừa thoát. Trên máy dùng chung đây là lộ thông tin.
  - Hướng sửa (`layout/header/index.vue`, `clickLogout`): trước khi gọi `logout` và xoá token, lấy `pushManager.getSubscription()`, nếu có thì gọi `POST /push/unsubscribe` với endpoint đó rồi `sub.unsubscribe()`; lỗi ở bước này không được chặn việc đăng xuất.

### Ghi chú, không chặn duyệt
- **N1.** Endpoint chấp nhận mọi host `https:`, nên worker sẽ POST tới bất kỳ URL nào một user tự đăng ký, mỗi khi có thư mới. Nên giới hạn host theo các push service phổ biến (`fcm.googleapis.com`, `*.push.services.mozilla.com`, `*.notify.windows.com`, `web.push.apple.com`) để worker không bị dùng làm điểm chuyển request.
- **N2.** `subscribe` với endpoint đang thuộc user khác thì chuyển endpoint sang user mới. Hợp lý cho trường hợp đổi tài khoản trên cùng trình duyệt; endpoint là URL bí mật của trình duyệt nên khó bị lạm dụng. Ghi lại để biết.
- Không kiểm được việc trình duyệt headless đăng ký push thật (Chromium headless luôn báo quyền thông báo bị chặn) và chưa thử nhận thông báo thật trên Chrome/Firefox/Safari. Cần thử một lần sau khi deploy có VAPID.

## PHASE 10 APPROVED (round 2)
Thời gian: 2026-12-17
Người review: Claude Code

### Đã kiểm
- `npx vitest run`: 73/73 pass. `vite build --mode release` thành công. `POST /api/init` chạy được.
- **R1 đạt.** Trình duyệt mới (không có `contentData.email`) mở thẳng `/message?emailId=<id>` ở 1280px và 375px → hiện đúng thư, không cuộn ngang, 0 lỗi console. Trình duyệt đã từng mở thư khác → vẫn hiện đúng thư theo link. Mở thư từ danh sách như bình thường vẫn chạy. Mở `emailId` của user khác → quay về Hộp thư, không lỗi.
- **R2 đạt.** Giả lập thiết bị đang có subscription (endpoint FCM), bấm Đăng xuất → gọi `POST /push/unsubscribe` (dòng trên server bị xoá), gọi `sub.unsubscribe()` trên trình duyệt, xoá token, về `/login`. Khi API unsubscribe lỗi mạng → vẫn đăng xuất bình thường, trình duyệt vẫn huỷ subscription (dòng server sẽ tự bị xoá ở lần đẩy kế tiếp nhờ 404/410).
- **N1 đạt.** Từ chối (400): host lạ, `fcm.googleapis.com.evil.com`, cổng 8443, có `user:pass@`, `http:`, `push.services.mozilla.com` không có subdomain. Chấp nhận: `updates.push.services.mozilla.com`, `wns2-*.notify.windows.com`, `web.push.apple.com`, `fcm.googleapis.com`.

### Còn lại
- Chưa thử nhận thông báo thật trên Chrome/Firefox/Safari (headless chặn quyền thông báo). Cần thử một lần sau khi deploy có VAPID.

## PHASE 11 CHANGES REQUESTED
Thời gian: 2026-12-18
Người review: Claude Code

### Đã kiểm và đạt
- `npx vitest run`: 84/84 pass. `vite build --mode release` thành công. `POST /api/init` (`v3_10DB`) chạy 2 lần liên tiếp đều `success`.
- **2FA:** bật bằng mã tính từ secret → OK, 10 mã khôi phục; secret trong DB đã mã hoá (không chứa bản rõ). Đăng nhập lại trả `require2fa` + ticket, không cấp token. Dùng lại mã của cùng chu kỳ → bị từ chối. Mã khôi phục dùng lần 2 → bị từ chối. Màn đăng nhập hiện bước "Xác minh 2 lớp" với ô `inputmode=numeric`, `autocomplete=one-time-code`, có "Dùng mã khôi phục" (390/1280px). Toán TOTP, base32, AES-GCM/HKDF, so sánh mã khôi phục, phân quyền `/user/disable2fa` và `/audit/list` đọc code đều đúng.
- **Phiên:** danh sách không lộ token; huỷ một phiên và "Đăng xuất mọi thiết bị khác" làm token đó trả 401 ngay, phiên hiện tại vẫn chạy.
- **Hoàn tác gửi:** huỷ trong 5 giây → người nhận không nhận gì, trả `cancelled:1`; không huỷ → nhận đúng 1 thư; thư hoàn tác không hiện ở "Đã hẹn giờ". Thư hoàn tác 30 giây bị dừng giữa chừng (restart worker) được cron 5 phút gửi bù đúng 1 lần.
- **Nháp:** user khác đọc nháp → 404. **Tạm ẩn:** cron trả thư về Hộp thư, hiện nhóm "Nhắc lại", mở thư thì rời nhóm.
- **Giao diện:** quét 384 lượt (12 trang × 8 bề rộng 360–1920 × sáng/tối × en/vi): 0 cuộn ngang, 0 chữ bị cắt, 0 lỗi console. Trang Nhật ký, Người dùng, Danh bạ dạng thẻ trên mobile hiển thị tốt.
- **PWA:** Chrome không báo lỗi cài đặt nào ngoài `in-incognito` (do môi trường test); manifest đủ `standalone`, `start_url`, `id`, icon 192/512/maskable (đều 200, `image/png`), 2 shortcut; đủ meta iOS và `apple-touch-icon`. Thẻ Thông báo: iPhone iOS 17 chưa cài → hiện hướng dẫn "Chia sẻ → Thêm vào Màn hình chính"; iOS 15 → báo không hỗ trợ; Android → nút bật bình thường.

### Phải sửa
- **R1. Trang offline không bao giờ hiện.** `public/push-sw.js` cache `/offline.html`, nhưng Cloudflare Assets trả `307 → /offline` cho URL này (`html_handling` mặc định). Service worker trả về phản hồi bị chuyển hướng cho một yêu cầu điều hướng → trình duyệt báo `ERR_FAILED`. Tái hiện: mở app (SW đã điều khiển trang), tắt server, mở `/inbox` → trang lỗi của Chrome thay vì trang offline. Sửa: cache và trả về `/offline` (URL cuối), hoặc khi trả từ cache thì tạo `new Response(body, {headers})` mới để bỏ cờ redirected.
- **R2. Thẻ "Bảo mật" và "Mẫu trả lời nhanh" mất style.** `components/security-card` và `components/reply-templates-card` dùng các class `card-title`, `setting-row`, `row-label`... nhưng các class này được khai báo `scoped` trong `views/setting/index.vue`, nên không áp vào phần tử con của component. Kết quả (ảnh 1440px và 390px tối): tiêu đề "Bảo mật", "Mật khẩu", nút "Đổi", "Xác thực 2 lớp" dính sát mép, không có padding/đường kẻ như thẻ "Hồ sơ". Sửa: chuyển style dùng chung của thẻ cài đặt ra file/khối không scoped (hoặc `:deep()`), rồi kiểm lại ở 390/1440 sáng/tối.
- **R3. Nhóm "Nhắc lại" làm hỏng cuộn vô hạn và lặp thư** (`email-service.js` ~538–543, ~622–625). Thư "Nhắc lại" bị lọc khỏi trang 1 **sau** `LIMIT`, nên trang 1 trả ít hơn `size`; `email-scroll/index.vue:1714` coi `list.length < size` là hết danh sách. Tái hiện (27 thư, size 10): thư mới nhất được trả về từ tạm ẩn → trang 1 chỉ có 9 dòng → không tải được trang 2, user chỉ thấy 9/27 thư. Ngược lại, thư "Nhắc lại" cũ hơn trang 1 vẫn xuất hiện lần nữa ở trang sau (đã thấy id 10 vừa ở nhóm vừa ở trang 3). Sửa: loại thư nhắc lại ngay trong SQL của mọi trang (`AND NOT (snooze_returned_at >= cutoff ...)`), hoặc trả `nextCursor`/`hasMore` theo số dòng thô.
- **R4. Bỏ qua được hạn mức dung lượng qua nháp** (`draft-service.js:182`). Khi giữ lại đính kèm cũ, size lấy từ client. Tái hiện: lưu nháp kèm file 1 MB → `storage_used` 243 → 1.048.827; lưu lại cùng `key` với `size:0` → `storage_used` về 251 trong khi file 1 MB vẫn nằm trên R2. Cron tính lại dung lượng cũng đọc size từ `attachments_json` nên không bao giờ tính lại. Sửa: lấy size từ metadata đã lưu của key đó.
- **R5. Huỷ hoàn tác gửi không nguyên tử** (`email-service.js` `cancelScheduled` ~2484–2515). Đang SELECT các dòng SCHEDULED → xoá file R2, sao, trừ dung lượng → rồi mới `DELETE ... WHERE status=SCHEDULED`. Nếu bước gửi (waitUntil/cron) claim dòng ở giữa, `DELETE` xoá 0 dòng nhưng vẫn trả `cancelled:1`: frontend mở lại khung soạn như đã huỷ, trong khi thư vẫn được gửi và mất đính kèm (đã xoá R2). Sửa: claim trước bằng `UPDATE ... SET status=<huỷ> WHERE status=SCHEDULED RETURNING`, chỉ dọn và đếm các dòng claim được.
- **R6. Thư hoàn tác 20–30 giây có thể kẹt vĩnh viễn** (`email-service.js` ~1088–1101). `waitUntil` chỉ giữ worker khoảng 30 giây sau khi trả response; với 30 giây (hoặc 20 giây + gửi chậm) worker có thể bị dừng **sau** khi claim (status SAVING) nhưng trước khi gửi xong. Cron không xử lý lại dòng SAVING → thư không gửi, không hiện ở đâu. Sửa: chỉ dùng waitUntil khi N ≤ 15 giây (dài hơn để cron lo), và/hoặc cron gửi lại các dòng hoàn tác ở SAVING quá hạn vài phút.
- **R7. Giới hạn đoán mã 2FA bị vượt bằng request song song** (`login-service.js` ~285–303, `rate-limit.js`). Kiểm `isLimited` trước, chỉ đếm lỗi sau khi kiểm mã. Tái hiện: 40 request sai cùng lúc trên 1 ticket → 9 lần được thử (giới hạn là 5) ngay trên máy local; trên Cloudflare nhiều isolate sẽ lọt nhiều hơn. Cùng nguyên nhân: kiểm/ghi `totp_last_step` và mã khôi phục không có điều kiện nên 2 request đồng thời có thể dùng cùng một mã. Sửa: đếm lần thử nguyên tử **trước** khi kiểm (dùng upsert của `rate_limit`), `UPDATE user SET totp_last_step=? WHERE user_id=? AND totp_last_step<?` và kiểm `changes`; mã khôi phục dùng compare-and-swap trên giá trị JSON cũ; xoá ticket nguyên tử trước khi cấp token.

### Nên sửa (không chặn duyệt, làm cùng lượt nếu tiện)
- **N1.** Ghi `lastActive` ghi đè **cả** danh sách phiên lên KV (`security.js` ~165–184). Nếu ghi trùng lúc với thao tác huỷ phiên/đổi mật khẩu (KV có độ trễ đồng bộ), phiên vừa huỷ có thể sống lại. Nên đọc lại ngay trước khi ghi và chỉ sửa đúng phần tử, hoặc lưu `lastActive` ở key riêng.
- **N2.** `/public/genToken` cấp token API công khai bằng email + mật khẩu admin mà không hỏi 2FA, cũng không giới hạn tần suất. Nên yêu cầu mã TOTP khi admin đã bật 2FA, hoặc ghi rõ đây là ngoại lệ trong tài liệu.
- **N3.** Quy tắc lọc "Lưu trữ" kéo được thư Spam ra Lưu trữ (`filter-rule-service.js:608` thiếu `currentFolder !== SPAM`).
- **N4.** Nhập CSV danh bạ chạy 1–2 truy vấn mỗi dòng; vài trăm dòng có thể chạm giới hạn truy vấn/request của D1 và dừng giữa chừng; body CSV không giới hạn kích thước. Nên giới hạn số dòng/kích thước và ghi theo lô (`db.batch` + `ON CONFLICT DO UPDATE`).
- **N5.** Tạm ẩn cả hội thoại cũng gom thư Spam/Lưu trữ của hội thoại đó và trả tất cả về Hộp thư; thư mình gửi bị tạm ẩn thì khi trả về tự gửi thông báo đẩy cho chính mình. Nên chỉ áp cho thư nhận ở Hộp thư.
- **N6.** `/my/audit` trả cả IP/UA của admin khi admin đặt lại mật khẩu hoặc tắt 2FA cho user. Nên ẩn IP/UA của người thực hiện khác với chính user.
- **N7.** Lưu nháp ghi file lên R2 trước khi kiểm hạn mức; vượt hạn mức thì file mồ côi ở `draft-att/`. Xoá vĩnh viễn user không dọn `draft`, `contact`, `reply_template` và file `draft-att/<uid>/`.
- **N8.** Đổi `jwt_secret` làm mọi secret 2FA không giải mã được (chỉ còn đăng nhập bằng mã khôi phục). Ghi rõ trong `docs/deploy.md` mục `jwt_secret`.
- **N9.** Màn 390px: nút soạn thư tròn đè lên nút "Đăng xuất" của phiên đăng nhập trong thẻ Bảo mật. Nên chừa khoảng dưới cùng cho nội dung trang Cài đặt hoặc ẩn nút soạn thư ở trang Cài đặt trên mobile.

### Chưa kiểm được
- Cài app và nhận thông báo thật trên điện thoại (Android, iPhone): cần chủ dự án thử sau khi deploy có VAPID.
- Đăng nhập OAuth (LinuxDo) có 2FA: chỉ đọc code, không chạy thật.

## PHASE 11 APPROVED (round 2)
Thời gian: 2026-12-18
Người review: Claude Code

### Đã kiểm
- `npx vitest run`: 86/86 pass. `vite build --mode release` thành công.
- **R1 đạt.** App đã được service worker điều khiển, tắt hẳn server rồi mở `/inbox` → hiện trang "You are offline" có nút "Try again" (390px), không còn `ERR_FAILED`.
- **R2 + N9 đạt.** Thẻ "Bảo mật" và "Mẫu trả lời nhanh" có tiêu đề, padding, đường kẻ giống thẻ "Hồ sơ" ở 390/1440px, sáng/tối; không còn nút soạn thư trên trang Cài đặt; không cuộn ngang, 0 lỗi.
- **R3 đạt.** 27 thư, 1 thư "Nhắc lại", size 10: trang 1 và 2 đủ 10 dòng, trang 3 có 6 dòng → 26 dòng + 1 thư trong nhóm, không thiếu, không lặp (size 30 cũng đúng).
- **R4 đạt.** Lưu nháp có file 1 MB rồi lưu lại cùng `key` với `size:0` → dung lượng giữ nguyên 1.048.835 byte.
- **R5, R6 đạt (đọc code).** Huỷ hoàn tác claim nguyên tử (`status=-1 ... RETURNING`), chỉ dọn và đếm các dòng claim được. waitUntil chỉ dùng khi ≤ 15 giây; cron khôi phục dòng hoàn tác kẹt ở SAVING quá 3 phút.
- **R7 đạt.** 40 request sai song song trên 1 ticket → đúng 5 lần được thử, 35 lần bị chặn. Cùng một mã TOTP gửi đồng thời bằng 2 ticket → 1 thành công, 1 bị từ chối; dùng lại ticket đã thắng → bị từ chối. Cùng một mã khôi phục gửi đồng thời → 1 thành công, 1 bị từ chối.
- **N1 đạt.** Danh sách phiên có `lastActive`; "Đăng xuất mọi thiết bị khác" → token khác trả 401, token hiện tại vẫn 200.
- N2–N8 đọc code thấy đã làm theo đúng mô tả; `/public/genToken` vẫn chạy với admin chưa bật 2FA.

### Ghi chú, không chặn duyệt
- Bước khôi phục dòng hoàn tác kẹt ở SAVING đưa thư về SCHEDULED để gửi lại. Nếu worker bị dừng **sau** khi Cloudflare Send Email đã gửi xong nhưng trước khi cập nhật trạng thái, thư có thể bị gửi 2 lần (rất hiếm, chỉ với đường gửi không có `resend_email_id`).
- Chưa thử trên điện thoại thật: cài app, thông báo đẩy, huy hiệu số thư chưa đọc. Đăng nhập OAuth có 2FA chỉ đọc code.
