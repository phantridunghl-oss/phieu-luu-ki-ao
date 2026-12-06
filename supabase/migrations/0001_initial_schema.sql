-- ==========================================================
-- PHIÊU LƯU KÌ ẢO — Migration 0001: Schema Khởi Tạo & RLS
-- Dành cho PostgreSQL / Supabase
-- ==========================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ----------------------------------------------------------
-- Helper Trigger: tự động cập nhật updated_at
-- ----------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ----------------------------------------------------------
-- 1. Quản lý phiên bản dữ liệu game
-- ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.data_versions (
    version TEXT PRIMARY KEY,
    description TEXT NOT NULL,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.data_versions (version, description)
VALUES ('1.0.0', 'Khởi tạo dữ liệu cân bằng 9.999 cấp, 14 đại cảnh giới và 3 tuyến thần khí')
ON CONFLICT (version) DO NOTHING;

-- ----------------------------------------------------------
-- 2. Hồ sơ tài khoản (liên kết Supabase Auth auth.users)
-- Không bao giờ lưu mật khẩu dạng văn bản thuần.
-- ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.users (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT UNIQUE NOT NULL,
    display_name TEXT,
    max_characters INTEGER NOT NULL DEFAULT 3 CHECK (max_characters BETWEEN 1 AND 10),
    is_banned BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_users_updated_at
BEFORE UPDATE ON public.users
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------
-- 3. Nhân vật
-- Dùng NUMERIC(38,0) cho exp, gold, jade để không tràn số khi lên tới 9.999 cấp.
-- ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.characters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    name TEXT UNIQUE NOT NULL CHECK (char_length(name) BETWEEN 2 AND 24),
    level INTEGER NOT NULL DEFAULT 1 CHECK (level BETWEEN 1 AND 9999),
    exp NUMERIC(38, 0) NOT NULL DEFAULT 0 CHECK (exp >= 0),
    realm_index INTEGER NOT NULL DEFAULT 1 CHECK (realm_index BETWEEN 1 AND 14),
    sub_realm_index INTEGER NOT NULL DEFAULT 1 CHECK (sub_realm_index BETWEEN 1 AND 4),
    active_weapon_line TEXT NOT NULL DEFAULT 'nhu_y_kim_co_bong'
        CHECK (active_weapon_line IN ('nhu_y_kim_co_bong', 'no_lien_chau', 'tru_tien_tu_kiem')),
    active_stance TEXT NOT NULL DEFAULT 'tieu_tuong',
    current_map_id TEXT NOT NULL DEFAULT 'thien_cung',
    pos_x DOUBLE PRECISION NOT NULL DEFAULT 640,
    pos_y DOUBLE PRECISION NOT NULL DEFAULT 420,
    gold NUMERIC(38, 0) NOT NULL DEFAULT 0 CHECK (gold >= 0),
    jade NUMERIC(38, 0) NOT NULL DEFAULT 0 CHECK (jade >= 0),
    last_saved_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_characters_user_id ON public.characters(user_id);

CREATE TRIGGER trg_characters_updated_at
BEFORE UPDATE ON public.characters
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------
-- 4. Chỉ số nhân vật (tính ở server từ cấp độ + trang bị)
-- ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.character_stats (
    character_id UUID PRIMARY KEY REFERENCES public.characters(id) ON DELETE CASCADE,
    base_atk NUMERIC(38, 0) NOT NULL DEFAULT 10 CHECK (base_atk >= 1),
    bonus_atk NUMERIC(38, 0) NOT NULL DEFAULT 0 CHECK (bonus_atk >= 0),
    max_hp NUMERIC(38, 0) NOT NULL DEFAULT 120 CHECK (max_hp >= 1),
    current_hp NUMERIC(38, 0) NOT NULL DEFAULT 120 CHECK (current_hp >= 0),
    max_mana INTEGER NOT NULL DEFAULT 100 CHECK (max_mana >= 0),
    current_mana INTEGER NOT NULL DEFAULT 100 CHECK (current_mana >= 0),
    defense INTEGER NOT NULL DEFAULT 0 CHECK (defense >= 0),
    move_speed INTEGER NOT NULL DEFAULT 220 CHECK (move_speed > 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_character_stats_updated_at
BEFORE UPDATE ON public.character_stats
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------
-- 5. Túi đồ (vật phẩm, vũ khí, giáp, vé)
-- ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.inventories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    character_id UUID NOT NULL REFERENCES public.characters(id) ON DELETE CASCADE,
    item_id TEXT NOT NULL,
    item_type TEXT NOT NULL CHECK (item_type IN ('weapon', 'armor', 'material', 'fragment', 'consumable', 'ticket')),
    quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 0),
    upgrade_level INTEGER NOT NULL DEFAULT 1 CHECK (upgrade_level BETWEEN 1 AND 5),
    stars INTEGER NOT NULL DEFAULT 0 CHECK (stars BETWEEN 0 AND 5),
    pity_luck INTEGER NOT NULL DEFAULT 0 CHECK (pity_luck BETWEEN 0 AND 100),
    grade TEXT DEFAULT 'Linh Khí' CHECK (grade IN ('Linh Khí', 'Bảo Khí', 'Tiên Khí')),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inventories_char_item ON public.inventories(character_id, item_id);

CREATE TRIGGER trg_inventories_updated_at
BEFORE UPDATE ON public.inventories
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------
-- 6. Trang bị đang mặc
-- ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.equipment (
    character_id UUID NOT NULL REFERENCES public.characters(id) ON DELETE CASCADE,
    slot TEXT NOT NULL CHECK (slot IN (
        'weapon', 'helmet', 'armor', 'bracers', 'boots',
        'sword_tru_tien', 'sword_luc_tien', 'sword_ham_tien', 'sword_tuyet_tien'
    )),
    inventory_item_id UUID REFERENCES public.inventories(id) ON DELETE SET NULL,
    equipped_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (character_id, slot)
);

-- ----------------------------------------------------------
-- 7. Kỹ năng đã mở khóa & cấp độ
-- ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.skills (
    character_id UUID NOT NULL REFERENCES public.characters(id) ON DELETE CASCADE,
    skill_id TEXT NOT NULL,
    skill_level INTEGER NOT NULL DEFAULT 1 CHECK (skill_level >= 1),
    is_unlocked BOOLEAN NOT NULL DEFAULT TRUE,
    hotbar_slot INTEGER CHECK (hotbar_slot BETWEEN 1 AND 8),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (character_id, skill_id)
);

-- ----------------------------------------------------------
-- 8. Nguyên liệu & Mảnh nguyên liệu
-- ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.materials (
    character_id UUID NOT NULL REFERENCES public.characters(id) ON DELETE CASCADE,
    material_id TEXT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (character_id, material_id)
);

-- ----------------------------------------------------------
-- 9. Nhiệm vụ
-- ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.quests (
    character_id UUID NOT NULL REFERENCES public.characters(id) ON DELETE CASCADE,
    quest_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'locked' CHECK (status IN ('locked', 'active', 'completed')),
    progress JSONB NOT NULL DEFAULT '{}'::jsonb,
    completed_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (character_id, quest_id)
);

-- ----------------------------------------------------------
-- 10. Tiến trình tổng thể (Bản đồ, Boss, Tứ Kiếm)
-- ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.progression (
    character_id UUID PRIMARY KEY REFERENCES public.characters(id) ON DELETE CASCADE,
    unlocked_maps JSONB NOT NULL DEFAULT '["thien_cung", "hoa_qua_son"]'::jsonb,
    boss_defeats JSONB NOT NULL DEFAULT '{}'::jsonb,
    unlocked_swords JSONB NOT NULL DEFAULT '[]'::jsonb,
    kiem_tran_unlocked BOOLEAN NOT NULL DEFAULT FALSE,
    data_version TEXT NOT NULL DEFAULT '1.0.0' REFERENCES public.data_versions(version),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------
-- 11. Giới hạn đánh Boss hằng ngày (3 lượt/ngày + Vé Thiên Cung)
-- ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.character_boss_limits (
    character_id UUID NOT NULL REFERENCES public.characters(id) ON DELETE CASCADE,
    boss_id TEXT NOT NULL,
    run_date DATE NOT NULL DEFAULT CURRENT_DATE,
    free_runs_used INTEGER NOT NULL DEFAULT 0 CHECK (free_runs_used BETWEEN 0 AND 3),
    extra_runs_used INTEGER NOT NULL DEFAULT 0 CHECK (extra_runs_used >= 0),
    PRIMARY KEY (character_id, boss_id, run_date)
);

-- ----------------------------------------------------------
-- 12. Nhật ký giao dịch & chống nhân bản vật phẩm (bất biến)
-- ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    character_id UUID NOT NULL REFERENCES public.characters(id) ON DELETE CASCADE,
    action_type TEXT NOT NULL CHECK (action_type IN (
        'monster_drop', 'boss_reward', 'forge_upgrade', 'forge_star',
        'fragment_convert', 'quest_reward', 'level_up', 'realm_breakthrough', 'admin_adjust'
    )),
    item_deltas JSONB NOT NULL DEFAULT '{}'::jsonb,
    currency_deltas JSONB NOT NULL DEFAULT '{}'::jsonb,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transactions_char_time ON public.transactions(character_id, created_at DESC);

-- ----------------------------------------------------------
-- 13. Tổ đội & Chat MMORPG
-- ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.parties (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    leader_character_id UUID NOT NULL REFERENCES public.characters(id) ON DELETE CASCADE,
    max_members INTEGER NOT NULL DEFAULT 4 CHECK (max_members BETWEEN 2 AND 4),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.party_members (
    party_id UUID NOT NULL REFERENCES public.parties(id) ON DELETE CASCADE,
    character_id UUID UNIQUE NOT NULL REFERENCES public.characters(id) ON DELETE CASCADE,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (party_id, character_id)
);

CREATE TABLE IF NOT EXISTS public.chat_messages (
    id BIGSERIAL PRIMARY KEY,
    channel TEXT NOT NULL CHECK (channel IN ('world', 'party', 'system')),
    party_id UUID REFERENCES public.parties(id) ON DELETE CASCADE,
    sender_character_id UUID REFERENCES public.characters(id) ON DELETE SET NULL,
    sender_name TEXT NOT NULL,
    content TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 300),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_channel_time ON public.chat_messages(channel, created_at DESC);

-- ==========================================================
-- ROW LEVEL SECURITY (RLS)
-- Nguyên tắc:
--   - Người chơi chỉ được XEM (SELECT) dữ liệu thuộc sở hữu của mình.
--   - Mọi ghi/sửa cấp độ, chỉ số, túi đồ, nguyên liệu, tiền tệ đều do
--     Authoritative Server thực hiện qua service_role (bypass RLS).
-- ==========================================================
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.characters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.character_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipment ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.skills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.progression ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.character_boss_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.parties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.party_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

-- Users: chỉ xem/sửa tên hiển thị của chính mình
CREATE POLICY users_select_own ON public.users
    FOR SELECT USING (auth.uid() = id);

CREATE POLICY users_insert_own ON public.users
    FOR INSERT WITH CHECK (auth.uid() = id);

CREATE POLICY users_update_display_own ON public.users
    FOR UPDATE USING (auth.uid() = id)
    WITH CHECK (auth.uid() = id);

-- Characters & sub-tables: chỉ xem dữ liệu thuộc nhân vật của auth.uid()
CREATE POLICY characters_select_own ON public.characters
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY stats_select_own ON public.character_stats
    FOR SELECT USING (EXISTS (
        SELECT 1 FROM public.characters c WHERE c.id = character_id AND c.user_id = auth.uid()
    ));

CREATE POLICY inventories_select_own ON public.inventories
    FOR SELECT USING (EXISTS (
        SELECT 1 FROM public.characters c WHERE c.id = character_id AND c.user_id = auth.uid()
    ));

CREATE POLICY equipment_select_own ON public.equipment
    FOR SELECT USING (EXISTS (
        SELECT 1 FROM public.characters c WHERE c.id = character_id AND c.user_id = auth.uid()
    ));

CREATE POLICY skills_select_own ON public.skills
    FOR SELECT USING (EXISTS (
        SELECT 1 FROM public.characters c WHERE c.id = character_id AND c.user_id = auth.uid()
    ));

CREATE POLICY materials_select_own ON public.materials
    FOR SELECT USING (EXISTS (
        SELECT 1 FROM public.characters c WHERE c.id = character_id AND c.user_id = auth.uid()
    ));

CREATE POLICY quests_select_own ON public.quests
    FOR SELECT USING (EXISTS (
        SELECT 1 FROM public.characters c WHERE c.id = character_id AND c.user_id = auth.uid()
    ));

CREATE POLICY progression_select_own ON public.progression
    FOR SELECT USING (EXISTS (
        SELECT 1 FROM public.characters c WHERE c.id = character_id AND c.user_id = auth.uid()
    ));

CREATE POLICY boss_limits_select_own ON public.character_boss_limits
    FOR SELECT USING (EXISTS (
        SELECT 1 FROM public.characters c WHERE c.id = character_id AND c.user_id = auth.uid()
    ));

CREATE POLICY transactions_select_own ON public.transactions
    FOR SELECT USING (EXISTS (
        SELECT 1 FROM public.characters c WHERE c.id = character_id AND c.user_id = auth.uid()
    ));

CREATE POLICY chat_select_world ON public.chat_messages
    FOR SELECT USING (
        channel = 'world'
        OR channel = 'system'
        OR (
            channel = 'party' AND EXISTS (
                SELECT 1 FROM public.party_members pm
                JOIN public.characters c ON c.id = pm.character_id
                WHERE pm.party_id = chat_messages.party_id AND c.user_id = auth.uid()
            )
        )
    );
