# Instruksi untuk agen AI

Baca `README.md` sebelum mengubah apa pun, terutama bagian "Aturan yang wajib dijaga"
dan "Migrasi database".

Ringkasnya:

- Jangan push langsung ke `main`; `main` langsung tayang di GitHub Pages.
- Jangan mengubah Supabase produksi (`qkhnkugtkhteyupjaopq`), data invoice, DNS/domain,
  deployment, atau secret tanpa persetujuan eksplisit pemilik project.
- Jangan menjalankan `supabase db push`, `db reset`, atau `migration repair` ke produksi:
  project ini juga berisi aplikasi absensi (`absen_*`) yang tidak ada di repo ini.
- Jangan mengubah invoice terbit lama yang dapurnya kosong.
- Jangan menampilkan kata sandi staf, API key, token, data pelanggan, atau isi invoice
  yang tidak diperlukan.
- Simpan file dengan akhir baris LF (lihat `.gitattributes`).
