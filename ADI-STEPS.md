# Adi steps — Quantum Pass (QoreChain Developer Fest)

**Deadline submit: 3 Desember 2026, 06:59 WIB.**
Registrasi sudah selesai 29 Nov 08:04. Yang di bawah ini HANYA bisa
dilakukan dari HP Adi (aplikasi QoreX + akunnya) — robo tidak bisa dan
tidak boleh melakukannya dari VM.

## 0. Yang sudah beres (tidak perlu Adi)

- Aplikasi selesai + build bersih + test Playwright lolos (bukti tx hybrid
  terverifikasi — lihat `SUBMIT-CHECKLIST.md`).
- Repo lokal siap di `~/workspace/prize-runs/qorechain-devfest/quantum-pass/`.
- Gambar featured `quantum-pass-cover.png` sudah jadi.

## 1. Deploy aplikasi (robo yang kerjakan, Adi cukup bilang "gas")

Perintah yang akan dijalankan robo (deploy ke Contabo):

```bash
cd ~/workspace/prize-runs/qorechain-devfest/quantum-pass
npm run build
rsync -avz --delete dist/ root@13.140.177.59:/var/www/gemmaworks/qorechain-quantum-pass/
```

Lalu cek: https://gemmaworks.web.id/qorechain-quantum-pass/ — harus menampilkan
halaman Quantum Pass. (Jika nginx belum punya location untuk path ini,
tambahkan dulu — robo yang urus.)

## 2. Klaim faucet + kirim tx hybrid (HP Adi, ~10 menit)

1. Buka **QoreX** di HP. Pastikan testnet aktif:
   **Settings → Use testnet → qorechain-diana**.
2. Buka **https://dashboard.qorechain.io/faucet** (dari browser HP atau
   dari dalam QoreX), sign in, klaim faucet → dapat **100 QOR** testnet
   (cooldown 24 jam). Catat alamat `qor1…` Adi yang tampil di QoreX —
   alamat ini yang dimasukkan ke form submit nanti.
3. Di QoreX, buka dApp browser dan kunjungi:
   **https://gemmaworks.web.id/qorechain-quantum-pass/**
   (atau pakai link "Open this page in QoreX" yang ada di halaman itu).
4. Di halaman: tap **Connect QoreX** → approve → alamat + saldo 100 QOR
   tampil, status kunci PQC tampil.
5. Tap **Send 0.01 QOR (hybrid-signed)** → QoreX menampilkan pesan
   (0.01 QOR ke alamat sendiri, memo `Quantum Pass — GEMMA WORKS`,
   gas 300.000, fee ~0.045 QOR) → **Approve**.
6. Halaman menampilkan **Tx hash + "Hybrid layer verified on-chain"**
   (extension `/qorechain.pqc.v1.PQCHybridSignature`) + link Explorer.
   **Salin tx hash itu** — ini bukti utama submit.
   Verifikasi manual: buka `https://explore.qore.network/tx/<HASH>`
   (toggle ke Testnet) — harus tertulis quantum-safe / ML-DSA-87.

Kalau QoreX menolak ("downgraded") atau tx gagal: jangan submit hash itu —
kirim screenshot errornya ke robo.

## 3. Rekam video demo (HP Adi, ≤ 3 menit)

Rekam layar saat melakukan langkah 2 (dari halaman utama → connect →
saldo → send → approve di QoreX → tx hash + centang hijau "Hybrid layer
verified on-chain"). Narasi singkat (boleh teks di video saja):

1. "Ini Quantum Pass — satu transaksi hybrid-signed di QoreChain Diana testnet."
2. "Connect QoreX, saldo 100 QOR dari faucet."
3. "Kirim 0.01 QOR ke diri sendiri — QoreX menambahkan lapisan ML-DSA-87."
4. "Tx hash … — extension PQCHybridSignature terverifikasi on-chain."

Upload video (YouTube unlisted / Drive) dan salin linknya.

## 4. Submit (HP/PC Adi, sebelum 3 Des 06:59 WIB)

1. Push repo dulu (robo yang kerjakan):

```bash
cd ~/workspace/prize-runs/qorechain-devfest/quantum-pass
git init -b main
git add .
git commit -m "Quantum Pass — hybrid-signed tx dApp for QoreChain Developer Fest"
gh repo create Gemmahadi/qorechain-quantum-pass --public --source=. --push
```

2. Buka https://build.qorechain.io/ → login → buka submission Quantum Pass,
   isi:
   - **Repo:** `https://github.com/Gemmahadi/qorechain-quantum-pass`
   - **Live app:** `https://gemmaworks.web.id/qorechain-quantum-pass/`
   - **Testnet address:** alamat `qor1…` Adi (dari langkah 2)
   - **Tx hash:** hash dari langkah 2 (link Explorer)
   - **Featured image:** `quantum-pass-cover.png`
   - **Video:** link dari langkah 3
3. Submit. Simpan screenshot halaman konfirmasi + kirim ke robo.
