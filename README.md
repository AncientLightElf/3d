# Jade Heaven

Game dunia kultivasi 3D di browser: **Jade Spirit Valley**. TypeScript, Three.js, Vite, dan Rapier.

## Menjalankan secara lokal

Butuh Node.js 22.12 atau lebih baru dan browser dengan WebGL 2, di desktop maupun HP.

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
| `node tools/check/adventure.mjs <url> [story\|fight\|fight:&lt;id&gt;\|ride\|life\|lands\|boss]` | Tes misi, jurus, hidup bebas, habitat makhluk, dan bos |
| `node tools/check/mobile.mjs <url>` | Tes kontrol sentuh, layar penuh, dan HP yang dipegang tegak |

## GitHub Pages

Setiap push ke `main` menjalankan test, build, lalu deploy lewat `.github/workflows/pages.yml`. Aktifkan sekali di **Settings → Pages → Source: GitHub Actions**. Alamatnya: https://ancientlightelf.github.io/3d/

## Kontrol

| Tombol | Aksi |
| --- | --- |
| `W` `A` `S` `D` / panah | Bergerak |
| Mouse | Arah kamera; scroll untuk zoom |
| Klik / klik kanan | Serang / menghindar |
| `Q` `R` `F` `G` | Jurus 1, jurus 2, jurus pamungkas, jurus 4 |
| `V` | Terbang atau turun. Pendekar Pedang naik pedang, karakter lain naik tunggangan jinak |
| `Shift` / `Ctrl` | Lari atau terbang cepat / jalan pelan atau turun saat terbang |
| `Space` | Lompat; naik saat terbang |
| `E` | Bicara, memancing, menanam, panen, masuk gerbang; tahan untuk menebang pohon dan menambang |
| `T` / `X` | Jinakkan binatang yang sudah lemah / bongkar bangunan |
| `I` / `K` / `N` | Tas / rakit / bangun |
| `M` / `J` | Peta dan perjalanan cepat / daftar makhluk dengan peluang drop |
| `L` / `O` | Sekte / keluarga dan sahabat binatang |
| `C` / `B` | Meditasi / terobosan ranah |
| `1` / `2` / `3` | Miko Pemanah / Pendekar Pedang / Fenwillow, Penyihir |
| `H` / `Esc` | Sembunyikan HUD / menu |

### Di HP

Ketukan pertama membuka layar penuh dan mengunci posisi lanskap. Kalau HP dipegang tegak, tampilannya diputar otomatis. Di iPhone, Safari tidak mengizinkan layar penuh untuk halaman web: pilih **Bagikan → Tambahkan ke Layar Utama**, lalu buka dari ikonnya.

Jempol kiri menggerakkan stik (dorong sampai tepi untuk lari), jempol kanan menggeser kamera, dan tombol serang bisa ditahan sambil digeser untuk membidik.

Menu berisi kualitas grafis, waktu dalam hari, sensitivitas mouse, volume, dan bahasa suara karakter (Indonesia, Jepang, atau tanpa suara). Kalau game terasa berat, turunkan kualitas ke `medium` atau `low`.

## Isi

- Lembah 4 × 4 km: tebing, sungai, air terjun, hutan, paviliun, pagoda, jembatan, pulau melayang, kabut volumetrik, siklus siang dan malam.
- Dua belas karakter, masing-masing dengan combo dan empat jurus: Pendekar Pedang, Miko Pemanah, Fenwillow (Biksu), Shirayume (Siluman Rubah), Yan Hua (Penombak), Elf Bayangan (Asasin), Morvessa (Penyihir Gelap), Sang Penyelamat (Tank), Thragmor (Berserker), Durnhelm, Ksatria Wyrm, dan Nyxarion.
- Pendekar mencabut pedang dari sarung saat menyerang dan menyarungkannya lagi setelah tenang. Shirayume punya mode rage dengan roh rubah leluhur.
- Hanya Pendekar yang terbang di pedang. Karakter lain menjinakkan Rusa Awan (dekat Spirit Spring) atau Wyvern Badai (Falls Overlook) lalu menungganginya.
- Menghindar tepat saat serangan datang memulihkan qi. Karakter lincah juga mendapat kekuatan sesaat.
- Terbang bebas di atas pedang.
- Kultivasi: meditasi, batu spiritual, terobosan, enam ranah dari Pengumpulan Qi sampai Dewa Sejati.
- Tambang batu spiritual di barat laut titik awal.
- Delapan sekte dengan markas, tetua, dan keuntungan sendiri, antara lain Pedang Langit, Paviliun Pedang, Hehuan, Qingyun, Buddha Emas, Teratai Giok, dan Sekte Iblis. Bergabung cukup dengan bicara ke tetuanya.
- Dua puluh tujuh jenis makhluk di habitatnya masing-masing: iblis di dunia lava, dwarf di gua tempaan, elf di rumah pohon Pohon Dunia, hiu di danau, buaya dan naga di rawa, Tylosaurus di palung danau, Godzilla di tepi sungai, Ghidorah di Puncak Badai, Kong di rimba, dan lainnya. Sebelas di antaranya bos. Semua punya peluang drop.
- Hidup bebas: menebang pohon, menambang, memancing, bertani, memasak, menempa, membangun rumah, menjinakkan binatang, dan menikahi beberapa pasangan.
- Bersantai: duduk di kolam, gazebo, atau meja teh mempercepat pemulihan dan kultivasi.
- Cerita utama sembilan misi, dilanjutkan dua belas misi dunia. Kemajuan disimpan di browser (`localStorage`).
- Musik, efek suara, dan dialog Bahasa Indonesia atau Jepang dengan subtitle.

Multiplayer belum dibuat.

## Struktur folder

```
index.html               layar judul, HUD, menu
src/
  main.ts                titik masuk
  audio/                 musik, efek, dialog, subtitle
  combat/                jurus pemain, musuh, proyektil
  core/                  loader aset, input, preset kualitas, matematika
  fx/                    efek visual jurus
  game/                  game loop, petualangan, hidup bebas, penghuni wilayah
  npc/                   tetua sekte dan pasangan
  physics/               collision Rapier yang dimuat di sekitar pemain
  player/                kontrol pemain, kamera, model karakter, kain dan rambut
  progress/              ranah kultivasi, misi, barang, resep, save
  rendering/             langit, atmosfer, bayangan, post-processing
  ui/                    HUD, panel, minimap, layar HP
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
