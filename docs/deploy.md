# Hướng dẫn triển khai Cloud Mail (Deploy & Secrets)

## Secrets

Không lưu secret thật trong `mail-worker/wrangler.toml`. Cấu hình các biến mật qua Cloudflare Workers Secrets (chạy trong thư mục `mail-worker/`):

### 1. `jwt_secret` (bắt buộc)

Dùng để ký JWT đăng nhập, link xem thư Telegram và xác thực endpoint `/api/init`.

Tạo khoá ngẫu nhiên và thiết lập:

```bash
openssl rand -base64 48
cd mail-worker
npx wrangler secret put jwt_secret
```

> Lưu ý: khi đổi `jwt_secret`, mọi phiên đăng nhập cũ và link Telegram cũ sẽ hết hiệu lực (người dùng cần đăng nhập lại).

### 2. `resend_webhook_secret` (bắt buộc nếu dùng Resend webhook)

Dùng để kiểm chữ ký Svix của webhook `POST /api/webhooks` từ Resend. Lấy signing secret (dạng `whsec_...`) trong Resend Dashboard → Webhooks, rồi thiết lập:

```bash
cd mail-worker
npx wrangler secret put resend_webhook_secret
```

Nếu chưa cấu hình `resend_webhook_secret`, endpoint `POST /api/webhooks` sẽ từ chối mọi yêu cầu với HTTP `401`.

### Môi trường phát triển local

`mail-worker/wrangler-dev.toml` chứa khoá `jwt_secret` dành riêng cho phát triển cục bộ (`pnpm dev`), **không** dùng cho production.

## Khởi tạo và nâng cấp cơ sở dữ liệu (`/api/init`)

Sau khi deploy lần đầu hoặc nâng cấp phiên bản có migration mới, gọi `POST /api/init` kèm header `x-init-secret` chứa giá trị `jwt_secret`:

```bash
curl -X POST \
  -H "x-init-secret: <jwt_secret>" \
  https://<your-domain>/api/init
```

Kết quả trả về `success` (HTTP `200`).

> Đường dẫn cũ `GET /api/init/:secret` hiện vẫn còn để tương thích nhưng đã được đánh dấu sắp bỏ vì đưa secret lên URL dễ lộ qua log và lịch sử trình duyệt. Hãy chuyển sang `POST /api/init` với header `x-init-secret`.
