<p align="center">
    <img src="doc/demo/logo.png" width="80px" />
    <h1 align="center">Lacadev Cloud Mail</h1>
    <p align="center">Hệ thống email riêng chạy trên Cloudflare Workers: nhận, gửi, đính kèm, nhãn, quy tắc lọc, chữ ký, thông báo đẩy.</p>
    <p align="center">
        Tiếng Việt | <a href="/README-en.md" style="margin-left: 5px">English (bản gốc)</a>
    </p>
</p>

Dự án được phát triển tiếp từ [maillab/cloud-mail](https://github.com/maillab/cloud-mail) (giấy phép MIT). Chỉ cần **một tên miền** và **một tài khoản Cloudflare** là có thể tạo nhiều hộp thư như `ten@tenmien.com`, không cần thuê máy chủ.

## Mục lục

- [Tính năng](#tính-năng)
- [Chuẩn bị](#chuẩn-bị)
- [Cài đặt lên Cloudflare (từng bước)](#cài-đặt-lên-cloudflare-từng-bước)
- [Cấu hình tuỳ chọn](#cấu-hình-tuỳ-chọn)
- [Chạy trên máy (phát triển)](#chạy-trên-máy-phát-triển)
- [Nâng cấp phiên bản](#nâng-cấp-phiên-bản)
- [Xử lý lỗi thường gặp](#xử-lý-lỗi-thường-gặp)
- [Cấu trúc thư mục](#cấu-trúc-thư-mục)

---

## Tính năng

- **Hộp thư:** Hộp thư đến, Đã gửi, Nháp, Gắn sao, Đã hẹn giờ, Spam, Thùng rác (tự xoá sau 30 ngày), xem theo hội thoại, tìm kiếm toàn văn, thao tác hàng loạt.
- **Soạn thư như Gmail:** Cc, Bcc, Trả lời, Trả lời tất cả, Chuyển tiếp, đính kèm, ảnh nhúng, hẹn giờ gửi.
- **Nhãn và quy tắc lọc:** nhãn màu riêng cho từng user; quy tắc tự gắn nhãn, đánh dấu đã đọc, gắn sao, chuyển tiếp.
- **Chữ ký:** nhiều chữ ký cho mỗi user, trình soạn có định dạng, sửa mã HTML, sửa bảng, tạo chữ ký từ mẫu (logo, mạng xã hội, thanh ngăn), giữ được chữ ký dán từ Gmail.
- **Tự trả lời khi vắng mặt**, chặn người gửi, đánh dấu Spam.
- **Thông báo đẩy** khi có thư mới (Web Push), bật riêng cho từng thiết bị.
- **Xuất thư** ra `.eml` và `.mbox`; **giới hạn dung lượng** theo vai trò.
- **Quản trị:** người dùng, vai trò và phân quyền, mã mời, thống kê, Turnstile chống đăng ký tự động.
- **Giao diện:** tiếng Việt và tiếng Anh, sáng/tối, dùng tốt trên điện thoại, cài được như ứng dụng (PWA).

---

## Chuẩn bị

| Cần có | Ghi chú |
| --- | --- |
| Tài khoản Cloudflare | Đăng ký miễn phí tại <https://dash.cloudflare.com/sign-up> |
| Một tên miền đã trỏ về Cloudflare | Nameserver phải là của Cloudflare. Hướng dẫn: <https://developers.cloudflare.com/fundamentals/setup/manage-domains/add-site/> |
| Bật R2 trong tài khoản | Gói miễn phí vẫn dùng được nhưng Cloudflare yêu cầu thêm phương thức thanh toán: <https://dash.cloudflare.com/?to=/:account/r2> |
| Node.js 20 trở lên | <https://nodejs.org/> |
| pnpm | Chạy `corepack enable` (có sẵn trong Node.js) hoặc xem <https://pnpm.io/installation> |
| Git | <https://git-scm.com/downloads> |

> Gói Workers miễn phí chỉ cho **tối đa 5 cron trên cả tài khoản**. Dự án này dùng 3 cron. Nếu tài khoản đã có Worker khác dùng cron, hãy kiểm tra trước.

---

## Cài đặt lên Cloudflare (từng bước)

Trong hướng dẫn này, `example.com` là tên miền nhận thư và `mail.example.com` là địa chỉ mở webmail. Hãy thay bằng tên miền của bạn.

### Bước 1. Tải mã nguồn và cài thư viện

```bash
git clone https://github.com/lacadev/lacadev-cloud-mail.git
cd lacadev-cloud-mail

cd mail-vue && pnpm install && cd ..
cd mail-worker && pnpm install
```

Các lệnh từ đây trở đi đều chạy trong thư mục `mail-worker/`.

### Bước 2. Đăng nhập Cloudflare bằng Wrangler

```bash
npx wrangler login
```

Trình duyệt sẽ mở trang cấp quyền, bấm **Allow**. Tài liệu Wrangler: <https://developers.cloudflare.com/workers/wrangler/>

### Bước 3. Tạo cơ sở dữ liệu, KV và R2

```bash
npx wrangler d1 create cloud-mail-db
npx wrangler kv namespace create kv
npx wrangler r2 bucket create cloud-mail-r2
```

- Lệnh `d1 create` in ra `database_id`.
- Lệnh `kv namespace create` in ra `id`.
- Ghi lại hai giá trị này cho bước 4.

Có thể xem lại trên Dashboard:

- D1: <https://dash.cloudflare.com/?to=/:account/workers/d1>
- KV: <https://dash.cloudflare.com/?to=/:account/workers/kv/namespaces>
- R2: <https://dash.cloudflare.com/?to=/:account/r2/overview>

### Bước 4. Sửa `mail-worker/wrangler.toml`

> File trong repo đang chứa ID của bản cài lacadev. **Bạn phải thay bằng ID của mình**, nếu không sẽ deploy lỗi.

```toml
[[d1_databases]]
binding = "db"
database_name = "cloud-mail-db"
database_id = "<database_id ở bước 3>"

[[kv_namespaces]]
binding = "kv"
id = "<id KV ở bước 3>"

[[r2_buckets]]
binding = "r2"
bucket_name = "cloud-mail-r2"

[vars]
domain = ["example.com"]          # Các tên miền nhận thư, nhiều miền: ["a.com","b.com"]
admin = "admin@example.com"       # Email của tài khoản quản trị, phải thuộc một tên miền ở trên
auth_serv_id = ""                 # Để trống trước, xem mục "Tự trả lời thư từ bên ngoài"
```

Các dòng `binding = ...` giữ nguyên, không đổi.

### Bước 5. Đặt khoá bí mật `jwt_secret`

Tạo một chuỗi ngẫu nhiên rồi lưu vào Cloudflare. Khoá này **không** ghi vào file nào.

```bash
openssl rand -base64 48
npx wrangler secret put jwt_secret
```

Dán chuỗi vừa tạo khi được hỏi, rồi cất chuỗi này ở nơi an toàn vì bước 7 cần dùng lại.

### Bước 6. Deploy

```bash
npx wrangler deploy
```

Lệnh này tự build giao diện (`mail-vue`) rồi đẩy lên Cloudflare. Xong sẽ có địa chỉ dạng `https://cloud-mail.<tài-khoản>.workers.dev`.

#### Gắn tên miền riêng cho webmail (nên làm)

1. Vào **Workers & Pages** → chọn `cloud-mail`: <https://dash.cloudflare.com/?to=/:account/workers-and-pages>
2. **Settings** → **Domains & Routes** → **Add** → **Custom domain**.
3. Nhập `mail.example.com` → **Add domain**.

Hướng dẫn: <https://developers.cloudflare.com/workers/configuration/routing/custom-domains/>

### Bước 7. Khởi tạo cơ sở dữ liệu

```bash
curl -X POST \
  -H "x-init-secret: <jwt_secret ở bước 5>" \
  https://mail.example.com/api/init
```

Kết quả `success` là xong. Lệnh này chạy lại nhiều lần vẫn an toàn và **phải chạy lại mỗi lần nâng cấp**.

### Bước 8. Bật nhận thư (Email Routing)

1. Vào tên miền `example.com` trên Dashboard → **Email** → **Email Routing**: <https://dash.cloudflare.com/?to=/:account/:zone/email/routing/overview>
2. Bấm **Get started / Enable**, rồi bấm **Add records and enable** để Cloudflare tự thêm bản ghi MX và SPF.
3. Mở tab **Routing rules** → mục **Catch-all address** → **Edit**:
   - **Action:** `Send to a Worker`
   - **Destination:** `cloud-mail`
   - Bấm **Save**, rồi bật công tắc Catch-all sang **Active**.

Hướng dẫn: <https://developers.cloudflare.com/email-routing/email-workers/>

Nếu có nhiều tên miền trong `domain`, làm lại bước này cho từng tên miền.

### Bước 9. Tạo tài khoản quản trị

1. Mở `https://mail.example.com`, chọn **Đăng ký**.
2. Đăng ký bằng **đúng địa chỉ** đã đặt ở `admin` (ví dụ `admin@example.com`).
3. Đăng nhập. Tài khoản này có toàn quyền, menu trái sẽ có thêm **Người dùng**, **Vai trò**, **Mã mời**, **Thống kê**, **Cài đặt hệ thống**.

Sau đó nên vào **Cài đặt hệ thống**:

- Tắt **Đăng ký** hoặc bật bắt buộc **Mã mời** nếu không muốn ai cũng tạo được tài khoản.
- Sửa tên website, ảnh nền đăng nhập.

### Bước 10. Bật gửi thư

Có 2 cách, chọn một hoặc dùng cả hai.

#### Cách A: Resend (khuyên dùng, gửi được tới mọi địa chỉ)

1. Tạo tài khoản: <https://resend.com/signup>
2. Thêm và xác minh tên miền gửi: <https://resend.com/domains>. Resend đưa ra vài bản ghi DNS; thêm chúng vào Cloudflare DNS: <https://dash.cloudflare.com/?to=/:account/:zone/dns/records>
3. Tạo API key: <https://resend.com/api-keys>
4. Trên webmail: **Cài đặt hệ thống** → **Email** → **Gửi thư** → **Resend Token**, chọn tên miền rồi dán API key và lưu.
5. (Nên làm) Theo dõi trạng thái gửi qua webhook:
   - Vào <https://resend.com/webhooks> → **Add Webhook** → URL `https://mail.example.com/api/webhooks`, chọn các sự kiện `email.*`.
   - Copy **Signing secret** (dạng `whsec_...`), rồi chạy:

     ```bash
     npx wrangler secret put resend_webhook_secret
     ```

#### Cách B: Cloudflare Email Sending (`send_email`)

`wrangler.toml` đã khai báo sẵn `[[send_email]]`. Tuỳ tài khoản, Cloudflare có thể chỉ cho gửi tới **địa chỉ đã xác minh** trong Email Routing → **Destination addresses**. Nếu cần gửi ra ngoài tự do, dùng Resend.
Tài liệu: <https://developers.cloudflare.com/email-routing/email-workers/send-email-workers/>

**Cho phép user gửi thư:** mặc định vai trò **User** bị cấm gửi. Vào **Vai trò** → sửa vai trò → dòng **Gửi thư**, chọn **Internal** (chỉ gửi nội bộ), **Daily** (giới hạn mỗi ngày) hoặc **Total** (giới hạn tổng).

### Bước 11. Kiểm tra

- [ ] Gửi một thư từ Gmail tới `admin@example.com`, thư phải hiện trong **Hộp thư đến**.
- [ ] Gửi thư từ webmail ra Gmail, kể cả có Cc/Bcc và chữ ký.
- [ ] Trong Dashboard → Worker `cloud-mail` → **Settings** → **Triggers** có đủ 3 cron.

---

## Cấu hình tuỳ chọn

### Thông báo đẩy (Web Push)

Thẻ **Thông báo** trong **Cài đặt** chỉ hiện khi đã đặt đủ 3 khoá VAPID.

```bash
# Tạo cặp khoá (dùng WebCrypto có sẵn của Node, không cần cài thêm)
node -e "(async()=>{const k=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);console.log('public :',Buffer.from(await crypto.subtle.exportKey('raw',k.publicKey)).toString('base64url'));console.log('private:',(await crypto.subtle.exportKey('jwk',k.privateKey)).d)})()"

npx wrangler secret put vapid_public_key
npx wrangler secret put vapid_private_key
npx wrangler secret put vapid_subject      # ví dụ: mailto:admin@example.com
```

Webmail phải mở bằng `https://`. Trên iPhone cần **Thêm vào Màn hình chính** rồi mới bật được thông báo.

### Tự trả lời thư từ bên ngoài

Mặc định `auth_serv_id = ""`, nên tự trả lời chỉ chạy với thư nội bộ, để tránh trả lời thư giả mạo. Muốn bật cho thư từ ngoài, làm theo [docs/deploy.md, mục 3.1](docs/deploy.md#31-cấu-hình-auth_serv_id-cho-tự-trả-lời-thư-từ-bên-ngoài).

### Turnstile (chống đăng ký tự động)

1. Tạo widget: <https://dash.cloudflare.com/?to=/:account/turnstile>
2. Dán **Site key** và **Secret key** vào **Cài đặt hệ thống** → **Turnstile**.

### Nhận dạng mã xác minh bằng AI

Dùng Workers AI (`[ai]` trong `wrangler.toml`). Đổi model bằng biến `ai_model`, để trống thì dùng `@cf/meta/llama-3.1-8b-instruct`. Danh sách model: <https://developers.cloudflare.com/workers-ai/models/>

### Chuyển tiếp bằng quy tắc lọc

Nếu gửi bằng Cloudflare (cách B), địa chỉ đích phải được xác minh trong Email Routing → **Destination addresses**. Dùng Resend thì không cần.

### Dọn file đính kèm không còn dùng

Mặc định chỉ ghi log, chưa xoá. Cách bật xoá thật: [docs/deploy.md, mục 3](docs/deploy.md#3-dọn-file-đính-kèm-mồ-côi-r2--kv).

### Deploy tự động bằng GitHub Actions

Repo có sẵn workflow [.github/workflows/deploy-cloudflare.yml](.github/workflows/deploy-cloudflare.yml).

1. Vào repo GitHub → **Settings** → **Secrets and variables** → **Actions**, thêm các secret:

   | Secret | Bắt buộc | Nội dung |
   | --- | :---: | --- |
   | `CLOUDFLARE_API_TOKEN` | ✅ | Tạo tại <https://dash.cloudflare.com/profile/api-tokens>, mẫu **Edit Cloudflare Workers**, thêm quyền D1, KV, R2 |
   | `CLOUDFLARE_ACCOUNT_ID` | ✅ | Xem ở trang tổng quan tài khoản Cloudflare |
   | `D1_DATABASE_ID`, `KV_NAMESPACE_ID`, `R2_BUCKET_NAME` | ✅ | Lấy từ bước 3 |
   | `DOMAIN` | ✅ | Ví dụ `["example.com"]` |
   | `ADMIN` | ✅ | Ví dụ `admin@example.com` |
   | `JWT_SECRET` | ✅ | Chuỗi ngẫu nhiên như bước 5 |

2. Vào tab **Actions** → chạy workflow.
3. Sau khi chạy xong, vẫn phải chạy lệnh khởi tạo ở bước 7, và làm bước 8–10.

Chi tiết (tiếng Trung): [doc/github-action.md](doc/github-action.md)

---

## Chạy trên máy (phát triển)

Mở 2 cửa sổ terminal:

```bash
# Terminal 1: backend, chạy ở http://127.0.0.1:8787, dùng D1/KV giả lập trên máy
cd mail-worker
pnpm dev

# Terminal 2: giao diện, mở http://localhost:3001
cd mail-vue
pnpm dev
```

Lần đầu, khi backend đang chạy, khởi tạo DB trên máy bằng giá trị `jwt_secret` trong `mail-worker/wrangler-dev.toml`:

```bash
curl -X POST -H "x-init-secret: <jwt_secret trong wrangler-dev.toml>" http://127.0.0.1:8787/api/init
```

Sau đó vào `http://localhost:3001`, đăng ký `admin@example.com` (theo `admin` trong `wrangler-dev.toml`).

#### Chạy test backend

```bash
cd mail-worker
npx vitest run
```

> Không chạy `pnpm test` trong `mail-worker`: script đó gọi `wrangler deploy`.
> Trên macOS nếu test báo lỗi OpenSSL, chạy `unset NODE_EXTRA_CA_CERTS SSL_CERT_FILE && npx vitest run`.

---

## Nâng cấp phiên bản

```bash
git pull
cd mail-vue && pnpm install && cd ../mail-worker && pnpm install
npx wrangler deploy
curl -X POST -H "x-init-secret: <jwt_secret>" https://mail.example.com/api/init
```

Bước `/api/init` cập nhật cấu trúc DB. Không chạy thì webmail sẽ báo lỗi kiểu `no such column`. Danh sách các lần cập nhật DB: [docs/deploy.md, mục 4](docs/deploy.md#4-quy-trình-triển-khai-và-chạy-apiinit-sau-khi-nâng-cấp).

---

## Xử lý lỗi thường gặp

| Hiện tượng | Nguyên nhân và cách xử lý |
| --- | --- |
| `D1_ERROR: no such column ...` | Chưa chạy `/api/init` sau khi cài hoặc nâng cấp. Chạy lại bước 7. |
| `/api/init` trả về lỗi xác thực | Header `x-init-secret` phải đúng giá trị `jwt_secret` đã đặt bằng `wrangler secret put`. |
| Gửi thư báo "Vai trò của bạn không được phép gửi thư" | Vai trò đang ở chế độ cấm gửi. Xem cuối bước 10. |
| Không nhận được thư từ ngoài | Kiểm tra Email Routing đã bật, Catch-all đang **Active** và trỏ tới Worker `cloud-mail` (bước 8). Tên miền phải có trong `domain`. |
| Đăng ký báo tên miền không hợp lệ | Phần sau `@` phải nằm trong danh sách `domain` của `wrangler.toml`. |
| Deploy báo lỗi D1/KV không tồn tại | `database_id` hoặc `id` KV trong `wrangler.toml` vẫn là của bản khác. Làm lại bước 3–4. |
| Không thấy thẻ **Thông báo** trong Cài đặt | Chưa đặt đủ 3 khoá VAPID, hoặc trang không mở bằng `https://`. |
| Deploy báo vượt giới hạn cron | Tài khoản miễn phí tối đa 5 cron. Bớt cron ở Worker khác hoặc nâng gói Workers Paid. |

Xem log trực tiếp của Worker:

```bash
cd mail-worker
npx wrangler tail
```

Hoặc trên Dashboard: Worker `cloud-mail` → **Logs**.

---

## Cấu trúc thư mục

```text
lacadev-cloud-mail
├── mail-worker            # Backend (Cloudflare Workers + Hono + Drizzle)
│   ├── src
│   │   ├── api            # Các route API
│   │   ├── email          # Xử lý thư đến
│   │   ├── entity         # Bảng dữ liệu (Drizzle)
│   │   ├── i18n           # Câu chữ en / vi / zh
│   │   ├── init           # Khởi tạo và cập nhật DB (/api/init)
│   │   ├── service        # Nghiệp vụ
│   │   ├── utils          # Tiện ích (lọc HTML, MIME, Web Push...)
│   │   └── index.js       # Điểm vào: fetch, email, cron
│   ├── test               # Test Vitest
│   ├── wrangler.toml      # Cấu hình production
│   └── wrangler-dev.toml  # Cấu hình chạy trên máy
├── mail-vue               # Giao diện (Vue 3 + Element Plus)
│   ├── public             # TinyMCE, service worker thông báo đẩy
│   └── src
│       ├── components     # Component dùng chung
│       ├── i18n           # Câu chữ en / vi / zh
│       ├── layout         # Khung trang, khung soạn thư
│       ├── request        # Gọi API
│       └── views          # Các trang
└── docs
    └── deploy.md          # Chi tiết secret, cron, cập nhật DB
```

**Công nghệ:** [Cloudflare Workers](https://developers.cloudflare.com/workers/), [D1](https://developers.cloudflare.com/d1/), [KV](https://developers.cloudflare.com/kv/), [R2](https://developers.cloudflare.com/r2/), [Email Routing](https://developers.cloudflare.com/email-routing/), [Hono](https://hono.dev/), [Drizzle](https://orm.drizzle.team/), [Vue 3](https://vuejs.org/), [Element Plus](https://element-plus.org/), [TinyMCE](https://www.tiny.cloud/), [Resend](https://resend.com/).

---

## Giấy phép

[MIT](LICENSE). Dựa trên [maillab/cloud-mail](https://github.com/maillab/cloud-mail).
