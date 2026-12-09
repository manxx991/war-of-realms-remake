# War of Realms: Ancient Kingdom

Game strategi satu jalur berbahasa Indonesia. Susun lima pasukan, kelola mana, lindungi benteng sendiri, dan hancurkan benteng musuh untuk menaklukkan sepuluh sektor. Kuis opsional memberi tambahan mana atau memperbaiki benteng.

Game dibuat dengan **HTML, CSS, dan JavaScript biasa**. Antarmuka menggunakan DOM browser, sedangkan pertempuran digambar pada Canvas 2D dengan simulasi fixed-step. Vite digunakan saat pengembangan dan pembuatan build. Pemain tidak perlu memasang Node.js, membuat akun, atau terhubung ke backend.

Panduan ini tersedia di folder sumber dan di samping `index.html` pada kedua paket distribusi.

## Daftar isi

- [Memilih paket](#1-memilih-paket)
- [Mulai bermain](#2-mulai-bermain)
- [Aturan dan fitur](#3-aturan-dan-fitur)
- [Kontrol, jeda, dan suara](#4-kontrol-jeda-dan-suara)
- [Menyimpan dan memindahkan progres](#5-menyimpan-dan-memindahkan-progres)
- [Pengembangan dari sumber](#6-pengembangan-dari-sumber)
- [Deploy ke hosting](#7-deploy-ke-hosting)
- [Offline, pembaruan, dan rollback](#8-offline-pembaruan-dan-rollback)
- [Pengujian dan status verifikasi](#9-pengujian-dan-status-verifikasi)
- [Struktur proyek](#10-struktur-proyek)
- [Mengatasi masalah](#11-mengatasi-masalah)
- [Kredit dan lisensi](#12-kredit-dan-lisensi)

## 1. Memilih paket

| Paket/folder | Kegunaan | Cara memakai |
|---|---|---|
| `WAR-OF-REALMS-HTML.zip` | Bermain langsung tanpa server | Ekstrak ZIP, lalu buka `HTML/index.html` |
| `WAR-OF-REALMS-HOSTING.zip` | Dipublikasikan di hosting statis | Ekstrak isi ZIP ke root situs; `index.html` berada langsung di root ZIP |
| `HTML/` | Hasil build HTML portable | Salin seluruh folder bersama asetnya |
| `dist/` | Hasil build web produksi | Upload seluruh isinya ke hosting |
| Proyek sumber | Mengubah game dan membuat build baru | Gunakan Node.js dan langkah pengembangan di bawah |

Kedua ZIP berisi panduan ini, panduan tambahan dalam `docs/`, dan lisensi dalam `licenses/`. Paket distribusi tidak memuat seluruh sumber, alat pengembangan, atau laporan pengujian mentah.

## 2. Mulai bermain

### Dari paket HTML

1. Ekstrak `WAR-OF-REALMS-HTML.zip` terlebih dahulu.
2. Buka `HTML/index.html` menggunakan Chrome atau Edge.
3. Simpan semua berkas di folder `HTML/` bersama-sama. Membagikan `index.html` saja tidak cukup.

Paket HTML sudah membawa CSS, JavaScript, font, latar, medan, sprite, dan audio sintetis. Tidak perlu npm, server, atau internet. Pada HP, pengelola berkas tertentu hanya menampilkan pratinjau HTML dan membatasi berkas pendamping; gunakan versi hosting jika browser tidak dapat membuka paket lokal dengan benar.

### Dari situs game

1. Buka alamat situs game di browser.
2. Tekan **Play**, pilih sektor pada peta, lalu siapkan pasukan.
3. Isi lima slot deck dengan pasukan yang sudah terbuka dan mulai pertempuran.
4. Panggil pasukan sesuai mana yang tersedia, gunakan skill, dan lindungi benteng.
5. Setelah menang, gunakan emas untuk peningkatan dan lanjutkan sektor berikutnya.

Gunakan posisi **landscape/mendatar** untuk pertempuran di HP. Musik dan efek suara mulai setelah interaksi pertama karena aturan browser. Progres situs dan HTML lokal dapat berada di penyimpanan yang berbeda; pindahkan melalui ekspor/impor.

## 3. Aturan dan fitur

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

## 4. Kontrol, jeda, dan suara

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

## 5. Menyimpan dan memindahkan progres

Game menyimpan progres di browser: sektor, bintang, emas, peningkatan, dan pengaturan. Penyimpanan bergantung pada browser dan alamat situs, termasuk port. Browser lain, domain baru, mode privat, atau pemindahan berkas lokal dapat memakai tempat penyimpanan berbeda.

### Membuat cadangan

1. Buka **Pengaturan → Progres & offline**.
2. Pilih **Ekspor progres** dan simpan berkas JSON di tempat aman.
3. Lakukan sebelum mengganti perangkat/domain/browser, memindahkan folder HTML, atau menghapus data situs.

### Memulihkan atau memindahkan

1. Buka game di perangkat atau alamat tujuan.
2. Buka **Pengaturan → Progres & offline → Impor progres / arsip lama**.
3. Pilih berkas cadangan, periksa ringkasan, lalu konfirmasikan.

Cadangan divalidasi sebelum impor. Jika penyimpanan browser tidak tersedia, game dapat berjalan dengan penyimpanan sementara di memori; ekspor sebelum menutup halaman.

Untuk pengembang: key aktif adalah `warOfRealms.save.v1`, dengan backup `warOfRealms.save.v1.backup`, schema `1`, campaign `remake-1`. Schema yang tidak dikenal tidak ditimpa. Save lama `war_of_realms_unlocked_level` dan `war_of_realms_stars` dapat dijadikan arsip pencapaian setelah konfirmasi; campaign remake dimulai dari sektor 1. Lihat [panduan ekspor progres lama](docs/LEGACY-EXPORT.md).

## 6. Pengembangan dari sumber

Bagian ini memerlukan proyek sumber lengkap, bukan hanya ZIP distribusi. Gunakan Node.js **22.12+**; proyek juga telah dijalankan pada Node.js 24. Di Windows PowerShell, gunakan `npm.cmd` agar tidak terhalang kebijakan `npm.ps1`. Di macOS/Linux, ganti dengan `npm`.

### Instalasi dan server pengembangan

Jalankan dari folder utama proyek:

```powershell
npm.cmd ci
npm.cmd run dev -- --host 127.0.0.1
```

Buka alamat yang ditampilkan Vite, biasanya `http://127.0.0.1:5173`. Jika port sedang digunakan, Vite dapat memilih port lain.

Untuk mencoba di HP melalui Wi-Fi yang sama:

```powershell
npm.cmd run dev -- --host 0.0.0.0
```

Buka alamat **Network** yang ditampilkan Vite dari HP. Pastikan firewall mengizinkan koneksi lokal. Alamat HTTP LAN ini untuk pengembangan; service worker/offline memerlukan HTTPS atau localhost dan build produksi.

### Build produksi web

```powershell
npm.cmd run build
npm.cmd run preview -- --host 127.0.0.1 --port 4173
```

Hasil ada di `dist/`; preview tersedia di `http://127.0.0.1:4173`. Build menyiapkan manifest offline dan service worker.

### Build HTML portable

```powershell
npm.cmd run build:html
```

Hasil ada di `HTML/`. Buka `HTML/index.html` untuk menguji versi tanpa server. `sprites.js` membawa data gambar agar Canvas dapat membaca sprite saat menggunakan berkas lokal.

Edit `src/`, `public/`, atau berkas sumber lain, kemudian buat ulang build. Perubahan langsung pada `dist/` dan `HTML/` akan tertimpa. Kedua proses build menyalin README dan tiga panduan tambahan secara otomatis.

### Membuat ZIP distribusi

Setelah menjalankan kedua build, buat ZIP dari folder utama proyek:

```powershell
Compress-Archive -Path .\dist\* -DestinationPath .\WAR-OF-REALMS-HOSTING.zip -Force
Compress-Archive -LiteralPath .\HTML -DestinationPath .\WAR-OF-REALMS-HTML.zip -Force
```

ZIP hosting harus berisi `index.html` langsung pada root. ZIP HTML mempertahankan folder `HTML/`. Nama yang sama akan mengganti ZIP sebelumnya.

## 7. Deploy ke hosting

Gunakan hosting statis yang menyajikan HTML, CSS, JavaScript, gambar, dan font melalui **HTTPS**. Tidak diperlukan database, backend, kunci API, atau Node.js pada server produksi.

1. Siapkan `WAR-OF-REALMS-HOSTING.zip` dari build terbaru.
2. Ekstrak isinya ke document root, misalnya `public_html/`, atau ikuti fasilitas upload ZIP hosting.
3. Pastikan `index.html` langsung berada di root situs, bukan di dalam folder tambahan `dist/`.
4. Buka alamat HTTPS dan periksa game dari desktop serta HP.

Struktur hasil ekstraksi:

```text
index.html
README.md
assets/
docs/
licenses/
icon.svg
manifest.webmanifest
asset-manifest.json
offline-manifest.json
sw.js
```

Struktur dapat memuat berkas metadata tambahan. **Deploy pada root domain atau subdomain.** Versi web saat ini menggunakan path absolut `/assets/`; deploy di subfolder seperti `/game/` belum didukung tanpa mengubah path dan konfigurasi offline.

### Pengaturan cache hosting

| Berkas | Kebijakan yang disarankan |
|---|---|
| HTML, `sw.js`, `offline-manifest.json`, `asset-manifest.json` | `Cache-Control: no-cache` |
| JS/CSS/font yang namanya mengandung hash | `public, max-age=31536000, immutable` |
| PNG dengan nama tetap | Revalidasi; hindari cache immutable jangka panjang |

Setelah upload, periksa: semua aset termuat, teks muat di HP, summon/skill berfungsi, audio aktif setelah sentuhan, fullscreen bekerja, progres bertahan setelah reload, ekspor/impor berhasil, dan paket offline dapat dimuat ulang tanpa jaringan.

Panduan lebih lanjut tersedia di [build, deployment, dan rollback](docs/RELEASE.md). Membuat ZIP tidak otomatis memublikasikan game; pemeriksaan pada alamat hosting tetap diperlukan.

## 8. Offline, pembaruan, dan rollback

### Menyiapkan offline pada versi web

1. Buka game melalui HTTPS atau preview localhost dari build produksi.
2. Buka **Pengaturan → Progres & offline → Unduh untuk offline**.
3. Tunggu sampai status siap, kemudian uji reload tanpa jaringan.

Unduhan penuh sekitar **54 MB** dalam satuan desimal, termasuk sepuluh medan perang dan aset menu. Browser dapat menghapus cache ketika ruang penyimpanan menipis. Versi HTML portable sudah membawa berkas lokalnya dan tidak membutuhkan unduhan offline ini.

### Memperbarui game

1. Ekspor progres dan simpan salinan build lama.
2. Buat build baru, jalankan pemeriksaan, lalu upload seluruh hasil build.
3. Setelah versi baru tersedia, muat pembaruan melalui Pengaturan saat sudah keluar dari pertempuran.
4. Uji kembali progres dan offline pada alamat yang sama.

Cache service worker memiliki versi berdasarkan isi build. Worker baru menunggu aktivasi dan tidak dipaksa mengganti permainan di tengah battle. Untuk rollback, pulihkan **seluruh build lama** beserta worker dan manifest yang sesuai; jangan mencampur sebagian berkas dari versi berbeda.

## 9. Pengujian dan status verifikasi

### Pemeriksaan utama

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run test:e2e
npm.cmd run build:html
npm.cmd run test:html
```

`test` memeriksa aturan engine/save/economy. `test:e2e` menguji alur browser melalui preview port 4173; jangan jalankan server lain pada port tersebut. Playwright menggunakan Google Chrome terpasang (`channel: chrome`); pada lingkungan tanpa Chrome, pasang dengan `npx playwright install chrome` atau siapkan channel browser lain.

### Pemeriksaan tambahan

| Perintah | Tujuan |
|---|---|
| `npm.cmd run test:parity` | Membandingkan Koleksi/Peningkatan web dan HTML pada beberapa ukuran layar |
| `npm.cmd run test:campaign` | Menamatkan sepuluh sektor melalui kontrol UI dan ekonomi hadiah kemenangan |
| `npm.cmd run test:devices` | HTML offline pada Chrome/Edge Windows dan profil layar sentuh |
| `npm.cmd run test:battle-icons` | Kontrol ikon dan tampilan battle |
| `npm.cmd run test:soak` | Restart berulang dan combat sintetis 600 detik waktu simulasi |
| `npm.cmd run benchmark` | Render 24 unit pada fixture benchmark |
| `npm.cmd run preview:animation` | Contact sheet dan video animasi karakter dari aset yang tersedia |

Sebagian script tambahan memerlukan dev server di port 5173; periksa script jika mengganti alamat. Laporan mentah disimpan di `artifacts/` pada proyek sumber. Untuk benchmark, `WOR_BENCH_MS` dapat memperpanjang durasi sampai 600000 ms. Simulasi 600 detik berbeda dari sesi 10 menit waktu nyata di HP.

### Hasil dan batas pengujian

Pada **9 Desember 2026**, versi gameplay telah melewati 173 unit test, 14 skenario browser, pemeriksaan HTML offline, serta pengujian campaign Android sampai boss terakhir. Pengguna juga mengonfirmasi fullscreen menyembunyikan bilah Chrome dan audio boss/serangan terdengar jelas.

Optimasi pada Redmi 10C menghasilkan sekitar 59 FPS dalam sampel boss yang diuji. Masih mungkin ada frame lambat sesekali; hasil tersebut tidak menjamin 60 FPS pada semua HP. Profil iPhone/iPad di Chrome tidak menggantikan Safari iOS nyata. Pengujian Safari/perangkat lain, peninjauan soal oleh manusia, dan playtest balance masih diperlukan sebelum memperluas rilis.

Lihat [catatan verifikasi](docs/VALIDATION.md) untuk skenario, hasil historis, dan batas pengukuran. Laporan optimasi terbaru ada di `artifacts/perf-60/report.md` pada proyek sumber.

## 10. Struktur proyek

| Lokasi | Isi |
|---|---|
| `index.html`, `src/main.js` | Dokumen dan titik masuk aplikasi |
| `src/App.js` | Navigasi, peta, squad, koleksi, peningkatan, pengaturan, hasil |
| `src/ui/Battle.js` | Lifecycle battle, kontrol, dialog, fullscreen |
| `src/ui/battle-hud.js` | Pembaruan HUD saat pertempuran |
| `src/ui/components.js`, `src/ui/dom.js` | Komponen DOM, ikon, preview, event, fokus |
| `src/game/` | Content, engine, renderer, sprite, audio, musik, progres, soal |
| `src/styles/` | Tampilan, tipografi, dan layout satu viewport |
| `public/assets/` | Gambar, medan, efek, dan ilustrasi antarmuka |
| `public/asset-manifest.json` | Ukuran, hash, asal, dan status aset |
| `public/licenses/` | Lisensi font dan reset CSS yang ikut build |
| `scripts/build-html.mjs` | Pembuatan paket HTML portable |
| `scripts/build-offline.mjs` | Manifest offline dan service worker produksi |
| `scripts/copy-documentation.mjs` | Menyertakan panduan dalam kedua build |
| `tests/`, `scripts/test-*.mjs` | Pengujian otomatis dan pemeriksaan khusus |
| `docs/` | Panduan rilis, kompatibilitas progres, dan catatan verifikasi |
| `artifacts/` | Laporan, screenshot, rekaman, dan bukti pengujian lokal |
| `HTML/`, `dist/` | Keluaran build yang dibuat ulang dari sumber |

## 11. Mengatasi masalah

| Masalah | Langkah pemeriksaan |
|---|---|
| Halaman kosong atau gambar hilang di hosting | Pastikan seluruh ZIP diekstrak, `index.html` di root, dan permintaan `/assets/` tidak 404 |
| HTML lokal tidak terbuka dengan benar | Ekstrak ZIP dahulu, gunakan Chrome/Edge, dan pertahankan semua berkas pendamping |
| Progres seperti hilang | Periksa browser, domain, port, mode privat, dan lokasi HTML; impor cadangan dari lokasi lama |
| Musik/efek tidak terdengar | Sentuh tombol game, periksa volume media HP, mute tab, dan slider musik/efek di Pengaturan |
| Battle berhenti setelah pindah aplikasi | Buka menu jeda dan lanjutkan; auto-pause memang aktif |
| Battle meminta rotasi | Aktifkan rotasi otomatis dan putar HP ke landscape |
| Fullscreen gagal | Coba lewat sentuhan pada menu jeda; dukungan bergantung browser dan izin halaman |
| Offline tidak tersedia di HTTP LAN/dev server | Gunakan build produksi lewat HTTPS atau localhost |
| Situs masih menampilkan versi lama | Periksa pembaruan di Pengaturan dan kebijakan cache; ekspor progres sebelum membersihkan data situs |
| Gerakan tersendat | Tutup aplikasi berat, matikan hemat daya, periksa panas HP, dan coba pengurangan gerak |
| Karakter memakai tampilan pengganti | Periksa aset dan diagnostik kegagalan aset; upload ulang build lengkap |

Untuk melaporkan bug, sertakan sektor, langkah reproduksi, hasil yang diharapkan, hasil sebenarnya, model HP, browser/versi, orientasi layar, jenis paket, serta screenshot atau rekaman. Sertakan kondisi saat boss/skill/kuis jika berhubungan dengan pertempuran.

## 12. Kredit dan lisensi

Game awal: **manxx991**, [WAR-OF-REALMS](https://github.com/manxx991/WAR-OF-REALMS). Proyek ini merupakan remake dengan antarmuka dan gameplay yang dikembangkan dari kebutuhan proyek tersebut.

Seluruh 44 PNG produksi dibuat ulang pada 5 Desember 2026 dengan imagegen: atlas karakter, medan, benteng, menu, lapisan latar, dan efek. Catatan asal dan hash ada di `public/asset-generation.json` serta `public/asset-manifest.json`; prompt dan bukti proses tersedia di `artifacts/asset-regeneration/` pada proyek sumber.

Lisensi font Cinzel, EB Garamond, Work Sans, dan Press Start 2P tersedia dalam `licenses/` pada paket distribusi, bersama lisensi MIT reset CSS Preflight. Musik dan efek dibuat melalui Web Audio, tanpa rekaman pihak ketiga. Lisensi komponen tersebut tidak otomatis memberikan lisensi atas seluruh kode atau aset game; pastikan hak penggunaan sebelum mendistribusikan ulang.

Game tidak menyertakan akun, backend, atau telemetri bawaan. Penyedia hosting tetap dapat mempunyai log aksesnya sendiri.
