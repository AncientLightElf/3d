import { Vector3 } from 'three';
import type { Arena } from '../combat/Arena';
import type { FoeType } from '../combat/Foe';
import { damp } from '../core/math';
import type { CharacterModel } from '../player/CharacterModel';
import type { Player, Steed as Carrier } from '../player/Player';

const v = new Vector3();

/** A tamed flyer under the rider: a winged beast, or one that gallops on clouds. */
export class Steed implements Carrier {
  readonly seat = new Vector3();
  readonly clear: number;
  readonly haste: number;
  private wait = 0;
  private puff = 0;

  constructor(readonly type: FoeType, readonly body: CharacterModel, private arena: Arena) { const f = type.fly!; this.clear = f.clear; this.haste = f.haste; body.root.scale.setScalar(type.scale); body.play('idle', 0); }

  carry(dt: number, p: Player) {
    const f = this.type.fly!, r = this.body.root, speed = p.velocity.length(); this.wait -= dt; r.position.copy(p.position); r.position.y -= f.sink - Math.sin(performance.now() * 0.0022) * 0.1;
    r.rotation.set(damp(r.rotation.x, Math.max(-0.45, Math.min(0.45, -p.velocity.y * 0.018)), 4, dt), p.yaw, p.bank * 1.1, 'YXZ');
    if (this.wait <= 0) { if (f.wings) this.body.play('run', 0.3, 0.8 + Math.max(0, p.velocity.y) * 0.05 + speed * 0.008); else if (speed > 3) this.body.play('run', 0.25, 0.7 + speed * 0.022); else this.body.play('idle', 0.4); }
    this.body.update(dt, p.velocity); this.body.bone(f.bone)!.getWorldPosition(this.seat); this.seat.add(v.set(0, f.up, f.ahead).applyEuler(r.rotation));
    if (!f.wings && (this.puff -= dt) < 0) { this.puff = 0.03; for (const n of ['footFL', 'footFR', 'footHL', 'footHR']) { const b = this.body.bone(n); if (b) this.arena.fx.burst(b.getWorldPosition(v).setY(v.y - 0.25), 1, { color: 0xbfe4ff, speed: 0.6, life: 1.3, size: 0.42, radius: 0.25 }); } }
  }

  /** The rider's hands are busy, so the beast fights. Returns the pause until its next breath. */
  strike(aim: Vector3, dir: Vector3, home: import('../combat/Foe').Foe | null): number {
    const a = this.arena, f = this.type.fly!, from = this.body.bone(f.mouth)!.getWorldPosition(new Vector3()).addScaledVector(dir, 0.6); this.wait = 0.55; this.body.act(f.wings ? 'cast' : 'slash', f.wings ? 2.2 : 1.4, 0.1);
    const at = aim.clone().sub(from).normalize(); if (f.wings) a.shoot({ from, dir: at, speed: 46, damage: 24, kind: 'orb', scale: 0.5, color: 0xffc850, core: 0xffffff, power: 2.6, trail: 0.7, radius: 0.6, splash: 2.6, home, steer: 4, life: 2.4, sound: 'burst', onHit: (p) => a.fx.bolt(p.clone().setY(p.y + 9), p, 0xffd060, 1.4, 0.25) });
    else for (const s of [-0.12, 0, 0.12]) a.shoot({ from: from.clone(), dir: at.clone().applyAxisAngle(new Vector3(0, 1, 0), s), speed: 40, damage: 9, kind: 'slash', scale: 1.1, color: 0x9fe8ff, radius: 0.7, home, steer: 3, life: 1.6, sound: 'burst' });
    a.audio.play(f.wings ? 'thunder' : 'orb', from, 0.7); return f.wings ? 0.7 : 0.5;
  }
}
