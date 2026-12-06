# PHIÊU LƯU KÌ ẢO (`v1.0.0`)

Game nhập vai hành động **Tiên Hiệp 2D Top-Down MMORPG** dành cho trình duyệt di động Android, iOS & Desktop (hỗ trợ cài đặt PWA), xây dựng bằng **Phaser 3 + Vite + TypeScript** ở client, **Node.js + Express + Colyseus + TypeScript** ở server có thẩm quyền (authoritative), và **Supabase (Auth + PostgreSQL RLS)** cho lưu trữ đám mây.

---

## 1. Kiến trúc & Cấu trúc dự án

```text
phieu-luu-ki-ao/
├── .github/workflows/ci.yml    # GitHub Actions CI: vitest, typecheck, build
├── client/                     # Frontend Phaser 3 + Vite + TypeScript + PWA
│   ├── public/icons/           # Biểu tượng PWA PNG (192/512) & SVG
│   ├── public/assets/extracted/# Tài sản 2D trích xuất từ tài liệu thiết kế gốc
│   └── src/
│       ├── scenes/             # BootScene, TitleScene (Auth + Nhân vật), WorldMapScene
│       ├── entities/           # PlayerCharacter, CombatTarget, MonsterAI, LootDrop
│       ├── combat/             # SkillExecutor (3 tuyến thần khí), FloatingText
│       ├── ui/                 # VirtualJoystick, HudOverlay (Túi đồ, Lò Rèn, Chat, Tổ Đội)
│       └── systems/            # AuthService, CloudSyncManager, SocialState, MobilePerfManager, SoundManager
├── server/                     # Backend Authoritative (Node.js + Express + Colyseus)
│   ├── Dockerfile              # Multi-stage Node 20 Alpine container cho VPS/Railway
│   └── src/
│       ├── index.ts            # REST APIs (/health, /api/auth, /api/characters, /api/social, /api/maps, /api/forge)
│       ├── rooms/              # WorldMapRoom (filterBy mapId), ThienCungRoom
│       ├── auth/               # authMiddleware.ts (xác thực Supabase Bearer JWT)
│       ├── database/           # supabaseAdmin.ts (service_role)
│       └── services/           # CharacterRepository.ts, SocialHub.ts
├── shared/                     # Toán học BigInt & quy tắc dùng chung Client ↔ Server
│   ├── balance/                # levels_9999.json, combatMath.ts, progressionMath.ts, skillRules.ts
│   ├── combat/                 # lootTable.ts (Khắc chế loài, Boss phase, Vé Thiên Cung)
│   ├── crafting/               # forgeSystem.ts (Lò Rèn 5 cấp 5 sao + Phúc Duyên 100 + Quy đổi mảnh)
│   ├── maps/                   # mapRegistry.ts (10 bản đồ data-driven)
│   └── social/                 # mmorpgRules.ts (Tổ đội 4 người, Chat, Boss MVP/đóng góp, Anti-Cheat)
├── supabase/migrations/        # 0001_initial_schema.sql (PostgreSQL + RLS)
├── docs/                       # GDD, cân bằng 9.999 cấp, DB & 07_HUONG_DAN_VAN_HANH_VA_DEPLOY.md
├── tests/                      # 9 bộ kiểm thử Vitest (từ Excel 9.999 cấp đến E2E toàn hệ thống)
├── vercel.json                 # Cấu hình deploy Frontend PWA lên Vercel
├── render.yaml                 # Blueprint deploy Colyseus Server lên Render
├── .env.example                # Mẫu biến môi trường (không chứa khóa bí mật)
└── package.json                # npm workspaces (shared, server, client)
```

---

## 2. Yêu cầu môi trường

- **Node.js**: LTS `>= 20.x` và `npm >= 10.x`
- **Git**: `>= 2.40`
- **Tài khoản Supabase**: 1 Project Supabase (bật Email Auth + PostgreSQL) nếu chạy chế độ lưu trữ đám mây (khi chưa điền `.env`, hệ thống tự chạy ở **Local Preview** an toàn để trải nghiệm ngay).

---

## 3. Cài đặt & Khởi chạy cục bộ

1. **Cài đặt dependencies toàn bộ workspace**:
   ```bash
   npm install
   ```
2. **Tạo file môi trường** (tùy chọn cho chế độ Supabase Cloud):
   ```bash
   cp .env.example .env
   ```
   Điền `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (cho client) và `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL` (chỉ ở server).
3. **Chạy Server & Client ở chế độ phát triển (2 terminal)**:
   - Terminal 1 (Colyseus + Express Server tại `http://localhost:2567`):
     ```bash
     npm run dev:server
     ```
   - Terminal 2 (Phaser 3 Vite Client tại `http://localhost:5173`):
     ```bash
     npm run dev:client
     ```

---

## 4. Kiểm thử & Build Production

```bash
# Chạy toàn bộ 9 bộ kiểm thử tự động (Excel 9.999 cấp, kỹ năng, map, Boss, Lò rèn, Auth, MMORPG, Mobile PWA, E2E)
npm test

# Kiểm tra TypeScript strict cho shared, server, client
npm run typecheck

# Build production (server/dist + client/dist kèm PWA sw.js & manifest.webmanifest)
npm run build

# Chạy Server bản production
npm run start:server
```

---

## 5. Cài đặt PWA trên Điện thoại & Deploy Production

- **Android Chrome**: Mở URL game → bấm menu trình duyệt hoặc nút **📲 Cài Đặt Ứng Dụng (PWA)** trong phần **Cài đặt** trong game.
- **iOS Safari**: Mở URL game → bấm nút **Chia sẻ (□↑)** → **Thêm vào MH chính** (sử dụng biểu tượng `icon-192.png` chuẩn iOS).
- Xem hướng dẫn chi tiết từng bước về **Supabase, Vercel (`vercel.json`), Render (`render.yaml`), Docker (`server/Dockerfile`) và đẩy lên GitHub** tại [docs/07_HUONG_DAN_VAN_HANH_VA_DEPLOY.md](docs/07_HUONG_DAN_VAN_HANH_VA_DEPLOY.md).

---

## 6. Đẩy mã nguồn lên GitHub

```bash
git remote add origin https://github.com/<USERNAME>/phieu-luu-ki-ao.git
git push -u origin main develop --tags
```
