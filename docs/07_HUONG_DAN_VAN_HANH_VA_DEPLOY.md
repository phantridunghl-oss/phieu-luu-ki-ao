# 07. HƯỚNG DẪN VẬN HÀNH, TRIỂN KHAI PRODUCTION & ĐẨY GITHUB

Tài liệu này tổng hợp quy trình triển khai hoàn chỉnh **PHIÊU LƯU KÌ ẢO (`v1.0.0`)** lên môi trường thực tế gồm **Supabase (Auth + PostgreSQL)**, **Backend Colyseus (`server/`)** và **Frontend PWA (`client/`)**.

---

## 1. Chuẩn bị Cơ sở dữ liệu & Xác thực (Supabase)

1. Tạo project mới tại [Supabase Dashboard](https://supabase.com/dashboard).
2. Vào **Authentication → Providers → Email**:
   - Bật **Enable Email provider** và **Confirm email**.
3. Vào **Authentication → URL Configuration**:
   - **Site URL**: URL frontend production (ví dụ `https://phieu-luu-ki-ao.vercel.app`).
   - **Redirect URLs**: Thêm `http://localhost:5173/**` và `https://phieu-luu-ki-ao.vercel.app/**`.
4. Vào **SQL Editor**, chạy toàn bộ nội dung file migration:
   - `supabase/migrations/0001_initial_schema.sql`
   - Kiểm tra các bảng `users`, `characters`, `character_equipment`, `character_inventory`, `transaction_logs`, `data_versions` và chính sách RLS đã được tạo.
5. Lấy thông tin kết nối tại **Project Settings → API**:
   - `Project URL` → dùng cho `VITE_SUPABASE_URL` và `SUPABASE_URL`.
   - `anon public` key → **chỉ** dùng cho `VITE_SUPABASE_ANON_KEY`.
   - `service_role` key → **tuyệt đối chỉ** đặt ở biến môi trường server (`SUPABASE_SERVICE_ROLE_KEY`), không bao giờ đưa vào `client/`.

---

## 2. Triển khai Backend Authoritative (Render / Railway / Docker)

### Cách A: Triển khai bằng Render Blueprint (`render.yaml`)
1. Đẩy mã nguồn lên GitHub.
2. Trên [Render](https://render.com), chọn **New → Blueprint** và trỏ tới repository chứa file `render.yaml`.
3. Điền 4 biến môi trường bảo mật trong Dashboard Render:
   - `CLIENT_ORIGIN`: URL chính xác của Vercel PWA (ví dụ `https://phieu-luu-ki-ao.vercel.app`).
   - `SUPABASE_URL`: URL project Supabase.
   - `SUPABASE_SERVICE_ROLE_KEY`: khóa `service_role`.
   - `DATABASE_URL`: chuỗi PostgreSQL connection string.
4. Render tự build `shared` + `server`, khởi chạy `npm run start --workspace=server` và kiểm tra sức khỏe qua `/health`.

### Cách B: Triển khai bằng Docker (`server/Dockerfile`)
```bash
docker build -f server/Dockerfile -t phieu-luu-ki-ao-server:1.0.0 .
docker run -d -p 2567:2567 \
  -e PORT=2567 \
  -e CLIENT_ORIGIN="https://phieu-luu-ki-ao.vercel.app" \
  -e SUPABASE_URL="https://YOUR_PROJECT.supabase.co" \
  -e SUPABASE_SERVICE_ROLE_KEY="YOUR_SERVICE_ROLE_KEY" \
  phieu-luu-ki-ao-server:1.0.0
```

---

## 3. Triển khai Frontend PWA (Vercel)

Repository đã cấu hình sẵn `vercel.json` tại thư mục gốc:
- `installCommand`: `npm ci`
- `buildCommand`: `npm run build --workspace=shared && npm run build --workspace=client`
- `outputDirectory`: `client/dist`
- Cache header: `/sw.js` (`no-cache`) và `/assets/*` (`max-age=31536000, immutable`).

Các biến môi trường cần khai báo trên Vercel Project Settings:
- `VITE_APP_NAME`: `Phiêu Lưu Kì Ảo`
- `VITE_APP_VERSION`: `1.0.0`
- `VITE_SUPABASE_URL`: URL project Supabase
- `VITE_SUPABASE_ANON_KEY`: `anon public` key
- `VITE_API_URL`: URL HTTPS của server backend (ví dụ `https://phieu-luu-ki-ao-server.onrender.com`)
- `VITE_WS_URL`: URL WebSocket bảo mật WSS của server backend (ví dụ `wss://phieu-luu-ki-ao-server.onrender.com`)

> **Lưu ý**: iOS & Android yêu cầu **HTTPS/WSS** thực tế để kích hoạt Service Worker PWA và WebSocket khi truy cập ngoài localhost.

---

## 4. Kiểm tra sau khi Deploy (Smoke Test)

Sau khi server chạy, kiểm tra nhanh các endpoint sau:
1. `GET <API_URL>/health` → trả về `status: "ok"`, `maxLevel: 9999`, `cloudEnabled: true`.
2. `GET <API_URL>/api/maps` → `playableCount: 10` (7 bản đồ cốt lõi + 3 Đấu trường Boss).
3. `GET <API_URL>/api/auth/status` → `maxCharactersPerAccount: 3`, `cloudEnabled: true`.
4. `GET <API_URL>/api/social/status` → trả về `onlinePlayers`, `activeParties`, `worldMessages`.
5. `GET <API_URL>/api/characters` (không có header `Authorization: Bearer ...`) → phải trả về HTTP **`401`**.

---

## 5. Quy trình phát triển tiếp & Cập nhật dữ liệu

- **Nhánh Git**:
  - `main`: mã nguồn phát hành ổn định (đã gắn tag `v1.0.0`).
  - `develop`: nhánh tích hợp tính năng mới; CI (`.github/workflows/ci.yml`) tự động chạy `npm test`, `npm run typecheck`, `npm run build` cho mọi PR/push vào `main` và `develop`.
- **Mở rộng bản đồ / quái / cân bằng**:
  - Thêm dữ liệu vào `shared/configs/maps.json`, `monsters_bosses.json`, `weapons.json` kèm nâng `dataVersion`.
  - Chạy `npm test` để xác minh 100% không sai lệch công thức 9.999 cấp trước khi merge vào `main`.
