# Jade Heaven

Game dunia kultivasi 3D di browser: **Jade Spirit Valley**. TypeScript, Three.js, Vite, dan Rapier.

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
| `node tools/check/play.mjs <url>` | Tes gerak dan collision di Chromium headless; butuh Playwright dan server yang sedang berjalan |
| `node tools/check/adventure.mjs <url> [story\|fight\|boss]` | Tes misi, tambang, terbang, jurus, dan bos |

## GitHub Pages

Setiap push ke `main` menjalankan test, build, lalu deploy lewat `.github/workflows/pages.yml`. Aktifkan sekali di **Settings → Pages → Source: GitHub Actions**. Alamatnya: https://ancientlightelf.github.io/3d/

## Kontrol

| Tombol | Aksi |
| --- | --- |
| `W` `A` `S` `D` / panah | Bergerak |
| Mouse | Arah kamera; scroll untuk zoom |
| Klik / klik kanan | Serang / menghindar |
| `Q` `R` `F` | Jurus 1, jurus 2, jurus pamungkas |
| `V` | Naik atau turun dari pedang terbang |
| `Shift` / `Ctrl` | Lari atau terbang cepat / jalan pelan atau turun saat terbang |
| `Space` | Lompat; naik saat terbang |
| `E` | Bicara; tahan untuk menambang |
| `C` / `B` | Meditasi / terobosan ranah |
| `1` / `2` / `3` | Miko Pemanah / Pendekar Pedang / Fenwillow, Penyihir |
| `H` / `Esc` | Sembunyikan HUD / menu |

Menu berisi kualitas grafis, waktu dalam hari, sensitivitas mouse, volume, dan bahasa suara karakter (Indonesia, Jepang, atau tanpa suara). Kalau game terasa berat, turunkan kualitas ke `medium` atau `low`.

## Isi

- Lembah 4 × 4 km: tebing, sungai, air terjun, hutan, paviliun, pagoda, jembatan, pulau melayang, kabut volumetrik, siklus siang dan malam.
- Tiga karakter, masing-masing dengan serangan dasar dan tiga jurus: panah, pedang, dan sihir.
- Terbang bebas di atas pedang.
- Kultivasi: meditasi, batu spiritual, terobosan, enam ranah dari Pengumpulan Qi sampai Dewa Sejati.
- Tambang batu spiritual di barat laut titik awal.
- Dua sekte: Pedang Langit (serangan +15%) dan Teratai Giok (pemulihan +30%).
- Prajurit iblis dan tiga bos: Ksatria Wyrm, Krovath, dan Nyxarion di Celestial Peak.
- Cerita sembilan misi. Kemajuan disimpan di browser (`localStorage`).
- Musik, efek suara, dan dialog Bahasa Indonesia atau Jepang dengan subtitle.

Inventory dan multiplayer belum dibuat.

## Struktur folder

```
index.html               layar judul, HUD, menu
src/
  main.ts                titik masuk
  audio/                 musik, efek, dialog, subtitle
  combat/                jurus pemain, musuh, proyektil
  core/                  loader aset, input, preset kualitas, matematika
  fx/                    efek visual jurus
  game/                  game loop, petualangan, dan penghubung antar sistem
  npc/                   tetua sekte
  physics/               collision Rapier yang dimuat di sekitar pemain
  player/                kontrol pemain, kamera, model karakter, kain dan rambut
  progress/              ranah kultivasi, misi, save
  rendering/             langit, atmosfer, bayangan, post-processing
  ui/                    HUD dan minimap
  world/                 terrain, hutan, rumput, batu, air, bangunan, tambang, hewan, naga
public/
  assets/models/         GLB
  assets/textures/       tekstur PBR tanah
  assets/voice/          dialog Indonesia dan Jepang
  world/jade-valley/     heightmap dan data dunia
tools/
  assets/, audio/, world/  script pembuat aset, dialog, dan terrain
  check/                 tes gameplay otomatis
tests/                   unit test
docs/ASSETS.md           daftar aset, sumber, dan lisensi
```
