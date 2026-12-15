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
