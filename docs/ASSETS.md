# Daftar aset

Semua file yang dibutuhkan sudah ada di repo. Tidak ada yang perlu diunduh untuk menjalankan game.

## Model: `public/assets/models/`

| File | Isi | Sumber | Lisensi |
| --- | --- | --- | --- |
| `maiden.glb` | Miko pemanah, model dari pemilik project (`w3-09_sf.glb`) | File unggahan | **Belum diketahui, lihat catatan** |
| `cultivator.glb`, `kitsune.glb`, `scholar.glb` | Karakter bawaan | Badan, rambut, pakaian dasar: MakeHuman lewat npm `ara3d-data`; pakaian dan ornamen dibuat dengan script | CC0 1.0 |
| `sword.glb` | Pedang | Dibuat dengan script | Milik project |
| `tiger.glb`, `wolf.glb`, `deer.glb`, `fox.glb` | Hewan | Dibuat dengan script; animasi dari Quaternius | Animasi CC0 1.0 |
| `dragon.glb` | Naga | Dibuat dengan script | Milik project |
| `arch.glb` | Paviliun, aula, pagoda, gerbang, jembatan, lentera | Dibuat dengan script; tekstur Poly Haven / ambientCG | Tekstur CC0 1.0 |
| `flora.glb` | Pohon dan semak | Dibuat dengan script; tekstur daun dan kulit kayu dari `@dgreenheck/ez-tree` | MIT, © 2024 Daniel Greenheck |
| `rocks.glb` | Batu, tebing, puncak, pulau melayang | Dibuat dengan script | Milik project |

Animasi karakter: retarget dari model Adventurer karya Quaternius (npm `@netforge/asset-library-files`), CC0 1.0. Sisanya dibuat di `tools/assets/clips.py`.

### Catatan `maiden.glb`

- ZIP yang diunggah tidak berisi file lisensi. Pastikan Anda berhak menyebarkannya, terutama karena repo ini publik.
- Desain, warna, dan pakaian tidak diubah. Yang dilakukan hanya kebutuhan teknis: 1 juta segitiga menjadi sekitar 69 ribu, posisi berdiri diatur oleh rig, dan ditambah tulang serta animasi.
- Model aslinya satu mesh yang menyatu. Permukaan yang menempel antara rambut, lengan, busur, dan badan dipisah supaya bisa bergerak sendiri-sendiri.

## Tekstur tanah: `public/assets/textures/`

`forest`, `grass`, `gravel`, `moss`, `path`, `rock`; `_a` = albedo + height, `_n` = normal + roughness + AO. Asal: Poly Haven dan ambientCG lewat npm `aframe-enviropacks` (CC0 1.0), ditambah tekstur tanah dari `@dgreenheck/ez-tree` (MIT).

## Terrain: `public/world/jade-valley/`

Heightmap 4096 × 4096 m, 64 tile, dibuat oleh `tools/world/gen_terrain.py` (noise, erosi hidrolik dan termal, ukiran sungai).

## Mengganti atau menambah karakter

Simpan GLB di `public/assets/models/<id>.glb`, lalu daftarkan `<id>` di `src/player/CharacterModel.ts`. Syaratnya:

- badan utuh, menghadap +Z, telapak kaki di y = 0, satuan meter;
- punya rig dan clip bernama `idle`, `walk`, `run`, `jump`, `fall`, `swim`, `tread`;
- opsional: tulang `hair*_0..n`, `skirt*_0..n`, `sleeve*_0..n`, `drape*_0..n` untuk simulasi kain dan rambut.

Untuk model tanpa rig, jalankan `tools/assets/decimate.py` lalu `tools/assets/rig_model.py`. Posisi sendi di script itu diukur khusus untuk `maiden`, jadi harus diukur ulang untuk model lain.

Lisensi pihak ketiga yang ikut dibagikan bersama build ada di `public/THIRD_PARTY_LICENSES.txt`.
