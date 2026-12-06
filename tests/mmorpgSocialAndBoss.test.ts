import { describe, expect, it } from 'vitest';
import {
  ATTACK_MIN_INTERVAL_MS,
  CHAT_MAX_LENGTH,
  CHAT_RATE_LIMIT_MS,
  computePartyExpShare,
  distributeBossRewards,
  MAX_PARTY_SIZE,
  MOVE_MAX_DELTA_PER_PACKET,
  sanitizeChatText,
  validateAntiCheatMove,
  validateRateLimit,
} from '../shared/social/mmorpgRules';
import { SocialHub } from '../server/src/services/SocialHub';

describe('MMORPG Social, Boss Co-op & Anti-Cheat (Stage 8)', () => {
  it('sanitizeChatText loại bỏ thẻ HTML, giới hạn 200 ký tự và từ chối chuỗi rỗng', () => {
    expect(sanitizeChatText('   \t\n   ')).toBe('');
    expect(sanitizeChatText('<script>alert(1)</script>Chào đạo hữu!')).toBe(
      'scriptalert(1)/scriptChào đạo hữu!'
    );

    const longInput = 'A'.repeat(260);
    const cleaned = sanitizeChatText(longInput);
    expect(cleaned).toHaveLength(CHAT_MAX_LENGTH);
  });

  it('computePartyExpShare tính EXP tổ đội chuẩn BigInt (1=100%, 2=60%, 4=40%)', () => {
    expect(computePartyExpShare(1000n, 1)).toBe(1000n);
    expect(computePartyExpShare(1000n, 2)).toBe(600n); // (1000 * 120%)/2 = 600
    expect(computePartyExpShare(1000n, 4)).toBe(400n); // (1000 * 160%)/4 = 400

    // Độ chính xác BigInt vượt Number.MAX_SAFE_INTEGER
    const hugeExp = 9_007_199_254_740_991_000n;
    expect(computePartyExpShare(hugeExp, 2)).toBe((hugeExp * 120n) / 100n / 2n);
  });

  it('distributeBossRewards chia thưởng 3 người theo sát thương + MVP bonus + loại 0 sát thương', () => {
    const shares = distributeBossRewards({
      bossId: 'hac_phong_dai_vuong',
      baseExp: 10_000n,
      rng: () => 0.1,
      contributions: [
        { sessionId: 's1', name: 'Ngộ Không', level: 30, damage: 6000n },
        { sessionId: 's2', name: 'Cao Lỗ', level: 28, damage: 3000n },
        { sessionId: 's3', name: 'Thông Thiên', level: 25, damage: 1000n },
        { sessionId: 's4', name: 'Đứng Ngoài', level: 10, damage: 0n },
      ],
    });

    expect(shares).toHaveLength(3);
    expect(shares.find((s) => s.sessionId === 's4')).toBeUndefined();

    const s1 = shares.find((s) => s.sessionId === 's1')!;
    const s2 = shares.find((s) => s.sessionId === 's2')!;
    const s3 = shares.find((s) => s.sessionId === 's3')!;

    expect(s1.isTopDamage).toBe(true);
    expect(s2.isTopDamage).toBe(false);
    expect(s3.isTopDamage).toBe(false);

    expect(s1.contributionPct).toBe(60);
    expect(s2.contributionPct).toBe(30);
    expect(s3.contributionPct).toBe(10);
    expect(s1.contributionPct + s2.contributionPct + s3.contributionPct).toBe(100);

    // s1: baseFloor(2000) + prop(4800) = 6800, +15% MVP = 7820
    expect(s1.expReward).toBe('7820');
    // s2: baseFloor(2000) + prop(2400) = 4400
    expect(s2.expReward).toBe('4400');
    // s3: baseFloor(2000) + prop(800) = 2800
    expect(s3.expReward).toBe('2800');

    expect(s1.items.length).toBeGreaterThan(0);
    expect(s2.items.length).toBeGreaterThan(0);
    expect(s3.items.length).toBeGreaterThan(0);
  });

  it('SocialHub: lập tổ đội tối đa 4 người, chuyển đội trưởng khi rời, cô lập chat nhóm và chặn spam', () => {
    const hub = new SocialHub();
    const inbox = new Map<string, Array<{ type: string; payload: unknown }>>();
    const reg = (sid: string, name: string, mapId: string) => {
      inbox.set(sid, []);
      hub.registerClient({
        sessionId: sid,
        name,
        level: 20,
        mapId,
        send: (type, payload) => inbox.get(sid)!.push({ type, payload }),
      });
    };

    reg('p1', 'Nhất Ca', 'thien_cung');
    reg('p2', 'Nhị Đệ', 'hoa_qua_son');
    reg('p3', 'Tam Muội', 'hac_phong_son');
    reg('p4', 'Tứ Đệ', 'dong_hai');
    reg('p5', 'Ngũ Sư', 'kim_si_linh');

    const created = hub.createParty('p1');
    expect(created.ok).toBe(true);
    const partyId = created.party!.id;

    for (const sid of ['p2', 'p3', 'p4']) {
      expect(hub.inviteToParty('p1', { targetSessionId: sid }).ok).toBe(true);
      expect(hub.acceptPartyInvite(sid, partyId).ok).toBe(true);
    }

    expect(hub.getPartyForSession('p1')!.members).toHaveLength(MAX_PARTY_SIZE);

    // Người thứ 5 bị từ chối vì đã đủ 4 thành viên
    const fifthInvite = hub.inviteToParty('p1', { targetSessionId: 'p5' });
    expect(fifthInvite.ok).toBe(false);
    expect(fifthInvite.error).toContain(String(MAX_PARTY_SIZE));

    // Chat Thế giới truyền tới tất cả bản đồ (kể cả p5 ở Kim Sí Lĩnh)
    const worldRes = hub.postChat('p1', 'world', 'Hẹn đánh Hắc Hùng Tinh!', 10_000);
    expect(worldRes.ok).toBe(true);
    expect(inbox.get('p5')!.some((m) => m.type === 'chat_message')).toBe(true);

    // Chat Nhóm chỉ gửi tới p1..p4, p5 không nhận được
    const p5Before = inbox.get('p5')!.length;
    const p2Before = inbox.get('p2')!.length;
    const partyRes = hub.postChat('p1', 'party', 'Chiến thuật: Định Hải mở màn!', 12_000);
    expect(partyRes.ok).toBe(true);
    expect(inbox.get('p5')!.length).toBe(p5Before);
    expect(inbox.get('p2')!.length).toBe(p2Before + 1);

    // Chống spam chat trong CHAT_RATE_LIMIT_MS (1200ms)
    const spamRes = hub.postChat('p1', 'world', 'Spam!', 12_000 + CHAT_RATE_LIMIT_MS - 100);
    expect(spamRes.ok).toBe(false);

    // Đội trưởng rời đội -> chuyển quyền đội trưởng cho người kế tiếp (p2)
    hub.leaveParty('p1');
    const updatedParty = hub.getPartyForSession('p2');
    expect(updatedParty).not.toBeNull();
    expect(updatedParty!.leaderId).toBe('p2');
    expect(updatedParty!.members).toHaveLength(3);

    // Rời hết -> giải tán đội
    hub.leaveParty('p2');
    hub.leaveParty('p3');
    hub.leaveParty('p4');
    expect(hub.getPartyForSession('p4')).toBeNull();
    expect(hub.getStats().activeParties).toBe(0);
  });

  it('chống gian lận di chuyển dịch chuyển tức thời (>240px) và đánh nhanh (<180ms)', () => {
    const validMove = validateAntiCheatMove(500, 500, 560, 540, 1400, 900);
    expect(validMove.ok).toBe(true);
    expect(validMove.x).toBe(560);
    expect(validMove.y).toBe(540);

    const teleportHack = validateAntiCheatMove(
      100,
      100,
      100 + MOVE_MAX_DELTA_PER_PACKET + 40,
      100,
      1400,
      900
    );
    expect(teleportHack.ok).toBe(false);
    expect(teleportHack.x).toBe(100);

    expect(validateRateLimit(0, 1000, ATTACK_MIN_INTERVAL_MS)).toBe(true);
    expect(validateRateLimit(1000, 1000 + ATTACK_MIN_INTERVAL_MS - 10, ATTACK_MIN_INTERVAL_MS)).toBe(
      false
    );
    expect(validateRateLimit(1000, 1000 + ATTACK_MIN_INTERVAL_MS, ATTACK_MIN_INTERVAL_MS)).toBe(
      true
    );
  });
});
