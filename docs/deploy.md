# Hướng dẫn triển khai & nâng cấp Cloud Mail

## 1. Biến mật (Secrets)

Không lưu secret thật trong `mail-worker/wrangler.toml`. Cấu hình toàn bộ biến mật qua Cloudflare Workers Secrets (chạy lệnh trong thư mục `mail-worker/`):

### 1.1 `jwt_secret` (bắt buộc)

Dùng để ký JWT đăng nhập, link xem thư Telegram (hạn 7 ngày, có `purpose: 'tg-email'`) và xác thực endpoint `/api/init`.

```bash
openssl rand -base64 48
cd mail-worker
npx wrangler secret put jwt_secret
```

> Lưu ý: khi đổi `jwt_secret`, mọi phiên đăng nhập cũ và link Telegram cũ sẽ hết hiệu lực (người dùng cần đăng nhập lại). Đồng thời khoá mã hoá `totp_secret` của 2FA được dẫn xuất từ `jwt_secret` qua HKDF nên các mã TOTP đang lưu sẽ không còn giải mã được — người dùng đã bật 2FA sẽ cần đăng nhập bằng **mã khôi phục** hoặc nhờ admin **Tắt xác thực 2 lớp** rồi bật lại.

### 1.2 `resend_webhook_secret` (bắt buộc nếu dùng Resend webhook)

Dùng để kiểm chữ ký Svix (HMAC-SHA256 + kiểm lệch thời gian tối đa 5 phút) của webhook `POST /api/webhooks` từ Resend. Lấy signing secret (dạng `whsec_...`) trong **Resend Dashboard → Webhooks**, rồi thiết lập:

```bash
cd mail-worker
npx wrangler secret put resend_webhook_secret
```

Nếu chưa cấu hình `resend_webhook_secret`, endpoint `POST /api/webhooks` sẽ từ chối mọi yêu cầu với HTTP `401`.

### 1.3 Web Push VAPID secrets (tuỳ chọn — bật thông báo đẩy)

Tính năng thông báo đẩy (Web Push) chỉ hiện trên giao diện khi cả ba biến mật sau đã được cấu hình. Nếu chưa đặt, khối **Thông báo** trong trang Cài đặt sẽ tự ẩn.

Tạo cặp khoá P-256 VAPID mới (định dạng base64url chuẩn Web Push) bằng Node.js (dùng sẵn WebCrypto, không cần cài package):

```bash
node -e "
(async () => {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pub = Buffer.from(await crypto.subtle.exportKey('raw', kp.publicKey)).toString('base64url');
  const priv = (await crypto.subtle.exportKey('jwk', kp.privateKey)).d;
  console.log('vapid_public_key =', pub);
  console.log('vapid_private_key =', priv);
})();
"
```

Sau đó lưu cả ba secret vào Cloudflare Workers (không đưa khoá vào code hay `wrangler.toml`):

```bash
cd mail-worker
npx wrangler secret put vapid_public_key
npx wrangler secret put vapid_private_key
npx wrangler secret put vapid_subject    # ví dụ: mailto:admin@yourdomain.com
```

### 1.4 Môi trường phát triển cục bộ

`mail-worker/wrangler-dev.toml` chứa khoá `jwt_secret` dành riêng cho phát triển cục bộ (`pnpm dev`) và chạy test Vitest, **không** dùng cho production.

---

## 2. Lịch chạy định kỳ (Cron Triggers)

Trong `mail-worker/wrangler.toml`:

```toml
[triggers]
crons = ["*/5 * * * *", "*/30 * * * *", "0 16 * * *"]
```

| Biểu thức cron | Tần suất | Công việc thực hiện trong `src/index.js` |
| --- | --- | --- |
| `*/5 * * * *` | Mỗi 5 phút | Gửi các thư **Đã hẹn giờ** (và dự phòng **Hoàn tác gửi**) đã đến thời điểm `send_at` (`emailService.processScheduledEmails`, claim nguyên tử tránh gửi trùng), đồng thời trả các thư **Tạm ẩn** đã đến hạn về Hộp thư và gửi thông báo đẩy (`emailService.processDueSnoozedEmails`). |
| `*/30 * * * *` | Mỗi 30 phút | Làm mới cache thống kê biểu đồ (`analysisService.refreshEchartsCache`). |
| `0 16 * * *` | Hằng ngày lúc 16:00 UTC (23:00 giờ VN / 00:00 UTC+8) | Dọn bản ghi xác minh, dọn bộ đếm `rate_limit` hết hạn, đặt lại `send_count` ngày, hoàn tất thư đang ở trạng thái `SAVING`, xoá vĩnh viễn thư trong **Thùng rác** quá 30 ngày (`purgeExpiredTrash`, bỏ qua thư cũ có `del_time IS NULL`), kiểm tra thư hẹn giờ và thư tạm ẩn đến hạn, dọn file đính kèm mồ côi (`cleanOrphanAttachments`), xoá nhật ký `audit_log` cũ hơn 90 ngày (`auditService.purgeOldLogs`), tính lại dung lượng người dùng (`storageService.recalculateAllUsersStorage`), xoá user OAuth chưa liên kết, và làm mới cache thống kê. |

> **Giới hạn gói Cloudflare Workers Free:** tài khoản Cloudflare miễn phí giới hạn tối đa **5 cron triggers trên toàn bộ tài khoản** (cộng gộp mọi Worker). Cloud Mail hiện dùng 3 cron. Nếu tài khoản đã có Worker khác dùng cron và chạm ngưỡng 5, có thể nâng cấp lên Workers Paid hoặc điều chỉnh lịch cron trong `wrangler.toml` trước khi deploy.

---

## 3. Dọn file đính kèm mồ côi (R2 / KV)

Cron hằng ngày (`0 16 * * *`) gọi `attService.cleanOrphanAttachments()` để quét các object dưới tiền tố `attachments/` trên R2 (hoặc KV nếu chưa cấu hình R2/S3) và tìm các key không còn dòng nào trong bảng `attachments` trỏ tới.

- **Mặc định là chế độ chạy thử (`dry-run`):** Worker chỉ ghi log danh sách key mồ côi (`[orphan-cleanup][dry-run] ...`), **không xoá file thật**.
- **Lưu tiến trình quét (cursor):** mỗi lần cron quét tối đa 2000 object và lưu con trỏ vào KV (`orphan_cleanup_cursor:`) để lần cron sau quét tiếp phần còn lại cho đến hết bucket, sau đó tự đặt lại từ đầu.
- **Quy trình bật xoá thật an toàn:**
  1. Theo dõi log sau lần chạy cron hằng ngày đầu tiên (`cd mail-worker && npx wrangler tail` hoặc xem trong Cloudflare Dashboard → Workers → Logs).
  2. Xác nhận danh sách key log ra đúng là file mồ côi (không phải file đang dùng).
  3. Khi đã yên tâm, thêm biến sau vào mục `[vars]` trong `mail-worker/wrangler.toml` rồi deploy lại:
     ```toml
     orphan_cleanup_delete = "true"
     ```

### 3.1 Cấu hình `auth_serv_id` cho tự trả lời thư từ bên ngoài

Để chống giả mạo header `Authentication-Results` (ngăn backscatter), luồng tự trả lời khi vắng mặt **chỉ tin header `Authentication-Results` trên cùng** và chỉ chạy với thư ngoài khi:
1. Biến `auth_serv_id` trong `[vars]` của `mail-worker/wrangler.toml` đã được cấu hình (mặc định là `""` → **tắt** tự trả lời ra ngoài, chỉ cho phép tự trả lời thư nội bộ đã xác thực JWT).
2. `authserv-id` (phần đứng trước dấu `;` đầu tiên) của header `Authentication-Results` trên cùng khớp chính xác `auth_serv_id`.
3. Kết quả kiểm tra trong cùng mệnh đề có `spf=pass` kèm `smtp.mailfrom=` thuộc đúng tên miền người gửi, hoặc `dmarc=pass` kèm `header.from=` thuộc đúng tên miền người gửi.

**Cách lấy giá trị `auth_serv_id` thật:**
1. Gửi một thư thật từ ngoài (ví dụ Gmail) vào hộp thư nhận qua Cloudflare Email Routing.
2. Kiểm tra phần header gốc (`message.raw` khi bật log tạm hoặc từ nguồn thư nhận được) và xem dòng `Authentication-Results:` **trên cùng**:
   ```text
   Authentication-Results: <authserv-id>; spf=pass smtp.mailfrom=...; dmarc=pass header.from=...
   ```
3. Lấy đúng giá trị `<authserv-id>` đó điền vào `auth_serv_id = "<authserv-id>"` trong `mail-worker/wrangler.toml` rồi deploy lại.

> **Lưu ý:** Tuỳ phiên bản và cấu hình Cloudflare Email Routing, hãy kiểm tra thực tế trên thư nhận được xem Cloudflare có gắn header `Authentication-Results` vào `message.raw` truyền tới Email Worker hay không. Nếu thư nhận được không có header `Authentication-Results` từ hạ tầng của bạn, giữ nguyên `auth_serv_id = ""` để tắt tự trả lời ra ngoài an toàn.

---

## 4. Quy trình triển khai và chạy `/api/init` sau khi nâng cấp

### Bước 1: Build frontend và deploy Worker

```bash
cd mail-vue
pnpm run build

cd ../mail-worker
npx wrangler deploy
```

### Bước 2: Chạy migration cơ sở dữ liệu (`/api/init`)

Mỗi lần deploy mới hoặc nâng cấp phiên bản có migration mới, gọi `POST /api/init` kèm header `x-init-secret` chứa giá trị `jwt_secret`:

```bash
curl -X POST \
  -H "x-init-secret: <jwt_secret>" \
  https://<your-domain>/api/init
```

Kết quả trả về `success` (HTTP `200`). Endpoint này **idempotent** (chạy lặp nhiều lần an toàn, không phá dữ liệu cũ).

> Đường dẫn cũ `GET /api/init/:secret` hiện vẫn còn để tương thích nhưng đã được đánh dấu sắp bỏ vì đưa secret lên URL dễ lộ qua log và lịch sử trình duyệt. Hãy luôn dùng `POST /api/init` với header `x-init-secret`.

### Các migration đã tích hợp trong `/api/init`

| Phiên bản | Thay đổi |
| --- | --- |
| `v3_2DB` | Tạo bảng `rate_limit` (bộ đếm giới hạn tần suất nguyên tử trên D1 cho đăng nhập, đăng ký, gửi thư và giới hạn tự trả lời 50 thư/ngày). |
| `v3_3DB` | Thêm `email.del_time`, `email.folder`, `email.thread_id`, `setting.block_action`, `user.thread_mode`; tạo bảng `user_block` và các index; backfill `thread_id = email_id` khi `NULL`; tạo bảng ảo FTS5 `email_fts`, triggers đồng bộ và chạy `rebuild` chỉ mục tìm kiếm. |
| `v3_4DB` | Thêm `account.signature`, các cột tự trả lời khi vắng mặt trên `user` (`auto_reply_*`), `email.send_at` và index `idx_email_scheduled_send_at`. |
| `v3_7DB` | Tạo các bảng `label`, `email_label`, `filter_rule` và các index tương ứng cho nhãn màu và quy tắc lọc. |
| `v3_8DB` | Thêm `role.storage_limit` (MB), `user.storage_used` (byte) và tính sẵn dung lượng cho toàn bộ thư hiện có. |
| `v3_9DB` | Tạo bảng `push_subscription` (lưu endpoint Web Push theo user) và thêm cột `user.push_hide_content` (tuỳ chọn ẩn nội dung thông báo). |
| `v3_10DB` | Thêm các cột 2FA & tuỳ chọn cá nhân trên `user` (`totp_secret`, `totp_enabled`, `totp_last_step`, `recovery_codes`, `undo_send_seconds`, `auto_add_contacts`, `keyboard_shortcuts`); thêm `email.is_undo_send`, `email.snooze_until`, `email.snooze_returned_at` + index; tạo bảng `audit_log`, `draft`, `contact`, `reply_template`; thêm quyền `audit:view` cho vai trò quản trị. |

### Bước 3: Kiểm tra sau nâng cấp

1. Đăng nhập webmail, kiểm tra Hộp thư đến, ô tìm kiếm toàn văn, Thùng rác, Spam và Đã hẹn giờ.
2. Kiểm tra Cài đặt cá nhân: Chữ ký email, Chế độ hội thoại, Tự trả lời khi vắng mặt và Người gửi bị chặn.
3. Kiểm tra tự trả lời khi vắng mặt với thư ngoài: hệ thống chỉ tự trả lời khi `auth_serv_id` được cấu hình và khớp header `Authentication-Results` trên cùng (có `spf=pass` khớp `smtp.mailfrom` hoặc `dmarc=pass` khớp `header.from` với tên miền người gửi), tối đa 50 thư tự trả lời/user/ngày và tính vào hạn mức `sendCount` của vai trò.
4. Kiểm tra cron trong **Cloudflare Dashboard → Workers → Triggers → Cron Triggers** có đủ 3 lịch chạy.

---

## 5. Chạy kiểm thử backend cục bộ

> **Lưu ý:** Không chạy `pnpm test` trong `mail-worker` vì script `test` hiện gọi `wrangler deploy --config wrangler-test.toml`.

Chạy bộ test Vitest (`@cloudflare/vitest-pool-workers`) bằng lệnh:

```bash
cd mail-worker
npx vitest run
```

Nếu máy macOS có đặt `NODE_EXTRA_CA_CERTS` hoặc `SSL_CERT_FILE` khiến `workerd` báo lỗi OpenSSL khi khởi động, chạy kèm `unset`:

```bash
cd mail-worker
unset NODE_EXTRA_CA_CERTS SSL_CERT_FILE && npx vitest run
```

---

## 6. Quy tắc lọc và chuyển tiếp thư (Phase 8)

- Sau khi deploy bản có Phase 8, chạy `POST /api/init` với header `x-init-secret` để chạy migration `v3_7DB` (tạo các bảng `label`, `email_label`, `filter_rule`).
- **Lưu ý khi dùng hành động "Chuyển tiếp" trong Quy tắc lọc với Cloudflare Email Sending (`send_email` binding):**
  Cloudflare Email Routing / Send Email chỉ cho phép chuyển tiếp tới các **địa chỉ đích đã được xác minh (Verified Destination Address)** trong mục *Email Routing → Destination addresses* của Cloudflare Dashboard. Nếu địa chỉ đích chưa xác minh, Cloudflare sẽ từ chối gửi (lỗi được ghi vào log của worker, thư gốc vẫn được giữ nguyên trong hộp thư). Khi dùng Resend, giới hạn này không áp dụng.

---

## 7. Cấu hình DNS chống Spam (SPF / DKIM / DMARC)

- **Resend:** vào <https://resend.com/domains>, thêm tên miền và khai báo đủ các bản ghi DNS (`TXT` DKIM `resend._domainkey`, `TXT` SPF và `MX` trên subdomain `send`) vào Cloudflare DNS ở chế độ **DNS only**, sau đó xác minh (Verify).
- **Cloudflare Email Routing / Send Email:** đảm bảo tên miền gốc chỉ có **một** bản ghi `v=spf1` duy nhất (gộp `include:_spf.mx.cloudflare.net` cùng các dịch vụ gửi khác nếu có).
- **DMARC:** tạo bản ghi `TXT` cho `_dmarc.<yourdomain>`:
  ```text
  v=DMARC1; p=none; rua=mailto:dmarc@<yourdomain>
  ```
  Giữ `p=none` trong 1–2 tuần để theo dõi báo cáo, rồi chuyển dần sang `p=quarantine` và `p=reject`.
- **Kiểm tra thực tế:** gửi thư tới Gmail, chọn **Hiển thị thư gốc (Show original)** và xác nhận `SPF: PASS`, `DKIM: PASS`, `DMARC: PASS`.

---

## 8. Sao lưu và khôi phục D1 (Time Travel & Export)

Tài liệu Cloudflare D1 Time Travel: <https://developers.cloudflare.com/d1/reference/time-travel/>

```bash
cd mail-worker

# Xem bookmark / mốc thời gian gần nhất có thể khôi phục
npx wrangler d1 time-travel info cloud-mail-db

# Khôi phục D1 về thời điểm cụ thể (UTC ISO-8601)
npx wrangler d1 time-travel restore cloud-mail-db --timestamp=2026-12-18T00:00:00Z

# Xuất toàn bộ dữ liệu D1 ra file SQL về máy
npx wrangler d1 export cloud-mail-db --remote --output=cloud-mail-backup.sql
```

> Khuyến nghị kết hợp sao lưu D1 định kỳ với tính năng **Cài đặt → Dữ liệu → Xuất thư (`.mbox`)** để lưu cả nội dung thư lẫn file đính kèm (đang nằm trên R2/KV).

---

## 9. Cài app di động (PWA), thông báo và 2FA

- **PWA & Thông báo di động:**
  - **Android:** mở webmail trên Chrome/Edge/Samsung Internet, bấm **Cài ứng dụng** (banner hoặc trong Cài đặt), bật **Thông báo trên thiết bị này** (hoạt động cả trong trình duyệt và sau khi cài).
  - **iPhone / iPad:** cần **iOS / iPadOS 16.4 trở lên**. Trong Safari bấm **Chia sẻ → Thêm vào Màn hình chính**, sau đó **mở từ biểu tượng trên Màn hình chính** rồi mới bật được thông báo đẩy trong **Cài đặt → Thông báo**.
- **Xác thực 2 lớp (2FA):**
  - Người dùng bật trong **Cài đặt → Bảo mật**, quét/nhập mã bí mật hoặc mở link `otpauth://`, lưu 10 mã khôi phục (mỗi mã dùng 1 lần).
  - Khi người dùng mất điện thoại và hết mã khôi phục, admin vào trang **Người dùng** → chọn **Tắt xác thực 2 lớp** cho tài khoản đó (hệ thống tự ghi vào **Nhật ký hoạt động** `audit_log`).


