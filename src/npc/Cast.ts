import { Vector3 } from 'three';
import { clamp, damp, dampAngle, wrapAngle } from '../core/math';
import type { CharacterModel } from '../player/CharacterModel';
import type { Sect } from '../progress/Cultivation';
import { shared } from '../rendering/shared';
import type { Puppet } from './Puppet';

export interface Person {
  id: string; model: string; label: string; /** Spot name; see Lands.spots and Adventure.spots. */ spot: string; sect?: Sect; height: number;
  /** Spring chains of models without clips. */ puppet?: string[]; clip?: string; /** Extra turn from the spot's facing. */ turn?: number;
  lines: readonly string[]; /** Adults who can be courted; the text answers a proposal. */ wed?: string;
}

/** Elders, teachers and companions. */
export const PEOPLE: readonly Person[] = [
  { id: 'paladin', model: 'paladin', label: 'Penjaga Sekte Pedang Langit', spot: 'paladin', sect: 'sword', height: 2.15, puppet: ['skirt', 'drape'], lines: ['Pedang yang tenang lebih tajam daripada amarah.', 'Iblis lahir di balik gerbang merah di Demon Camp. Jangan masuk sebelum kau siap.'] },
  { id: 'shirayume', model: 'shirayume', label: 'Shirayume, Roh Ekor Sembilan', spot: 'shirayume', sect: 'lotus', height: 1.55, puppet: ['hair'], lines: ['Aku sudah hidup sembilan ratus musim. Air di sini masih rasanya sama.', 'Kau datang lagi. Ekorku sudah tahu sebelum telingaku.'], wed: 'Sembilan ratus musim aku menunggu alasan untuk tinggal. Ya, aku mau.' },
  { id: 'bladelord', model: 'swordsman', label: 'Bai Jian, Tuan Paviliun Pedang', spot: 'pedang', sect: 'blade', height: 1.85, clip: 'idle', lines: ['Setiap pedang di halaman ini pernah mengalahkan pemiliknya sendiri.', 'Ayunkan seribu kali. Baru kemudian bertanya.'], wed: 'Aku tidak pandai berkata manis. Tapi pedangku, dan hatiku, ada di sisimu.' },
  { id: 'exorcist', model: 'exorcist', label: 'Yan Hua, Nyonya Sekte Hehuan', spot: 'exorcist', sect: 'hehuan', height: 1.75, puppet: ['hair', 'skirt', 'drape', 'sleeve'], lines: ['Kami menari bersama bunga. Ilusi terindah selalu dimulai dari satu nada.', 'Dengarkan. Kelopak yang jatuh pun punya irama.'], wed: 'Di antara semua ilusi, hanya kau yang nyata. Aku bersedia.' },
  { id: 'fenelder', model: 'fenwillow', label: 'Tetua Fenwillow dari Qingyun', spot: 'qingyunElder', sect: 'qingyun', height: 1.8, clip: 'idle', lines: ['Awan biru tidak pernah terburu-buru, tetapi selalu tiba.', 'Hirup, tahan, lepaskan. Langit mengerjakan sisanya.'], wed: 'Aku sudah melihatnya di awan pagi ini. Jawabannya ya.' },
  { id: 'nun', model: 'maiden', label: 'Penjaga Kuil Buddha Emas', spot: 'buddhaPray', sect: 'buddha', height: 1.2, clip: 'meditate', turn: Math.PI, lines: ['Lepaskan yang berat. Lembah ini cukup luas untuk menampungnya.', 'Lonceng tidak bertanya siapa yang memukulnya.'] },
  { id: 'wyrm', model: 'wyrm', label: 'Patriark Sekte Iblis', spot: 'patriark', sect: 'demon', height: 2.1, clip: 'idle', lines: ['Manusia fana, dan masih berdiri di tengah lavaku. Menarik.', 'Kekuatan tidak punya warna. Hanya harga.'] },
  { id: 'vaelshira', model: 'vaelshira', label: 'Vaelshira, Pelindung Pohon Dunia', spot: 'vaelshira', sect: 'elf', height: 1.25, puppet: ['hair', 'drape'], lines: ['Akar pohon ini mendengar setiap langkahmu.', 'Kaumku di bawah masih curiga padamu. Mereka pernah dikhianati.'], wed: 'Pohon Dunia menggugurkan daun emas tadi malam. Itu tandanya. Ya.' },
];

const still = new Vector3();

/** A named character who stays in place, breathes and turns to the player. */
export class Elder {
  private turn = 0;
  private nod = 0;
  speaking = 0;
  constructor(readonly who: Person, readonly body: Puppet | CharacterModel, readonly position: Vector3, readonly yaw: number) { body.root.position.copy(position); body.root.rotation.y = yaw; body.teleport(); if ('play' in body) body.play(who.clip ?? 'idle', 0); }
  get id() { return this.who.id; }
  get label() { return this.who.label; }

  update(dt: number, player: Vector3) {
    const p = this.position, dx = player.x - p.x, dz = player.z - p.z, d = Math.hypot(dx, dz), b = this.body; b.root.visible = d < 240; if (!b.root.visible) return;
    const t = shared.uTime.value, near = d < 14, want = near ? clamp(wrapAngle(Math.atan2(dx, dz) - this.yaw), -0.7, 0.7) : 0; this.speaking = Math.max(0, this.speaking - dt); this.turn = dampAngle(this.turn, want, 3, dt);
    if ('play' in b) { if (this.who.clip !== 'meditate') b.root.rotation.y = this.yaw + this.turn; b.update(dt, still); return; }
    const fox = this.who.model === 'shirayume', low = this.who.height < 1.6; this.nod = damp(this.nod, this.speaking > 0 ? Math.sin(t * 5.2) * 0.05 + Math.sin(t * 3.1) * 0.04 : 0, 8, dt);
    const breath = Math.sin(t * 1.35); b.pose('spine', breath * 0.008, this.turn * 0.08, 0); b.pose('chest', breath * 0.012, this.turn * 0.10, 0); b.pose('neck', this.nod * 0.4, this.turn * 0.35, 0); b.pose('head', this.nod + (low ? Math.sin(t * 0.7) * 0.03 : 0), this.turn * 0.5, low ? Math.sin(t * 0.53) * 0.04 : 0);
    if (fox) for (let k = 0; k < 8; k++) for (let i = 0; i < 4; i++) { const w = t * (1.1 + (k % 3) * 0.12) + k * 1.7 - i * 0.75, m = 0.035 + i * 0.03; b.pose(`tail${k}_${i}`, Math.sin(w) * m, Math.sin(w * 0.8 + 1) * m * 1.2, Math.cos(w * 0.9) * m); }
    b.update(dt, still);
  }
}
