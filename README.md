# Jade Heaven

Prototipe dunia kultivasi 3D di browser. Fase 1: **Jade Spirit Valley**. TypeScript, Three.js, Vite, dan Rapier.

## Menjalankan secara lokal

Butuh Node.js 22.12 atau lebih baru dan browser desktop dengan WebGL 2.

```bash
git clone https://github.com/AncientLightElf/3d.git
```

```bash
cd 3d
```

```bash
npm install
```

```bash
npm run dev
```

Buka alamat yang muncul di terminal, biasanya `http://localhost:5173`.

| Perintah | Fungsi |
| --- | --- |
| `npm run build` | Typecheck dan build produksi ke `dist/` |
| `npm run preview` | Menjalankan hasil build |
| `npm test` | Unit test |
| `node tools/check/play.mjs <url>` | Tes gameplay di Chromium headless; butuh Playwright dan server yang sedang berjalan |

## GitHub Pages

Setiap push ke `main` menjalankan test, build, lalu deploy lewat `.github/workflows/pages.yml`. Aktifkan sekali di **Settings → Pages → Source: GitHub Actions**. Alamatnya: https://ancientlightelf.github.io/3d/

## Kontrol

| Tombol | Aksi |
| --- | --- |
| `W` `A` `S` `D` / panah | Bergerak |
| Mouse | Arah kamera; scroll untuk zoom |
| `Shift` / `Ctrl` | Lari cepat / berjalan |
| `Space` | Lompat |
| `1` / `2` | Miko Pemanah / Pendekar Pedang |
| `H` / `Esc` | Sembunyikan HUD / menu |

Menu berisi kualitas grafis, waktu dalam hari, dan sensitivitas mouse. Kalau game terasa berat, turunkan kualitas ke `medium` atau `low`.

## Isi fase 1

- Lembah 4 × 4 km: tebing, sungai, air terjun, hutan, rumput dan bunga, paviliun, pagoda, jembatan, pulau melayang, kabut volumetrik, siklus siang dan malam.
- Kamera orang ketiga, jalan, lari, lompat, berenang, dan collision dengan tanah, bangunan, pohon, serta batu.
- Hewan liar dan naga sebagai penghuni dunia, tanpa pertarungan.

Combat, inventory, quest, multiplayer, dan sistem kultivasi sengaja belum dibuat.

## Struktur folder

```
index.html               layar judul, HUD, menu
src/
  main.ts                titik masuk
  core/                  loader aset, input, preset kualitas, matematika
  game/                  game loop dan penghubung antar sistem
  physics/               collision Rapier yang dimuat di sekitar pemain
  player/                kontrol pemain, kamera, model karakter, kain dan rambut
  rendering/             langit, atmosfer, bayangan, post-processing
  ui/                    HUD dan minimap
  world/                 terrain, hutan, rumput, batu, air, bangunan, hewan, naga
public/
  assets/models/         GLB
  assets/textures/       tekstur PBR tanah
  world/jade-valley/     heightmap dan data dunia
tools/
  assets/, world/        script Python (Blender bpy) pembuat aset dan terrain
  check/                 tes gameplay otomatis
tests/                   unit test
docs/ASSETS.md           daftar aset, sumber, dan lisensi
```
