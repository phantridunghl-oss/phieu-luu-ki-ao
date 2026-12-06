# PHIÊU LƯU KÌ ẢO

Game nhập vai hành động **Tiên Hiệp 2D Top-Down** đa người chơi (MMORPG) dành cho trình duyệt di động Android & iOS (hỗ trợ cài đặt PWA), xây dựng bằng **Phaser 3 + Vite + TypeScript** ở client, **Node.js + Colyseus + TypeScript** ở server có thẩm quyền (authoritative), và **Supabase (Auth + PostgreSQL)** cho lưu trữ đám mây.

---

## 1. Cấu trúc dự án

```text
phieu-luu-ki-ao/
├── client/                     # Frontend Phaser 3 + Vite + TypeScript + PWA
│   ├── src/
│   │   ├── scenes/             # Boot, Login, CharacterSelect, Lobby, World, BossArena, HUD
│   │   ├── entities/           # Player, RemotePlayer, Monster, Boss, NPC, Projectile
│   │   ├── combat/             # Input kỹ năng, dự đoán hình ảnh, hiệu ứng chiến đấu
│   │   ├── maps/               # Nạp bản đồ JSON, cổng dịch chuyển, vùng va chạm
│   │   ├── ui/                 # Joystick ảo, cụm nút kỹ năng, Lò rèn, Túi đồ, Nhiệm vụ
│   │   ├── systems/            # AuthClient, NetworkClient (Colyseus), Sound, PWA
│   │   └── assets/             # Cấu hình nạp sprite/icon/audio
│   └── public/
│       └── assets/extracted/   # Tài sản 2D trích xuất từ tài liệu thiết kế gốc
├── server/                     # Backend Authoritative (Node.js + TypeScript + Colyseus)
│   └── src/
│       ├── rooms/              # Thiên Cung, Bản đồ khu vực, Đấu trường Boss, Phó bản
│       ├── systems/            # CombatBigInt, MonsterAI, DropLoot, Forge, Quest, Party
│       ├── services/           # AutoSave, AntiCheat, DailyBossLimit, DataLoader
│       ├── database/           # Supabase Service Role client & transaction helpers
│       └── auth/               # Xác thực JWT Supabase Auth trên kết nối WebSocket
├── shared/                     # Mã & dữ liệu dùng chung Client ↔ Server
│   ├── types/                  # Kiểu dữ liệu TypeScript dùng chung
│   ├── constants/              # Hằng số chung
│   ├── balance/                # balance_config.json, levels_9999.json, combatMath.ts (BigInt)
│   └── configs/                # weapons.json, maps.json, monsters_bosses.json, materials_forge.json
├── supabase/
│   ├── migrations/             # Migration PostgreSQL + RLS (0001_initial_schema.sql)
│   └── functions/              # Edge Functions (nếu cần)
├── docs/                       # Tài liệu phân tích, GDD, cân bằng, kiến trúc, DB, lộ trình
├── scripts/                    # Công cụ trích xuất dữ liệu từ Excel/Word
├── tests/                      # Bộ kiểm thử tự động đối chiếu Excel 9.999 cấp & logic
├── .env.example                # Mẫu biến môi trường (không chứa khóa bí mật)
├── .gitignore
└── README.md
```

---

## 2. Yêu cầu môi trường

- **Node.js**: LTS `>= 20.x` và `npm >= 10.x`
- **Git**: `>= 2.40` (và GitHub CLI `gh` tùy chọn)
- **Tài khoản Supabase**: 1 Project Supabase (bật Email Auth + PostgreSQL)

---

## 3. Hướng dẫn cài đặt (từ Giai đoạn 2 trở đi)

1. **Sao chép biến môi trường**:
   ```bash
   cp .env.example .env
   ```
   Điền thông tin project Supabase thật vào `.env` (file `.env` đã được đưa vào `.gitignore`).

2. **Cài đặt dependencies** (khi `package.json` được khởi tạo ở Giai đoạn 2):
   ```bash
   npm install
   ```

---

## 4. Hướng dẫn kết nối Database & cấu hình Supabase

1. Tạo project mới trên [Supabase Dashboard](https://supabase.com/dashboard).
2. Vào **Authentication → Providers → Email**: bật đăng ký bằng Email + Password và bật **Confirm email** (xác minh email).
3. Vào **Authentication → URL Configuration**: thêm URL ứng dụng (ví dụ `http://localhost:5173` khi dev và domain production khi deploy) để luồng xác minh email và quên mật khẩu chuyển hướng đúng.
4. Vào **SQL Editor** (hoặc dùng Supabase CLI `supabase db push`) và chạy toàn bộ nội dung file:
   - `supabase/migrations/0001_initial_schema.sql`
5. Lấy `Project URL`, `anon public key` (gán cho `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) và `service_role key` (CHỈ gán cho `SUPABASE_SERVICE_ROLE_KEY` ở server, tuyệt đối không đưa xuống client).

---

## 5. Hướng dẫn chạy Client & Server

- **Chạy đồng thời Client + Server (dev)**:
  ```bash
  npm run dev
  ```
- **Chạy riêng Client (Vite + Phaser 3)**:
  ```bash
  npm run dev --workspace=client
  ```
  Mặc định mở tại `http://localhost:5173`.
- **Chạy riêng Server (Colyseus + TypeScript)**:
  ```bash
  npm run dev --workspace=server
  ```
  Mặc định lắng nghe tại `ws://localhost:2567`.

---

## 6. Hướng dẫn Build Game & PWA

```bash
# Build shared, server và client production (tạo bundle PWA với manifest + service worker)
npm run build
```

Để xem bản build client trên điện thoại trong cùng mạng LAN:
```bash
npm run preview --workspace=client -- --host
```

---

## 7. Kiểm thử tự động

- **Giai đoạn 1 (đối chiếu 9.999 cấp Excel & tài sản trích xuất bằng PowerShell)**:
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\tests\verify_stage1.ps1
  ```
- **Từ Giai đoạn 2 trở đi (Unit/Integration test TypeScript)**:
  ```bash
  npm test
  ```

---

## 8. Quy trình Git & Cập nhật phiên bản

- Nhánh chính:
  - `main`: mã nguồn ổn định đã kiểm thử và sẵn sàng triển khai.
  - `develop`: nhánh tích hợp tính năng theo từng giai đoạn.
- Quy ước commit theo từng chức năng:
  - `docs: ...` / `feat(combat): ...` / `fix(balance): ...` / `chore(db): ...`
- **Cập nhật phiên bản dữ liệu & schema**:
  - Dữ liệu game nằm trong `shared/balance/` và `shared/configs/` đều có trường `dataVersion` (hiện tại `1.0.0`). Khi bổ sung khu vực, quái, boss, vũ khí hoặc nhiệm vụ mới, tăng `dataVersion` và lưu lại trong bảng `data_versions` của PostgreSQL kèm file migration tuần tự `supabase/migrations/0002_...sql`.
