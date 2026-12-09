-- Hapus menu yang sudah dipesan: order_items menyimpan salinan nama/harga,
-- jadi baris riwayat tetap utuh. Tanpa ON DELETE SET NULL, FK menolak hapus
-- (kode 23503) selama menu masih dirujuk pesanan lama.
--
-- Kasir/dapur juga membaca order_items.menu_id (mis. filter stasiun dapur);
-- nilai NULL aman di sana (notifikasi push dibuat opsional, lihat 011).
ALTER TABLE order_items
  DROP CONSTRAINT IF EXISTS order_items_menu_id_fkey,
  ADD CONSTRAINT order_items_menu_id_fkey
    FOREIGN KEY (menu_id) REFERENCES menus(id) ON DELETE SET NULL;
