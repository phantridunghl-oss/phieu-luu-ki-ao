import Phaser from 'phaser';

export type FloatingKind = 'normal' | 'crit' | 'heal' | 'cc' | 'exp' | 'levelup';

export function spawnFloatingText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  kind: FloatingKind = 'normal'
): void {
  if (!scene.sys.isActive()) return;

  const styleMap: Record<FloatingKind, { color: string; fontSize: string; rise: number }> = {
    normal: { color: '#f8fafc', fontSize: '15px', rise: 36 },
    crit: { color: '#fb923c', fontSize: '20px', rise: 48 },
    heal: { color: '#4ade80', fontSize: '15px', rise: 34 },
    cc: { color: '#38bdf8', fontSize: '14px', rise: 32 },
    exp: { color: '#c084fc', fontSize: '14px', rise: 38 },
    levelup: { color: '#fde047', fontSize: '19px', rise: 56 },
  };

  const cfg = styleMap[kind];
  const jitterX = (Math.random() - 0.5) * 26;
  const label = scene.add
    .text(x + jitterX, y, text, {
      fontSize: cfg.fontSize,
      fontStyle: 'bold',
      color: cfg.color,
      stroke: '#0b1220',
      strokeThickness: 4,
    })
    .setOrigin(0.5)
    .setDepth(60);

  if (kind === 'crit') {
    label.setScale(1.15);
  }

  scene.tweens.add({
    targets: label,
    y: y - cfg.rise,
    alpha: { from: 1, to: 0 },
    duration: kind === 'levelup' ? 1400 : 850,
    ease: 'Cubic.easeOut',
    onComplete: () => {
      if (label.scene) label.destroy();
    },
  });
}
