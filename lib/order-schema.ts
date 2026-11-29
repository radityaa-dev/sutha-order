import { z } from 'zod'
import { isValidIndonesianPhone } from './remote/phone.ts'

// z.guid() dipakai (bukan z.uuid()) agar ID contoh berformat 8-4-4-4-12 apa pun
// lolos; validasi id otoritatif tetap di RPC (menu harus ada & aktif).
export const itemsSchema = z.array(z.object({
  menuId: z.guid(),
  qty: z.number().int().min(1).max(20),
  notes: z.string().max(200).optional(),
  optionIds: z.array(z.guid()).optional()
})).min(1).max(50)

export const orderSchema = z.object({
  token: z.string(),
  name: z.string().min(1),
  notes: z.string().max(200).optional(),
  serving_method: z.enum(['ambil_sendiri', 'antar_meja', 'antar_gedung']).optional().default('ambil_sendiri'),
  // Customer hanya bisa dua metode. open_bill adalah fitur kasir POS.
  payment_mode: z.enum(['bayar_sekarang', 'tunai_kasir']).optional().default('bayar_sekarang'),
  items: itemsSchema
})

// Checkout publik (pesan online). Validasi jam buka / lead time tetap di RPC.
export const remoteOrderSchema = z.object({
  name: z.string().trim().min(1).max(100),
  phone: z.string().min(8).max(20).refine(isValidIndonesianPhone, {
    message: 'Nomor HP tidak valid'
  }),
  notes: z.string().max(200).optional(),
  pickupMode: z.enum(['asap', 'scheduled']),
  scheduledFor: z.string().datetime().optional(),
  agreed: z.literal(true),
  turnstileToken: z.string().optional(),
  items: itemsSchema
}).refine(v => v.pickupMode !== 'scheduled' || !!v.scheduledFor, {
  message: 'Jadwal pengambilan wajib diisi',
  path: ['scheduledFor']
})