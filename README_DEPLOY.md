# Deploy Panel Pterodactyl NyxCode (Vercel + Hero Payment)

## 1. Upload ke GitHub
Upload semua isi folder ini ke repository GitHub baru:
- `index.html`
- `vercel.json`
- `api/create.js`
- `api/check.js`
- `api/delete.js`
- `api/dev.js`

*(Dari HP: buat file `api/.gitkeep` dulu supaya folder `api/` terbentuk, lalu upload 4 file `.js` ke dalamnya.)*

## 2. Import ke Vercel & Set Environment Variables
Masuk ke Vercel → **Project Settings → Environment Variables**, tambahkan:
- `HERO_PAY_APIKEY` = `HERO6J9N0`
- `HERO_PAY_ALIAS_PASSWORD` = *(password alias invoice Hero Payment kamu)*
- `ADMIN_USERNAME` = `LutsV`
- `ADMIN_PASSWORD` = *(password login admin panel pilihan kamu)*

Setelah itu klik **Redeploy**.

## 3. Catatan Penting
- Cek kembali nomor WhatsApp di `index.html` bagian `CONFIG.whatsapp` (`6283130815734`).
- Produk awal sudah diisi contoh kategori **Panel**, **SC**, dan **Aplikasi** beserta varian & stok — silakan edit/hapus langsung dari menu **Admin** (`LutsV`).
- Alur checkout: **Pilih Produk & Varian → Buat QRIS Hero Payment → Cek Status Otomatis → Halaman Sukses → Kirim Bukti ke WhatsApp**.
