# War of Realms: Ancient Kingdom

Game strategi satu jalur berbahasa Indonesia. Susun lima pasukan, kelola mana, lindungi benteng sendiri, dan hancurkan benteng musuh untuk menaklukkan sepuluh sektor. Kuis opsional memberi tambahan mana atau memperbaiki benteng.

Game dibuat hanya dengan **HTML, CSS, dan JavaScript biasa**. Tidak ada bundler, tidak ada package manager, tidak ada proses build. Buka `index.html` dan game berjalan. Aset gambar disimpan sebagai berkas `.webp` di `assets/`.

## Daftar isi

- [Struktur berkas](#struktur-berkas)
- [Mulai bermain](#mulai-bermain)
- [Aturan dan fitur](#aturan-dan-fitur)
- [Kontrol, jeda, dan suara](#kontrol-jeda-dan-suara)
- [Menyimpan dan memindahkan progres](#menyimpan-dan-memindahkan-progres)
- [Deploy ke hosting](#deploy-ke-hosting)
- [Mengatasi masalah](#mengatasi-masalah)
- [Kredit dan lisensi](#kredit-dan-lisensi)

## Struktur berkas

```
index.html            halaman utama, memuat style.css dan game.js
style.css             seluruh tampilan; font sudah tertanam sebagai data URI
game.js               logika permainan (DOM UI + Canvas 2D, fixed-step)
icon.svg              ikon situs
vercel.json           aturan cache dan header untuk Vercel
assets/background/    langit, midground, dan medan tempur
assets/buildings/     benteng pemain dan benteng lawan
assets/heroes/        sprite pasukan pemain
assets/enemies/       sprite pasukan lawan
assets/bosses/        Raja Rawa dan Naga Senja
assets/levels/        10 latar medan tempur
assets/royal-ui/      panel, peta, plakat judul, potret
assets/vfx/           efek dan proyektil
```

Hanya ada tiga berkas sumber: HTML, CSS, dan JS. Sisanya aset gambar dan konfigurasi hosting. Tidak ada `package.json`, `node_modules`, service worker, atau manifest offline.

Font (Cinzel, EB Garamond, Press Start 2P, Work Sans) disematkan langsung di `style.css` sebagai `data:` URI, jadi tidak ada berkas font terpisah.

## Mulai bermain

### Dari berkas lokal

1. Unduh atau clone repositori ini.
2. Klik dua kali `index.html`, lalu buka dengan Chrome atau Edge.
3. Tidak perlu server, npm, atau internet.

Simpan seluruh folder bersama-sama. Jika browser memblokir permainan dari `file://`, jalankan server statis sederhana dari folder ini:

```
python -m http.server 8080
```

Lalu buka `http://127.0.0.1:8080`.

### Dari hosting

Buka URL hasil deploy. Tidak ada langkah tambahan.

## Aturan dan fitur

### Pertempuran

- Menang ketika HP benteng musuh habis; kalah ketika HP benteng sendiri habis.
- Menghancurkan benteng musuh langsung mengakhiri battle, termasuk jika masih ada boss atau pasukan yang hidup.
- Mana bertambah 8 per detik waktu simulasi, hingga maksimum 200.
- Deck berisi lima slot; jumlah pasukan hidup dibatasi 12 per pihak.
- Serangan jarak jauh memberikan damage ketika proyektil mencapai sasaran.
- Arena bertambah 80 unit per sektor, dari 850 pada sektor 1 menjadi 1570 pada sektor 10. Kamera, minimap, dan benteng mengikuti panjang arena.

### Pasukan

| Pasukan | Biaya mana | Peran | Terbuka |
|---|---:|---|---|
| Prajurit | 20 | Pasukan garis depan dengan biaya ringan | Sejak awal |
| Pemanah | 35 | Serangan jarak jauh | Sejak awal |
| Penyihir | 50 | Serangan sihir dengan damage area | Sejak awal |
| Ksatria | 80 | Pasukan cepat untuk menekan lawan | Sejak awal |
| Golem | 150 | Penahan serangan dengan HP besar | Sejak awal |
| Guardian | 100 | Pertahanan dengan pengurangan damage | Setelah menamatkan sektor 3 |
| Druid | 60 | Memulihkan HP pasukan; tidak menyerang atau memperbaiki benteng | Setelah menamatkan sektor 6 |

Setiap pasukan mempunyai jeda pemanggilan sendiri. Lihat Koleksi untuk statistik dan keterangan unit; lihat Peningkatan untuk biaya dan perubahan statistik.

### Skill dan kuis

| Fitur | Fungsi | Batas |
|---|---|---|
| Hujan Api | Api turun dari langit dan meledak pada musuh; damage dasar 320 saat mengenai sasaran | Cooldown 30 detik |
| Pemulihan Pasukan | Memulihkan HP pasukan sendiri yang terluka | Cooldown 25 detik |
| Kuis Mana | Jawaban benar menambah mana, tetap dibatasi maksimum 200 | Berbagi cooldown kuis 30 detik |
| Kuis Perbaikan | Jawaban benar memperbaiki 25% HP maksimum benteng | Maksimum tiga perbaikan berhasil per battle; berbagi cooldown kuis |

Kuis bersifat opsional. Saat kuis terbuka, simulasi melambat menjadi 0,1× dan pemain memperoleh 15 detik waktu aktif untuk menjawab. Jeda menghentikan timer. Jawaban salah atau waktu habis tidak memberikan hadiah. Hadiah jawaban benar hanya diberikan sekali. Cooldown gameplay mengikuti waktu simulasi.

### Benteng, boss, dan peningkatan

Kedua benteng memiliki **Busur-X** yang aktif ketika HP **di bawah 50%**. Senjata menembak lawan terdekat dalam jangkauan. Damage diterapkan saat baut mengenai sasaran dan memperhitungkan armor fisik. Jika benteng diperbaiki hingga 50% atau lebih, tembakan baru berhenti.

Boss **Raja Rawa** muncul pada sektor 5 dan **Naga Senja** pada sektor 10. Pada sektor boss, jika boss belum muncul dan HP benteng musuh turun di bawah 50%, kemunculannya dipaksa. Setiap boss tetap hanya muncul sekali per battle.

Emas digunakan untuk meningkatkan unit dan benteng. Batas tier dimulai dari 2, naik menjadi 3 setelah sektor 3, 4 setelah sektor 6, dan 5 setelah sektor 9. Fitur pengembalian emas memungkinkan alokasi ulang peningkatan; periksa ringkasan sebelum mengonfirmasi.

## Kontrol, jeda, dan suara

| Kontrol | Fungsi |
|---|---|
| Sentuh/klik kartu atau `1`–`5` | Memanggil pasukan dari slot deck |
| Ikon Kuis Mana / `Q` | Membuka Kuis Mana |
| Ikon Kuis Perbaikan / `E` | Membuka Kuis Perbaikan |
| Ikon Hujan Api / `F` | Menggunakan Hujan Api |
| Ikon Pemulihan / `R` | Memulihkan pasukan |
| Pilihan jawaban, `A`–`D`, atau `1`–`4` saat kuis | Menjawab kuis |
| Drag arena atau panah kiri/kanan | Menggeser kamera |
| Tombol kecepatan | Mengganti 1×/2× |
| Ikon Menu pertempuran, `Space`, atau `Escape` | Menjeda atau melanjutkan pertempuran |
| Tombol **Layar penuh** di menu jeda | Masuk/keluar fullscreen jika didukung browser |
| Tombol backtick, di sebelah kiri `1` pada banyak keyboard | Menampilkan diagnostik FPS, entitas, dan kegagalan aset |

Untuk fullscreen di HP: buka menu jeda, sentuh **Layar penuh**, lalu lanjutkan permainan. Game tetap dijeda saat mode layar berubah. Tombol menjadi **Keluar layar penuh** saat aktif. Jika browser tidak mendukungnya, tombol dinonaktifkan. Permintaan fullscreen harus berasal dari sentuhan/klik pengguna.

Pergantian tab atau hilangnya fokus menjeda pertempuran; lanjutkan secara eksplisit setelah kembali. Reload mengembalikan game ke menu karena posisi pasukan dalam battle tidak disimpan.

Pengaturan menyediakan volume musik dan efek suara terpisah serta pengurangan gerak. Ada lima tema musik: lobby, battle, boss, kemenangan, dan kekalahan. Tema boss aktif selama boss hidup; setelah boss kalah, tema kembali ke battle. Musik merendah saat jeda atau kuis.

## Menyimpan dan memindahkan progres

Game menyimpan progres di browser: sektor, bintang, emas, peningkatan, dan pengaturan. Penyimpanan bergantung pada browser dan alamat situs, termasuk port. Browser lain, domain baru, mode privat, atau pemindahan berkas lokal dapat memakai tempat penyimpanan berbeda.

### Membuat cadangan

1. Buka **Pengaturan → Progres & offline**.
2. Pilih **Ekspor progres** dan simpan berkas JSON di tempat aman.
3. Lakukan sebelum mengganti perangkat/domain/browser, memindahkan folder, atau menghapus data situs.

### Memulihkan atau memindahkan

1. Buka game di perangkat atau alamat tujuan.
2. Buka **Pengaturan → Progres & offline → Impor progres / arsip lama**.
3. Pilih berkas cadangan, periksa ringkasan, lalu konfirmasikan.

Cadangan divalidasi sebelum impor. Jika penyimpanan browser tidak tersedia, game dapat berjalan dengan penyimpanan sementara di memori; ekspor sebelum menutup halaman.

Untuk pengembang: key aktif adalah `warOfRealms.save.v1`, dengan backup `warOfRealms.save.v1.backup`, schema `1`, campaign `remake-1`. Schema yang tidak dikenal tidak ditimpa.

## Deploy ke hosting

Repositori ini adalah situs statis tanpa proses build.

### Vercel

1. Hubungkan repositori ke Vercel.
2. Framework preset: **Other**. Build command: kosong. Output directory: kosong (root repositori).
3. `vercel.json` sudah mengatur cache: aset gambar di-cache satu tahun sebagai `immutable`, `index.html` selalu divalidasi ulang, `style.css` dan `game.js` di-cache satu jam.

Setiap push ke `main` memicu deploy baru.

### Hosting statis lain

Unggah seluruh isi repositori ke root situs. Pastikan `index.html` berada di root. Tidak ada konfigurasi server khusus; semua path aset relatif.

## Mengatasi masalah

| Gejala | Penyebab dan solusi |
|---|---|
| Layar hitam atau kosong | Buka konsol browser. Pastikan `game.js` dan `style.css` termuat. |
| Gambar tidak muncul | Pastikan folder `assets/` ikut terunggah lengkap dengan struktur foldernya. |
| Game tidak bisa dibuka dari `file://` | Sebagian browser memblokir; jalankan server statis lokal. |
| Progres hilang setelah pindah domain | Penyimpanan terikat origin. Impor berkas cadangan. |
| Suara tidak berbunyi | Browser menunggu interaksi pengguna; klik layar sekali. |

## Kredit dan lisensi

Font Cinzel, EB Garamond, Press Start 2P, dan Work Sans digunakan di bawah SIL Open Font License. Teks lisensi tersedia di repositori sumber proyek.

Aset gambar dan kode permainan adalah bagian dari proyek War of Realms.
