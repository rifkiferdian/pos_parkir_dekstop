# Parking POS

Starter aplikasi desktop kasir parkir untuk Windows. Menggunakan Wails v2, Go, HTML5, Vanilla JavaScript ES Modules, Tailwind CSS CLI, Font Awesome, SweetAlert2, dan SQLite (driver pure Go).

## Menjalankan

Prasyarat: Go dengan dukungan auto toolchain, Node.js 22+, npm, dan Microsoft Edge WebView2 Runtime. Internet diperlukan saat memasang dependency; aset aplikasi dibundel lokal untuk penggunaan offline. Script Windows memakai Go 1.24.12 agar generator binding Wails v2.11 kompatibel, termasuk ketika Go sistem lebih baru.

```powershell
.\scripts\dev.cmd
```

Alternatif perintah langsung, tanpa instalasi CLI global:

```powershell
$env:GOTOOLCHAIN = 'go1.24.12'
go run github.com/wailsapp/wails/v2/cmd/wails@v2.11.0 dev
```

Wails memasang dependency frontend, membangkitkan bridge `frontend/wailsjs`, dan menjalankan Vite serta Tailwind CLI. Di desktop, frontend memanggil Go melalui bridge Wails untuk mengakses SQLite.

## Mencoba tampilan frontend

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev
```

Buka URL `Local` yang tercetak di terminal, biasanya `http://127.0.0.1:5173`. Jika port sudah dipakai, Vite memilih port berikutnya secara otomatis; Wails mengikuti URL tersebut. Alur: **Login → Pilih Shift Pagi / Shift Siang → Terminal POS → Pilih Mobil / Motor**.

Login masih simulasi: isi nama dan kata sandi apa saja. Kata sandi tidak disimpan. Nama kasir dan shift hanya berlaku selama halaman dibuka; pemilihan shift belum membuat sesi shift di database atau menentukan tarif.

Identitas toko **Manna Kampus Mini Kotabaru** tampil di tengah header halaman pilih shift dan POS. Tulisan **POS KASIR** berada di bawah judul aplikasi Parking. Nama toko dapat diubah di `frontend/src/config/store.js`.

Di bawah nama toko terdapat tampilan status server: kuning **Lokal**, hijau **Server terhubung**. Untuk tahap desain, status default kuning dan belum menjalankan pemeriksaan koneksi server. Tampilan ini belum menandakan hasil sinkronisasi transaksi.

Mode browser menggunakan data sementara di memori, ditandai **Mode pratinjau**. Refresh halaman menghapus data pratinjau. Pada desktop Wails, kendaraan masuk tetap disimpan melalui Go ke SQLite. Jendela awal berukuran 1000×680 dan dapat dimaksimalkan melalui tombol Windows. Login dan pilihan shift tidak memaksa fullscreen. POS otomatis menggunakan fullscreen; saat keluar, Wails mengembalikan ukuran dan status maximized sebelum masuk POS tanpa memaksa ukuran kecil. Inisialisasi frontend juga keluar dari fullscreen yang tertinggal setelah reload. Halaman pilihan shift menyesuaikan tinggi jendela desktop tanpa scroll pada viewport mulai 901×600; layar sempit/pendek tetap boleh scroll agar konten tidak terpotong. Tekan **Esc** atau tombol **Ganti shift** untuk kembali ke pilihan shift dan keluar dari fullscreen. Jika dialog sedang terbuka, Esc hanya menutup dialog. Saat penyimpanan berlangsung, perpindahan halaman ditunda hingga selesai. Keluar akun kembali ke login. Pratinjau browser tetap memakai jendela browser biasa.

## Build Windows

```powershell
.\scripts\build.cmd
```

Hasil: `build/bin/ParkingPOS.exe`. EXE dapat dijalankan langsung pada PC dengan WebView2 Runtime. Installer NSIS opsional memerlukan NSIS terpasang, kemudian jalankan `.\scripts\build.cmd -nsis`.

Di PowerShell yang memblokir `npm.ps1`, gunakan `npm.cmd` untuk perintah npm manual, tanpa mengubah execution policy:

```powershell
cd frontend
npm.cmd ci
npm.cmd run build
```

Build frontend mandiri juga dapat digunakan untuk pratinjau browser tanpa membangkitkan bridge Wails.

## Struktur

```text
.
├── main.go                         # Entry point desktop dan embedded assets
├── app.go                          # Composition root, lifecycle, bridge frontend
├── wails.json                      # Konfigurasi dev dan build Windows
├── internal/
│   ├── modules/
│   │   └── parking/
│   │       ├── model.go            # Model tiket
│   │       ├── service.go          # Aturan bisnis dan validasi
│   │       └── repository.go       # Query SQLite modul parkir
│   ├── infrastructure/
│   │   ├── database/               # Koneksi SQLite dan embedded initial schema
│   │   ├── httpclient/             # net/http dengan timeout
│   │   └── realtime/               # Adapter koneksi WebSocket outbound
│   └── platform/
│       ├── config/                 # Lokasi penyimpanan lokal
│       └── worker/                 # Worker goroutine dengan context cancellation
├── frontend/
│   ├── index.html
│   ├── src/
│   │   ├── main.js                 # Interaksi UI
│   │   ├── services/parking.js     # Adapter bridge Go
│   │   └── styles.css             # Input Tailwind CLI
│   ├── scripts/dev.mjs             # Orkestrasi Vite dan Tailwind watch
│   ├── tailwind.config.js
│   ├── wailsjs/                    # Generated oleh Wails, jangan edit manual
│   └── dist/                       # Generated assets untuk embed
└── build/                          # Resource Windows dan output build
```

Arsitektur modular monolith: satu proses desktop dan satu database. Modul parkir memiliki model, service, dan repository untuk tiket, tarif, dan pembayaran. Tambahkan modul lain seperti `shift` atau `report` di `internal/modules`; susun dependency di `app.go`. Hindari query database langsung dari JavaScript.

## Cakupan starter

- POS bayar saat masuk dengan pilihan motor/mobil, tanpa input nomor polisi.
- Tampilan login simulasi, pilihan shift pagi/siang, serta POS dengan tombol mobil/motor.
- Tampilan tiga kolom: pilihan kendaraan, pembayaran langsung, dan transaksi terakhir.
- Transaksi tersimpan di SQLite, dengan riwayat dan cetak ulang struk.
- Unique index mencegah pelat terisi yang sama masuk dua kali selama masih aktif; tiket tanpa nomor polisi dapat diterbitkan berkali-kali.
- Worker pemeriksaan koneksi database setiap menit, dihentikan sebelum database ditutup.
- Adapter HTTP dan WebSocket siap dikembangkan; belum terhubung ke server mana pun.

## Tarif, pembayaran, dan cetak

Tarif awal **per masuk**: motor **Rp2.000**, mobil **Rp5.000**. Pengaturan tarif dan tombol reload tidak ditampilkan pada layar kasir. Tarif diambil dari SQLite saat POS dibuka dan diperbarui setelah pembayaran. Tarif disalin ke tiket ketika kendaraan masuk; perubahan tarif melalui backend hanya berlaku untuk tiket baru. Seluruh nominal disimpan sebagai bilangan bulat rupiah.

Di bawah nama shift, POS menampilkan tanggal dan jam mulai sesi. Waktu ditetapkan saat kasir mengonfirmasi pilihan shift dan tetap sama selama sesi berjalan; saat memilih shift baru, waktu mulai diperbarui. Informasi sesi ini belum menjadi pencatatan sesi shift permanen di database.

1. Pilih motor/mobil di kolom kiri. POS tidak meminta nomor polisi.
2. Pilih tunai atau non tunai di kolom tengah. Pada tunai, uang diterima otomatis memakai pemisah ribuan; total serta uang kurang/kembalian berubah langsung. F4 mengisi uang pas dan menampilkan kembalian Rp0. Pada non tunai, kolom uang/kembalian diganti nomor referensi yang wajib diisi.
3. Klik **Bayar sekarang** atau tekan **Enter** dari kolom uang/referensi. Dialog **Konfirmasi pembayaran** menampilkan kendaraan, metode, total, uang/kembalian atau nomor referensi. **Perbaiki input / Esc** menutup dialog tanpa menyimpan dan mempertahankan input.
4. Klik **Ya, simpan & cetak / Enter** setelah memeriksa ringkasan. Untuk non tunai, kasir memastikan pembayaran sudah diterima. Backend membuat tiket masuk dan pembayaran secara atomik dalam satu transaksi SQLite. Tiket yang dibayar saat masuk tidak ditandai keluar.
5. Setelah transaksi tersimpan, halaman **Pembayaran berhasil** tampil dengan ringkasan dan pratinjau struk 80 mm. Dialog cetak Windows dibuka otomatis. Pembatalan atau kegagalan cetak tidak membatalkan pembayaran.
6. Gunakan **Cetak struk / F8** untuk mengulang cetak, atau **Transaksi baru / Enter** untuk kembali ke POS dengan input uang/referensi kosong. Kolom kanan menampilkan 10 pembayaran terakhir hari ini dari semua shift. **Lihat semua / F9** membuka 100 transaksi terakhir lintas hari untuk cetak ulang.

POS kini menggunakan alur bayar saat masuk sesuai referensi UX. API checkout terdahulu tetap tersedia untuk kompatibilitas data lama, tetapi pengelolaan kendaraan keluar tidak ditampilkan pada layar cepat ini.

| Shortcut | Fungsi |
| --- | --- |
| F1 | Fokus pilihan kendaraan; panah mengubah pilihan |
| Alt+1 / Alt+2 | Pilih motor / mobil |
| Enter pada kendaraan | Lanjut ke metode pembayaran |
| F2 | Fokus metode pembayaran; panah kiri/kanan memilih tunai/non tunai |
| Enter pada metode | Lanjut ke uang diterima |
| F3 | Fokus dan seleksi input uang atau nomor referensi sesuai metode |
| F4 | Isi uang pas pada pembayaran tunai |
| Enter pada uang/referensi | Buka konfirmasi jika uang cukup atau referensi terisi valid |
| Enter pada konfirmasi | Simpan transaksi lalu buka dialog cetak |
| Esc pada konfirmasi | Perbaiki input tanpa menyimpan |
| Enter pada halaman berhasil | Mulai transaksi baru |
| F8 | Cetak struk transaksi terakhir pada sesi POS ini |
| F9 | Buka riwayat pembayaran |
| Esc | Kembali ke pilihan shift; menutup dialog jika sedang terbuka |

Pembayaran **Non tunai** merupakan pencatatan manual atas pembayaran yang dikonfirmasi kasir. Belum ada koneksi QRIS, bank, kartu, atau payment gateway untuk memverifikasi penerimaan secara otomatis. Referensi wajib diisi, maksimal 80 karakter tanpa karakter kontrol, dan dicegah dipakai lagi pada transaksi lain. Nilai non tunai sama dengan total tarif dan tidak memiliki kembalian. Metode serta referensi tersimpan di SQLite, riwayat, dan struk; struk memberi label **Non tunai (manual)**.

Permintaan bayar masuk memakai ID transaksi yang sama saat diulang, termasuk metode dan referensinya. Jika respons terputus setelah transaksi tersimpan, tombol **Coba bayar lagi** memeriksa transaksi yang sama, tanpa pembayaran kedua. Pergantian shift dan logout ditahan selama respons pembayaran belum dapat dipastikan. Saat tarif berubah di terminal lain, backend menolak tarif yang sudah kedaluwarsa dan meminta pemeriksaan total baru.

Pencetakan memakai `window.print()` pada WebView2, dengan stylesheet khusus agar hanya tiket/struk yang tercetak. Dialog menyediakan printer Windows yang terpasang, termasuk **Microsoft Print to PDF** jika tersedia. Layout struk maksimal 76 mm di tengah kertas; pilih ukuran kertas printer yang sesuai dan matikan header/footer browser bila muncul. Aplikasi membuka dialog cetak, bukan mencetak diam-diam. Belum mengirim perintah ESC/POS langsung ke printer thermal. Cetak fisik harus dicoba pada printer target. Referensi: [Microsoft WebView2 printing](https://learn.microsoft.com/en-us/microsoft-edge/webview2/how-to/print).

Frontend POS berada di `src/pos/terminal.js` dan `terminal.css` (layar cepat, shortcut, dan pembayaran), `src/pos/payment-flow.js` dan `payment-flow.css` (konfirmasi dan halaman berhasil), `src/services/printing.js` (template struk dan dialog cetak), serta `src/utils/format.js` (format rupiah dan teks aman). Listener keyboard dibersihkan ketika meninggalkan POS. Browser tetap menggunakan data sementara, termasuk tarif dan riwayat pembayaran.

Database default: `%APPDATA%\ParkingPOS\parking.db`. Override sebelum menjalankan aplikasi:

```powershell
$env:PARKING_POS_DB = 'E:\DataParkir\parking.db'
```

Migrasi SQL di `internal/infrastructure/database/migrations` dijalankan berurutan dalam transaksi dan dicatat di `schema_migrations`. Database starter lama ditingkatkan tanpa menghapus tiket; tiket lama mendapat snapshot tarif awal motor Rp2.000/mobil Rp5.000 saat migrasi pembayaran pertama. Metadata kasir/shift tiket lama ditandai belum tercatat. Sebelum memakai pada data operasional, simpan backup database.

Belum mencakup tarif per jam, pengelolaan sesi shift kasir di database, autentikasi, otorisasi perubahan tarif, integrasi printer thermal langsung, integrasi palang, sinkronisasi, atau backup otomatis. Nama kasir dan shift transaksi tersimpan, tetapi login tetap simulasi. Adapter realtime belum memiliki reconnect, heartbeat, dan autentikasi karena kontrak server belum ditentukan. Ini fondasi pengembangan, belum siap dipakai sebagai POS operasional.

## Verifikasi

```powershell
go test ./...
go vet ./...
```

Uji manual: login; pilih shift pagi; gunakan Alt+1/2 untuk kendaraan; F4 untuk uang pas; Enter untuk bayar; F8 untuk cetak; F9 untuk riwayat. Coba uang kurang untuk memastikan tombol bayar nonaktif. Tekan Esc, masuk shift siang, lalu keluar akun. Pada desktop, tutup dan buka aplikasi untuk memeriksa persistensi pembayaran. Pada browser, data pratinjau dihapus saat refresh.

Tes backend memeriksa snapshot tarif, uang kurang, kembalian, pembayaran ganda/bersamaan, rollback saat pencatatan pembayaran gagal, persistensi struk, peningkatan database starter lama, pembayaran saat masuk yang atomik, tiket tanpa pelat, pemeriksaan tarif terbaru, dan retry ID transaksi yang sama. Tes non tunai memeriksa referensi wajib/duplikat, nominal tepat, persistensi metode/referensi, rollback kegagalan, dan migrasi struk tunai lama tanpa perubahan nominal. Uji kasir: ubah tarif lalu pastikan struk lama tidak berubah; bayar dan batalkan cetak; pastikan struk tetap dapat dicetak ulang dari riwayat.

Referensi: [Wails project structure](https://v2.wails.io/docs/gettingstarted/firstproject/) dan [project configuration](https://v2.wails.io/docs/reference/project-config/).
