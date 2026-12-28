# Daftar aset

Semua file yang dibutuhkan sudah ada di repo. Tidak ada yang perlu diunduh untuk menjalankan game.

## Model: `public/assets/models/`

| File | Isi | Sumber | Lisensi |
| --- | --- | --- | --- |
| `maiden.glb` | Miko pemanah, model dari pemilik project (`w3-09_sf.glb`) | File unggahan | **Belum diketahui, lihat catatan** |
| `swordsman.glb` | Pendekar berambut putih, model dari pemilik project (`w3-27_sf.glb`) | File unggahan | **Belum diketahui, lihat catatan** |
| `tiger.glb`, `wolf.glb`, `deer.glb`, `fox.glb` | Hewan | Dibuat dengan script; animasi dari Quaternius | Animasi CC0 1.0 |
| `dragon.glb` | Naga | Dibuat dengan script | Milik project |
| `arch.glb` | Paviliun, aula, pagoda, gerbang, jembatan, lentera | Dibuat dengan script; tekstur Poly Haven / ambientCG | Tekstur CC0 1.0 |
| `flora.glb` | Pohon dan semak | Dibuat dengan script; tekstur daun dan kulit kayu dari `@dgreenheck/ez-tree` | MIT, © 2024 Daniel Greenheck |
| `rocks.glb` | Batu, tebing, puncak, pulau melayang | Dibuat dengan script | Milik project |

Animasi karakter: retarget dari model Adventurer karya Quaternius (npm `@netforge/asset-library-files`), CC0 1.0. Sisanya dibuat di `tools/assets/clips.py`.

### Catatan karakter

- Semua karakter berasal dari pemilik project. ZIP yang diunggah tidak berisi file lisensi, jadi pastikan Anda berhak menyebarkannya, terutama karena repo ini publik.
- Desain, warna, dan pakaian tidak diubah. Yang dilakukan hanya kebutuhan teknis: sekitar 1 juta segitiga diturunkan menjadi sekitar 180 ribu per karakter, tekstur asli 2048 px (warna, normal, ORM) dipertahankan dalam WebP near-lossless, lalu ditambah tulang dan animasi.
- Model aslinya satu mesh yang menyatu. Permukaan yang menempel antara bagian yang bergerak sendiri-sendiri (misalnya lengan dan jubah) dipisah.

## Tekstur tanah: `public/assets/textures/`

`forest`, `grass`, `gravel`, `moss`, `path`, `rock`; `_a` = albedo + height, `_n` = normal + roughness + AO. Asal: Poly Haven dan ambientCG lewat npm `aframe-enviropacks` (CC0 1.0), ditambah tekstur tanah dari `@dgreenheck/ez-tree` (MIT).

## Terrain: `public/world/jade-valley/`

Heightmap 4096 × 4096 m, 64 tile, dibuat oleh `tools/world/gen_terrain.py` (noise, erosi hidrolik dan termal, ukiran sungai).

## Mengganti atau menambah karakter

Simpan GLB di `public/assets/models/<id>.glb`, lalu daftarkan `<id>` di `src/player/CharacterModel.ts`. Syaratnya:

- badan utuh, menghadap +Z, telapak kaki di y = 0, satuan meter;
- punya rig dan clip bernama `idle`, `walk`, `run`, `jump`, `fall`, `swim`, `tread`;
- opsional: tulang `hair*_0..n`, `skirt*_0..n`, `sleeve*_0..n`, `drape*_0..n` untuk simulasi kain dan rambut.

Untuk model tanpa rig, jalankan `tools/assets/decimate.py` lalu buat skrip rig seperti `tools/assets/rig_swordsman.py`. Langkah umumnya ada di `tools/assets/scan.py`; posisi sendi harus diukur untuk setiap model.

Lisensi pihak ketiga yang ikut dibagikan bersama build ada di `public/THIRD_PARTY_LICENSES.txt`.
