# Daftar aset

Semua file yang dibutuhkan sudah ada di repo. Tidak ada yang perlu diunduh untuk menjalankan game.

## Model: `public/assets/models/`

| File | Isi | Sumber | Lisensi |
| --- | --- | --- | --- |
| `maiden.glb` | Miko pemanah, model dari pemilik project (`w3-09_sf.glb`) | File unggahan | **Belum diketahui, lihat catatan** |
| `swordsman.glb` | Pendekar berambut putih, model dari pemilik project (`w3-27_sf.glb`) | File unggahan | **Belum diketahui, lihat catatan** |
| `fenwillow.glb` | Penyihir, karakter main | [FENWILLOW / The Meadowlight Wanderer](https://sketchfab.com/3d-models/fenwillow-the-meadowlight-wanderer-e71b5a8e823547e981a5b035959be275), 6 (Atahan3D) | CC BY 4.0 |
| `krovath.glb`, `iblis.glb` | Bos Krovath dan prajurit iblis (versi ringan) | [KROVATH / The Bloodhorn Tyrant](https://sketchfab.com/3d-models/krovath-the-bloodhorn-tyrant-cb688ce878fb43049c826d0fc18f2bcf), Atahan3D | CC BY 4.0 |
| `wyrm.glb` | Bos Ksatria Wyrm | [DRAGON NEMESIS / The Infernal Wyrm](https://sketchfab.com/3d-models/dragon-nemesis-the-infernal-wyrm-e2d20f8953f244bdb9df97e1b5ae1f1c), Atahan3D | CC BY 4.0 |
| `nyxarion.glb` | Bos terakhir | [NYXARION NEMESIS / The Violet Eclipse](https://sketchfab.com/3d-models/nyxarion-nemesis-the-violet-eclipse-e6c60be90b8c48b9b8d45b38aa71f9cf), Atahan3D | CC BY 4.0 |
| `paladin.glb` | NPC penjaga Sekte Pedang Langit | [THE SAVIOR / Dark Fantasy Paladin](https://sketchfab.com/3d-models/the-savior-dark-fantasy-paladin-f6d775c421654b1eb4a4fdd8e7c85959), Atahan.Danaci | CC BY 4.0 |
| `shirayume.glb` | NPC Sekte Teratai Giok | [SHIRAYUME / The Ninefold Wraith](https://sketchfab.com/3d-models/shirayume-the-ninefold-wraith-0499422e60064445a83ffd42c43516bc), Atahan3D | CC BY 4.0 |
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

- Enam model Sketchfab di atas juga dikirim oleh pemilik project. Lisensi CC BY 4.0 terbaca dari metadata GLB dan mewajibkan kredit; kreditnya ada di `public/THIRD_PARTY_LICENSES.txt`, jangan dihapus.
- Tekstur keenam GLB itu hanya 1024 px, sehingga detailnya di bawah Miko dan Pendekar.

## Suara: `public/assets/voice/`

Dialog Bahasa Indonesia (`id/`) dan Jepang (`ja/`), 38 baris per bahasa, dibuat dengan TTS Supertonic 3 (model OpenRAIL-M) lewat `tools/audio/gen_voices.py`. Naskahnya di `tools/audio/voices.json`; skrip itu juga menulis subtitle `src/audio/lines.ts`. Musik dan efek suara disintesis langsung di browser oleh `src/audio/Audio.ts`.

## Tekstur tanah: `public/assets/textures/`

`forest`, `grass`, `gravel`, `moss`, `path`, `rock`; `_a` = albedo + height, `_n` = normal + roughness + AO. Asal: Poly Haven dan ambientCG lewat npm `aframe-enviropacks` (CC0 1.0), ditambah tekstur tanah dari `@dgreenheck/ez-tree` (MIT).

## Terrain: `public/world/jade-valley/`

Heightmap 4096 × 4096 m, 64 tile, dibuat oleh `tools/world/gen_terrain.py` (noise, erosi hidrolik dan termal, ukiran sungai).

## Mengganti atau menambah karakter

Simpan GLB di `public/assets/models/<id>.glb`, lalu daftarkan `<id>` di `src/player/CharacterModel.ts` dan beri jurus di `src/combat/arsenal.ts`. Syaratnya:

- badan utuh, menghadap +Z, telapak kaki di y = 0, satuan meter;
- punya rig dan clip `idle`, `walk`, `run`, `jump`, `fall`, `swim`, `tread`, `fly`, `combat`, `meditate`, `mine`, `roll`, `hit`, `death`, serta clip serangan yang dipakai jurusnya di `src/combat/arsenal.ts`;
- opsional: tulang `hair*_0..n`, `skirt*_0..n`, `sleeve*_0..n`, `drape*_0..n` untuk simulasi kain dan rambut.

Untuk model tanpa rig, jalankan `tools/assets/decimate.py` lalu buat skrip rig seperti `tools/assets/rig_swordsman.py`. Rig untuk keenam model Sketchfab dibuat oleh `tools/assets/rig_cast.py`. Langkah umumnya ada di `tools/assets/scan.py`; posisi sendi harus diukur untuk setiap model.

Lisensi pihak ketiga yang ikut dibagikan bersama build ada di `public/THIRD_PARTY_LICENSES.txt`.
