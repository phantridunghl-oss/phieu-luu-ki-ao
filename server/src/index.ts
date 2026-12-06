import 'dotenv/config';
import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { Server } from 'colyseus';
import { WebSocketTransport } from '@colyseus/ws-transport';
import {
  applyExpGain,
  balanceConfig,
  computeDamage,
  convertFragments,
  getAllPlayableMaps,
  getBossArenas,
  getCoreMaps,
  mapsConfig,
  MAX_LEVEL,
  rollMonsterDrops,
  triggerBreakthrough,
  upgradeEquipmentLevel,
  upgradeEquipmentStar,
  type WeaponLineId,
} from '@plka/shared';
import { ThienCungRoom } from './rooms/ThienCungRoom';
import { WorldMapRoom } from './rooms/WorldMapRoom';
import { socialHub } from './services/SocialHub';
import { getSupabaseAdmin, isSupabaseCloudEnabled } from './database/supabaseAdmin';
import { requireAuth, type AuthenticatedRequest } from './auth/authMiddleware';
import {
  InMemoryCharacterRepository,
  MAX_CHARACTERS_PER_ACCOUNT,
  SupabaseCharacterRepository,
  type ICharacterRepository,
} from './services/CharacterRepository';

const PORT = Number(process.env.PORT ?? 2567);
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN ?? '*';

const supabaseAdmin = getSupabaseAdmin();
const characterRepo: ICharacterRepository = supabaseAdmin
  ? new SupabaseCharacterRepository(supabaseAdmin)
  : new InMemoryCharacterRepository();

const app = express();
app.use(cors({ origin: CLIENT_ORIGIN }));
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    game: 'Phiêu Lưu Kì Ảo',
    dataVersion: balanceConfig.dataVersion,
    maxLevel: MAX_LEVEL,
    cloudEnabled: isSupabaseCloudEnabled(),
  });
});

app.get('/api/auth/status', (_req, res) => {
  res.json({
    cloudEnabled: isSupabaseCloudEnabled(),
    provider: 'supabase',
    maxCharactersPerAccount: MAX_CHARACTERS_PER_ACCOUNT,
  });
});

app.get('/api/characters', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const list = await characterRepo.listByUser(req.authUser!.userId);
    res.json({ characters: list, maxCharacters: MAX_CHARACTERS_PER_ACCOUNT });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/characters', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { name, weaponLine } = req.body ?? {};
    const validLine: WeaponLineId =
      weaponLine === 'no_lien_chau' || weaponLine === 'tru_tien_tu_kiem'
        ? weaponLine
        : 'nhu_y_kim_co_bong';
    const created = await characterRepo.createCharacter({
      userId: req.authUser!.userId,
      email: req.authUser!.email,
      name: String(name ?? ''),
      weaponLine: validLine,
    });
    res.status(201).json({ character: created });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.get('/api/characters/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const char = await characterRepo.getByIdForUser(
      String(req.params.id),
      req.authUser!.userId
    );
    if (!char) {
      res.status(404).json({ error: 'Không tìm thấy nhân vật.' });
      return;
    }
    res.json({ character: char });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/characters/:id/save', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body ?? {};
    const saved = await characterRepo.saveForUser({
      characterId: String(req.params.id),
      userId: req.authUser!.userId,
      reason: String(body.reason ?? 'periodic_autosave'),
      level: Number(body.level ?? 1),
      exp: String(body.exp ?? '0'),
      currentHp: String(body.currentHp ?? '120'),
      weaponLine: body.weaponLine ?? 'nhu_y_kim_co_bong',
      stance: body.stance ?? 'tieu_tuong',
      activeSword: body.activeSword ?? 'tru_tien',
      currentMapId: String(body.currentMapId ?? 'thien_cung'),
      posX: Number(body.posX ?? 640),
      posY: Number(body.posY ?? 430),
      gold: String(body.gold ?? '0'),
      materials: body.materials ?? {},
      equipment: body.equipment,
      bossRunsUsedToday: Number(body.bossRunsUsedToday ?? 0),
      bossDefeats: body.bossDefeats ?? {},
      visitedMaps: body.visitedMaps ?? ['thien_cung'],
    });
    res.json({ character: saved });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.get('/api/maps', (_req, res) => {
  res.json({
    dataVersion: mapsConfig.dataVersion,
    playableCount: getAllPlayableMaps().length,
    coreMaps: getCoreMaps(),
    bossArenas: getBossArenas(),
    expansionCount: mapsConfig.expansionZones.length,
  });
});

app.post('/api/balance/simulate', (req, res) => {
  const { attackerLevel, targetLevel, skillCoeffBps, ignoreOneSuppression } = req.body ?? {};
  const result = computeDamage({
    attackerLevel: Number(attackerLevel ?? 1),
    targetLevel: Number(targetLevel ?? 1),
    skillCoeffBps: Number(skillCoeffBps ?? 10000),
    ignoreOneSuppression: Boolean(ignoreOneSuppression),
  });
  res.json(result);
});

app.post('/api/combat/roll-loot', (req, res) => {
  const { monsterId, counteredNoHit } = req.body ?? {};
  const roll = rollMonsterDrops(String(monsterId ?? ''), {
    counteredNoHit: Boolean(counteredNoHit),
  });
  res.json({
    monsterId: String(monsterId ?? ''),
    items: roll.items,
    gold: roll.gold.toString(),
    noHitBonusApplied: roll.noHitBonusApplied,
  });
});

app.post('/api/forge/upgrade-star', (req, res) => {
  const { item, weaponLine, materials, gold } = req.body ?? {};
  const result = upgradeEquipmentStar({
    item,
    weaponLine: weaponLine ?? 'nhu_y_kim_co_bong',
    materials: materials ?? {},
    gold: String(gold ?? '0'),
  });
  res.json(result);
});

app.post('/api/forge/upgrade-level', (req, res) => {
  const { item, weaponLine, materials, gold } = req.body ?? {};
  const result = upgradeEquipmentLevel({
    item,
    weaponLine: weaponLine ?? 'nhu_y_kim_co_bong',
    materials: materials ?? {},
    gold: String(gold ?? '0'),
  });
  res.json(result);
});

app.post('/api/forge/convert-fragments', (req, res) => {
  const { fragmentId, times, materials } = req.body ?? {};
  const result = convertFragments({
    fragmentId: String(fragmentId ?? ''),
    times: times !== undefined ? Number(times) : undefined,
    materials: materials ?? {},
  });
  res.json(result);
});

app.post('/api/progression/breakthrough-check', (req, res) => {
  const { level, exp, gainExp, attemptBreakthrough } = req.body ?? {};
  const currentExp = BigInt(exp ?? '0');
  const gain = BigInt(gainExp ?? '0');
  const gained = applyExpGain(Number(level ?? 1), currentExp, gain);

  if (attemptBreakthrough) {
    const bt = triggerBreakthrough(gained.level, gained.exp);
    res.json({
      success: bt.success,
      reason: bt.reason,
      level: bt.level,
      exp: bt.exp.toString(),
      expRequired: bt.expRequired.toString(),
      realm: bt.newRealm,
      stats: bt.stats,
    });
    return;
  }

  res.json({
    level: gained.level,
    exp: gained.exp.toString(),
    expRequired: gained.expRequired.toString(),
    levelsGained: gained.levelsGained,
    pendingBreakthrough: gained.pendingBreakthrough,
    realm: gained.realm,
    stats: gained.stats,
  });
});

app.get('/api/social/status', (_req, res) => {
  res.json(socialHub.getStats());
});

const httpServer = http.createServer(app);
const gameServer = new Server({
  transport: new WebSocketTransport({
    server: httpServer,
  }),
});

gameServer.define('world_map', WorldMapRoom).filterBy(['mapId']);
gameServer.define('thien_cung', ThienCungRoom);

httpServer.listen(PORT, () => {
  console.log(`[PLKA Server] Listening on http://localhost:${PORT}`);
});
