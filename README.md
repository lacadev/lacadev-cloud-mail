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
- [Chống vào Spam (SPF, DKIM, DMARC)](#chống-vào-spam-spf-dkim-dmarc)
- [Cài ứng dụng trên điện thoại & thông báo](#cài-ứng-dụng-trên-điện-thoại--thông-báo)
- [Xác thực 2 lớp (2FA) & khôi phục tài khoản](#xác-thực-2-lớp-2fa--khôi-phục-tài-khoản)
- [Sao lưu và khôi phục dữ liệu (D1)](#sao-lưu-và-khôi-phục-dữ-liệu-d1)
- [Chạy trên máy (phát triển)](#chạy-trên-máy-phát-triển)
- [Nâng cấp phiên bản](#nâng-cấp-phiên-bản)
- [Xử lý lỗi thường gặp](#xử-lý-lỗi-thường-gặp)
- [Cấu trúc thư mục](#cấu-trúc-thư-mục)

---

## Tính năng

- **Hộp thư:** Hộp thư đến, Đã gửi, Nháp (lưu trên server, đồng bộ đa thiết bị), Lưu trữ, Tạm ẩn + Nhắc lại, Gắn sao, Đã hẹn giờ, Spam, Thùng rác (tự xoá sau 30 ngày), xem theo hội thoại, tìm kiếm toàn văn, thao tác hàng loạt, phím tắt kiểu Gmail.
- **Soạn thư như Gmail:** Cc, Bcc, Trả lời, Trả lời tất cả, Chuyển tiếp, đính kèm, ảnh nhúng, hẹn giờ gửi, hoàn tác gửi (5–30 giây), danh bạ + gợi ý khi gõ (nhập/xuất CSV, xuất vCard), mẫu trả lời nhanh.
- **Bảo mật tài khoản:** Xác thực 2 lớp (TOTP) kèm 10 mã khôi phục, quản lý phiên đăng nhập theo thiết bị, cảnh báo đăng nhập lạ, nhật ký hoạt động (Audit Log).
- **Nhãn và quy tắc lọc:** nhãn màu riêng cho từng user; quy tắc tự gắn nhãn, đánh dấu đã đọc, gắn sao, lưu trữ (bỏ qua Hộp thư), chuyển tiếp.
- **Chữ ký:** nhiều chữ ký cho mỗi user, trình soạn có định dạng (tiếng Việt), sửa mã HTML, sửa bảng, tạo chữ ký từ mẫu (logo, mạng xã hội, thanh ngăn), giữ được chữ ký dán từ Gmail.
- **Tự trả lời khi vắng mặt**, chặn người gửi, đánh dấu Spam.
- **Thông báo đẩy** khi có thư mới và đăng nhập lạ (Web Push), bật riêng cho từng thiết bị, huy hiệu số chưa đọc.
- **Xuất thư** ra `.eml` và `.mbox`; **giới hạn dung lượng** theo vai trò.
- **Quản trị:** người dùng, vai trò và phân quyền, mã mời, nhật ký hoạt động, thống kê, Turnstile chống đăng ký tự động.
- **Giao diện:** tiếng Việt và tiếng Anh, sáng/tối, thích ứng PC/laptop/tablet/điện thoại, cài được như ứng dụng (PWA) có trang offline.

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

## Chống vào Spam (SPF, DKIM, DMARC)

Để thư gửi đi tới Gmail, Outlook, Yahoo... vào đúng **Hộp thư đến** thay vì Spam, tên miền gửi cần đủ 3 bản ghi xác thực DNS (thêm tại **Cloudflare Dashboard → DNS → Records**):

1. **SPF & DKIM cho Resend** (khuyên dùng):
   - Vào <https://resend.com/domains> → chọn tên miền của bạn.
   - Resend cung cấp sẵn các bản ghi `TXT` (DKIM `resend._domainkey`, SPF trên subdomain `send`) và `MX` (cho `send`). Thêm đủ các bản ghi này vào Cloudflare DNS với trạng thái **DNS only** (mây xám), rồi bấm **Verify** trên Resend.
2. **SPF & DKIM cho Cloudflare Email Routing / Send Email**:
   - Khi bật Email Routing ở Bước 8, Cloudflare tự thêm `include:_spf.mx.cloudflare.net` vào bản ghi TXT SPF ở tên miền gốc (`@`). Nếu tên miền đã có bản ghi `v=spf1 ...`, **gộp chung thành một bản ghi duy nhất**, không tạo 2 bản ghi `v=spf1`.
3. **DMARC** (nên thêm sau khi SPF và DKIM đã xanh):
   - Tạo bản ghi `TXT` tên `_dmarc` với giá trị khởi đầu ở chế độ theo dõi:
     ```text
     v=DMARC1; p=none; rua=mailto:dmarc@example.com
     ```
   - Theo dõi 1–2 tuần để chắc chắn không có nguồn gửi hợp lệ nào bị rớt, sau đó nâng dần chính sách lên `p=quarantine` rồi `p=reject` để chống giả mạo tên miền.
4. **Cách kiểm tra nhanh bằng Gmail:**
   - Gửi một thư từ webmail tới địa chỉ Gmail cá nhân.
   - Mở thư trên Gmail → bấm menu `⋮` (góc phải) → **Hiển thị thư gốc (Show original)**.
   - Kiểm tra cả 3 dòng `SPF`, `DKIM`, `DMARC` đều báo **PASS**.

---

## Cài ứng dụng trên điện thoại & thông báo

Webmail hỗ trợ cài đặt như ứng dụng di động (PWA) với trang ngoại tuyến tối giản và huy hiệu số thư chưa đọc.

- **Android (Chrome, Edge, Samsung Internet):**
  1. Mở webmail bằng `https://`.
  2. Bấm nút **Cài ứng dụng** ở thanh thông báo cuối màn hình hoặc trong **Cài đặt → Cài ứng dụng** (hoặc menu trình duyệt → **Cài đặt ứng dụng / Thêm vào màn hình chính**).
  3. Vào **Cài đặt → Thông báo** → bật **Thông báo trên thiết bị này** và bấm **Cho phép** (Android hỗ trợ bật thông báo cả trên trình duyệt lẫn sau khi cài app).
- **iPhone / iPad (Safari):**
  1. Yêu cầu **iOS / iPadOS 16.4 trở lên** để dùng thông báo đẩy Web Push.
  2. Mở webmail bằng **Safari**, bấm biểu tượng **Chia sẻ (Share)** ở thanh dưới → chọn **Thêm vào Màn hình chính (Add to Home Screen)** → **Thêm**.
  3. **Bắt buộc mở ứng dụng từ biểu tượng trên Màn hình chính** (không mở từ Safari), vào **Cài đặt → Thông báo** → bật công tắc thông báo và đồng ý cấp quyền.

---

## Xác thực 2 lớp (2FA) & khôi phục tài khoản

- **Người dùng tự bật 2FA:**
  1. Vào **Cài đặt → Bảo mật → Xác thực 2 lớp → Bật xác thực 2 lớp**.
  2. Nhập mật khẩu hiện tại, sao chép mã bí mật (hoặc bấm **Mở bằng ứng dụng xác thực** trên điện thoại để mở thẳng Google Authenticator / Authy / 1Password).
  3. Nhập mã 6 số để xác nhận.
  4. **Lưu lại 10 mã khôi phục** (sao chép hoặc tải file `.txt`) ở nơi an toàn. Mỗi mã chỉ dùng được đúng một lần khi đăng nhập mà không có điện thoại.
- **Quản trị viên tắt 2FA cho người dùng bị mất điện thoại:**
  1. Đăng nhập bằng tài khoản admin → mở mục **Người dùng**.
  2. Tài khoản đang bật 2FA có nhãn `2FA`. Bấm thao tác **Tắt xác thực 2 lớp** trên dòng người dùng đó và xác nhận.
  3. Thao tác này tắt 2FA ngay lập tức và được ghi vào **Nhật ký hoạt động (Audit Log)** để kiểm tra sau này.

---

## Sao lưu và khôi phục dữ liệu (D1)

Toàn bộ dữ liệu thư, tài khoản, nhãn, quy tắc, danh bạ và nháp nằm trong Cloudflare D1 (`cloud-mail-db`). Tài liệu chính thức: <https://developers.cloudflare.com/d1/reference/time-travel/>

- **Kiểm tra mốc khôi phục Time Travel (tự động lưu lịch sử tới 30 ngày):**
  ```bash
  cd mail-worker
  npx wrangler d1 time-travel info cloud-mail-db
  ```
- **Khôi phục D1 về một thời điểm cụ thể (ISO-8601 UTC):**
  ```bash
  cd mail-worker
  npx wrangler d1 time-travel restore cloud-mail-db --timestamp=2026-12-18T00:00:00Z
  ```
- **Tải bản sao lưu SQL về máy (nên chạy định kỳ trước mỗi lần nâng cấp lớn):**
  ```bash
  cd mail-worker
  npx wrangler d1 export cloud-mail-db --remote --output=cloud-mail-backup-$(date +%F).sql
  ```
- **Sao lưu hộp thư cho từng người dùng:** khuyên người dùng định kỳ vào **Cài đặt → Dữ liệu → Xuất thư (`.mbox`)** để lưu trữ bản sao hộp thư riêng (bao gồm cả đính kèm) về máy cá nhân.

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
