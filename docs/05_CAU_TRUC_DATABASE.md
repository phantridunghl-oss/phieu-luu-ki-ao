# Thiết kế Cơ sở Dữ liệu PostgreSQL / Supabase — **PHIÊU LƯU KÌ ẢO**

> Toàn bộ schema được triển khai trong [`0001_initial_schema.sql`](../supabase/migrations/0001_initial_schema.sql) kèm **Row Level Security (RLS)**.

---

## 1. Sơ đồ Quan hệ Thực thể (ERD)

```mermaid
erDiagram
    users ||--o{ characters : "owns"
    characters ||--|| character_stats : "has"
    characters ||--|| progression : "tracks"
    characters ||--o{ inventories : "holds"
    characters ||--o{ equipment : "equips"
    characters ||--o{ skills : "unlocks"
    characters ||--o{ quests : "progresses"
    characters ||--o{ materials : "collects"
    characters ||--o{ transactions : "logs"
    characters ||--o{ character_boss_limits : "daily_runs"

    users {
        uuid id PK
        text email UK
        int max_characters
        timestamptz created_at
    }
    characters {
        uuid id PK
        uuid user_id FK
        text name UK
        int level
        numeric exp
        int realm_index
        int sub_realm_index
        text active_weapon_line
        text current_map_id
        numeric gold
        numeric jade
    }
    character_stats {
        uuid character_id PK
        numeric base_atk
        numeric max_hp
        numeric current_hp
        int max_mana
        int current_mana
        int defense
    }
    progression {
        uuid character_id PK
        jsonb unlocked_maps
        jsonb boss_defeats
        jsonb sword_unlocks
        boolean kiem_tran_unlocked
    }
```

---

## 2. Danh sách Bảng & Vai trò Chi tiết

### Bảng cốt lõi theo yêu cầu hệ thống
1. **`users`**: Hồ sơ tài khoản liên kết `auth.users(id)` (Supabase Auth lưu hash mật khẩu an toàn, **không bao giờ lưu mật khẩu văn bản thuần**), giới hạn `max_characters` (mặc định 3).
2. **`characters`**: Tên nhân vật (duy nhất), `level` (`1..9999`), `exp` (`NUMERIC(38,0)`), `realm_index` (`1..14`), `sub_realm_index` (`1..4`), `active_weapon_line`, vị trí đứng (`current_map_id`, `pos_x`, `pos_y`), tiền tệ (`gold`, `jade`).
3. **`character_stats`**: Chỉ số server tính lại từ `level` và trang bị (`base_atk`, `max_hp`, `current_hp`, `max_mana`, `current_mana`, `defense`, `move_speed`).
4. **`inventories`**: Vật phẩm trong túi (`item_id`, `item_type`, `quantity`, `upgrade_level`, `stars`, `pity_luck`, `grade`, `metadata`).
5. **`equipment`**: Các ô đang mặc (`slot`: `weapon`, `helmet`, `armor`, `bracers`, `boots`, `sword_1..4`) trỏ tới `inventories.id`.
6. **`skills`**: Kỹ năng đã mở khóa, cấp kỹ năng và cấu hình phím tắt trên màn hình cảm ứng.
7. **`quests`**: Tiến trình từng nhiệm vụ (`quest_id`, `status`, `progress_json`, `completed_at`).
8. **`progression`**: Khu vực đã mở, số lần hạ Boss từng loại, trạng thái mở khóa Tru Tiên Tứ Kiếm & Tru Tiên Kiếm Trận.
9. **`materials`**: Số lượng nguyên liệu và mảnh nguyên liệu theo nhân vật (`material_id`, `quantity >= 0`).
10. **`transactions`**: Nhật ký bất biến (`action_type`, `item_deltas`, `currency_deltas`, `server_seed`, `created_at`) phục vụ kiểm toán chống nhân bản (dupe) và khôi phục sự cố.

### Bảng bổ trợ MMORPG & Vận hành
11. **`character_boss_limits`**: Theo dõi giới hạn **3 lượt đánh Boss/ngày** (`boss_id`, `run_date`, `runs_used`, `extra_ticket_used`).
12. **`parties` & `party_members`**: Trạng thái tổ đội (tối đa 4 người cho đánh Boss & Phó bản Tru Tiên Kiếm Trận).
13. **`chat_messages`**: Lưu lịch sử chat Thế giới / Nhóm gần nhất.
14. **`data_versions`**: Theo dõi phiên bản dữ liệu cân bằng (`1.0.0`) và lịch sử nâng cấp nội dung.

---

## 3. Bảo mật RLS & Chống Nhân bản Vật phẩm

- **Row Level Security (RLS)**:
  - Người dùng (`authenticated`) chỉ được `SELECT` các dòng thuộc `auth.uid() = user_id` (hoặc qua `character_id` thuộc `user_id` của mình).
  - Client **bị chặn `INSERT / UPDATE / DELETE` trực tiếp** lên `characters`, `character_stats`, `inventories`, `equipment`, `materials`, `progression`, `transactions` — mọi thay đổi trạng thái game bắt buộc đi qua **Authoritative Game Server** sử dụng `service_role`.
- **Chống nhân bản (Anti-Dupe)**:
  - Mọi thao tác tiêu hao nguyên liệu (rèn, nâng sao, đổi 10 mảnh = 1, dùng Vé Thiên Cung) thực hiện trong **PostgreSQL Transaction (`BEGIN ... COMMIT`)** với kiểm tra `quantity >= required` và `FOR UPDATE` khóa dòng trước khi trừ, đồng thời ghi 1 dòng vào `transactions`.
