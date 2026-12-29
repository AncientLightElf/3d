import { Object3D, Quaternion, Vector3 } from 'three';
import { clamp, smoothstep } from '../core/math';
import { shared } from '../rendering/shared';

export type TailMove = 'slam' | 'sting' | 'lash' | 'rage' | 'grip';
interface Joint { bone: Object3D; /** Rest rotation in the character's own frame. */ rest: Quaternion; axis: Vector3; dir: Vector3; place: Vector3; cur: Vector3 }
const TIME: Record<TailMove, number> = { slam: 1.25, sting: 1.1, lash: 0.62, rage: 1.7, grip: 1.5 };
const UP = new Vector3(0, 1, 0), RIGHT = new Vector3(1, 0, 0);
const want = new Vector3(), q = new Quaternion(), parent = new Quaternion(), root = new Quaternion(), a = new Vector3();

/** Eight flowing fox tails: they sway on their own and join in attacks. The ninth is a spirit and belongs to the effects. */
export class Tails {
  /** 0 calm, 1 furious: the fan rises and whips. */
  fury = 0;
  private joints: Joint[][] = [];
  private move: TailMove | null = null;
  private t = 0;
  private side = 1;

  private constructor(scene: Object3D) {
    for (let k = 0; k < 8; k++) {
      const row: Joint[] = []; for (let i = 0; i < 4; i++) { const bone = scene.getObjectByName(`fox${k}_${i}`)!, rest = bone.getWorldQuaternion(new Quaternion()), kid = scene.getObjectByName(`fox${k}_${i + 1}`), dir = kid ? kid.getWorldPosition(new Vector3()).sub(bone.getWorldPosition(new Vector3())).normalize() : row[i - 1].dir.clone(); row.push({ bone, rest, dir, axis: dir.clone().applyQuaternion(rest.clone().invert()), place: bone.position.clone(), cur: dir.clone() }); }
      this.joints.push(row);
    }
  }
  static for(scene: Object3D): Tails | null { return scene.getObjectByName('fox0_0') ? new Tails(scene) : null; }

  act(m: TailMove) { this.move = m; this.t = 0; this.side = -this.side; }
  /** World position of a tail tip or root. */
  point(k: number, i: number, out: Vector3) { return this.joints[k % 8][i].bone.getWorldPosition(out); }

  /** Aims every segment in the character's frame, so a bow or a leap does not drag the fan along. */
  update(dt: number, body: Object3D, speed: number) {
    const time = shared.uTime.value, m = this.move; this.t += dt; const u = m ? this.t : 0; if (m && u > TIME[m]) this.move = null; body.getWorldQuaternion(root);
    const raise = m === 'slam' ? smoothstep(0, 0.34, u) * (1 - smoothstep(0.44, 0.58, u)) : 0, crash = m === 'slam' ? smoothstep(0.46, 0.6, u) * (1 - smoothstep(0.85, 1.25, u)) : 0, rage = m === 'rage' ? smoothstep(0.1, 0.6, u) * (1 - smoothstep(1.4, 1.7, u)) : 0;
    for (let k = 0; k < 8; k++) {
      const row = this.joints[k], fan = (k - 3.5) / 3.5, hit = m === 'sting' ? [0.26, 0.5, 0.74][k % 3] : 0, stab = m === 'sting' ? smoothstep(hit - 0.14, hit, u) * (1 - smoothstep(hit + 0.08, hit + 0.26, u)) : 0, cock = m === 'sting' ? smoothstep(hit - 0.3, hit - 0.16, u) * (1 - smoothstep(hit - 0.1, hit, u)) : 0, turn = m === 'lash' ? Math.sin(clamp(u / 0.62) * Math.PI) : 0;
      const stretch = 1 + crash * 0.55 + stab * 0.75 + rage * 0.15 + turn * 0.25;
      row.forEach((j, i) => {
        const w = time * (1.15 + (k % 3) * 0.14) * (1 + this.fury * 1.3) + k * 1.7 - i * 0.8, sway = (0.06 + i * 0.05) * (1 + this.fury * 0.9 + rage * 1.4), bend = i / 3;
        want.copy(j.dir).addScaledVector(UP, Math.sin(w) * sway + (this.fury * 0.25 + rage * 0.6) * (1 - bend * 0.4)).addScaledVector(RIGHT, Math.sin(w * 0.8 + 1) * sway * 1.3); want.z -= Math.min(0.9, speed * 0.075) * (0.5 + bend); want.normalize();
        if (raise > 0) want.lerp(a.set(fan * 0.55, 1, -0.35 + bend * 0.5).normalize(), raise);
        if (crash > 0) want.lerp(a.set(fan * 0.75 * (1 - bend * 0.5), 0.75 - bend * 1.55, 0.75 + bend * 0.5).normalize(), crash);
        if (cock > 0) want.lerp(a.set(fan * 0.7, 0.9, -0.5 + bend * 0.7).normalize(), cock);
        if (stab > 0) want.lerp(a.set(fan * 0.45 * (1 - bend * 1.5), 0.55 - bend * 0.7, 0.9).normalize(), stab);
        if (turn > 0) { const s = (clamp(u / 0.62) * 2 - 1) * 2.6 * this.side - bend * 0.7 * this.side; want.lerp(a.set(Math.sin(s), 0.12 - bend * 0.1 + fan * 0.12, Math.cos(s)).normalize(), turn); }
        const quick = crash + stab + raise + cock + turn > 0.05 ? 26 - i * 3 : 9 - i * 1.4; j.cur.lerp(want, 1 - Math.exp(-quick * dt)).normalize();
        q.setFromUnitVectors(j.dir, j.cur).multiply(j.rest); j.bone.parent!.getWorldQuaternion(parent); j.bone.quaternion.copy(parent.invert().multiply(root).multiply(q)); j.bone.position.copy(j.place).multiplyScalar(i ? stretch : 1); j.bone.updateWorldMatrix(false, false);
      });
    }
  }
}
