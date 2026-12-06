# Sơ đồ Kiến trúc Hệ thống — **PHIÊU LƯU KÌ ẢO**

> Hệ thống được thiết kế theo mô hình **Authoritative Server (Máy chủ có thẩm quyền)** nhằm bảo vệ toàn bộ công thức cân bằng, vật phẩm, tiền tệ và tiến trình nhân vật khỏi gian lận phía trình duyệt.

---

## 1. Kiến trúc Tổng thể (High-Level Architecture)

```mermaid
flowchart TB
    subgraph ClientLayer["Client Mobile & Web (PWA)"]
        UI["Phaser 3 + DOM Overlay (Joystick, Kỹ năng, Lò rèn)"]
        AuthC["Supabase Auth SDK (Email/Password, Session JWT)"]
        NetC["Colyseus WebSocket Client"]
        PWA["Service Worker + Manifest (Cài đặt Android/iOS)"]
    end

    subgraph ServerLayer["Authoritative Game Server (Node.js + TypeScript + Colyseus)"]
        AuthGuard["JWT Auth Middleware"]
        Rooms["Game Rooms (Thiên Cung, Khu Vực, Đấu Trường Boss)"]
        Combat["Combat & BigInt Math Engine (shared/balance)"]
        Systems["Monster AI, Loot, Forge, Party, Chat, Anti-Cheat"]
        AutoSave["Persistence & Auto-Save Service"]
    end

    subgraph CloudLayer["Supabase Cloud"]
        SupaAuth["Supabase Auth (Xác minh Email, Quên/Đổi MK)"]
        PG["PostgreSQL Database + RLS"]
    end

    UI <--> NetC
    AuthC <--> SupaAuth
    NetC <-->|"WebSocket + JWT"| AuthGuard
    AuthGuard --> Rooms
    Rooms <--> Combat
    Rooms <--> Systems
    Systems --> AutoSave
    AutoSave <-->|"Service Role Key (Server Only)"| PG
```

---

## 2. Luồng Chiến đấu & Chống Gian lận (Authoritative Combat Flow)

Client **không bao giờ** gửi kết quả sát thương, EXP hay vật phẩm nhặt được lên server. Client chỉ gửi **ý định thao tác** (`move`, `basic_attack`, `cast_skill`, `toggle_stance`, `craft_upgrade`).

```mermaid
sequenceDiagram
    participant C as "Client (Phaser 3)"
    participant R as "Colyseus Map Room"
    participant M as "CombatBigInt + AntiCheat"
    participant DB as "Supabase PostgreSQL"

    C->>R: "cast_skill(skillId, targetId, dirX, dirY)"
    R->>M: "Kiểm tra hồi chiêu, Mana/Linh Tiễn, khoảng cách, trạng thái"
    alt Hợp lệ
        M->>M: "Tính sát thương bằng BigInt (Công, Hệ số, Áp chế 4^n)"
        R-->>C: "Broadcast skill_fx + damage_number (string) + HP mới"
        opt Mục tiêu bị hạ gục
            R->>M: "Roll tỉ lệ rơi + thưởng +10% (khắc chế không trúng đòn)"
            R->>DB: "Transaction cộng EXP, Vàng, Nguyên liệu & Auto-save"
            R-->>C: "Thông báo loot + cập nhật Túi đồ/Cấp/Cảnh giới"
        end
    else Không hợp lệ (hack cooldown/tầm đánh)
        R-->>C: "Từ chối thao tác + ghi log cảnh báo"
    end
```

---

## 3. Luồng Xác thực, Đồng bộ Đám mây & Chuyển Thiết bị

1. **Đăng nhập / Khôi phục phiên**: Người chơi đăng nhập qua Supabase Auth (`email + password`); SDK tự lưu token phiên hợp lệ để khôi phục khi tải lại trang.
2. **Đổi điện thoại / Cài lại game**: Khi đăng nhập cùng tài khoản trên thiết bị mới, Client gửi `access_token` lên Game Server; Server xác thực JWT, tải toàn bộ nhân vật, chỉ số, trang bị, túi đồ, nguyên liệu, nhiệm vụ, lượt Boss từ PostgreSQL về ngay lập tức.
3. **Lưu tự động (Auto-Save) & Chống mất dữ liệu**:
   - Ghi ngay lập tức (event-driven transaction) tại 8 sự kiện quan trọng: **Thăng cấp**, **Đột phá cảnh giới**, **Nhận vật phẩm/Boss loot**, **Trang bị**, **Cường hóa/Rèn**, **Hoàn thành nhiệm vụ**, **Đánh bại Boss**, **Đăng xuất / Ngắt kết nối**.
   - Ngoài ra có **checkpoint định kỳ mỗi 60 giây** khi đang online.
   - Không dùng `LocalStorage` để lưu dữ liệu nhân vật (chỉ dùng cho cài đặt âm thanh/độ nhạy joystick).

---

## 4. Kiến trúc Mở rộng Nội dung (Data-Driven + Versioning)

- Toàn bộ dữ liệu cân bằng (`shared/balance/*.json`) và nội dung (`shared/configs/*.json`) đều mang trường `dataVersion` (`"1.0.0"`).
- **Thêm khu vực / quái / boss mới**: chỉ cần thêm entry vào `maps.json` và `monsters_bosses.json` + asset ảnh; engine bản đồ & AI đọc cấu hình chung mà không cần sửa core code.
- **Thêm vũ khí / kỹ năng / cảnh giới mới**: mở rộng `weapons.json` hoặc thêm mốc trong `balance_config.json` kèm migration SQL tuần tự (`supabase/migrations/0002_...sql`).
