-- Hapus menu yang sudah dipesan: order_items menyimpan salinan nama/harga,
-- jadi baris riwayat tetap utuh. Dua constraint harus diperbaiki bersamaan:
--
-- 1. FK order_items.menu_id masih NO ACTION → hapus menu ditolak (kode 23503)
--    selama menu masih dirujuk pesanan lama.
-- 2. CHECK chk_order_item_menu_or_bundle menolak menu_id NULL, sehingga
--    ON DELETE SET NULL akan gagal dengan check violation. Ganti dengan
--    versi yang mengizinkan baris historis (menu & bundle sama-sama NULL).
ALTER TABLE order_items
  DROP CONSTRAINT IF EXISTS order_items_menu_id_fkey,
  ADD CONSTRAINT order_items_menu_id_fkey
    FOREIGN KEY (menu_id) REFERENCES menus(id) ON DELETE SET NULL;

ALTER TABLE order_items DROP CONSTRAINT IF EXISTS chk_order_item_menu_or_bundle;
