'use client'

import { useState, useEffect } from 'react'
import { Button } from '../ui/button'
import { toast } from 'sonner'

export function PayButton({ accessToken }: { accessToken: string }) {
  const [loading, setLoading] = useState(false)
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    let count = 0
    const interval = setInterval(async () => {
      if (count >= 3) {
        clearInterval(interval)
        return
      }
      count++
      try {
        const res = await fetch(`/api/orders/${accessToken}/check`, { method: 'POST' })
        if (res.ok) {
          const data = await res.json()
          if (data.status === 'paid' || data.status === 'settled' || data.status === 'PAID' || data.status === 'SETTLED') {
            window.location.reload()
            clearInterval(interval)
          }
        }
      } catch {}
    }, 5000)
    return () => clearInterval(interval)
  }, [accessToken])

  async function handlePay(e: React.MouseEvent) {
    e.preventDefault()
    setLoading(true)
    try {
      const res = await fetch(`/api/orders/${accessToken}/pay`, { method: 'POST' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Halaman pembayaran belum bisa dibuka. Coba lagi.')
      window.location.href = data.invoiceUrl
    } catch (err: any) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function handleCheck(e: React.MouseEvent) {
    e.preventDefault()
    setChecking(true)
    try {
      const res = await fetch(`/api/orders/${accessToken}/check`, { method: 'POST' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Status pembayaran belum bisa diperiksa. Coba lagi.')
      if (data.status === 'PAID' || data.status === 'SETTLED' || data.status === 'paid') {
        toast.success('Pembayaran lunas')
        window.location.reload()
        return
      }
      toast.message('Pembayaran belum terkonfirmasi. Cek lagi setelah membayar.')
    } catch (err: any) {
      toast.error(err.message)
    } finally {
      setChecking(false)
    }
  }

  return (
    <div className="space-y-2">
      <Button
        type="button"
        className="h-12 w-full rounded-full text-[15px] font-semibold"
        onClick={handlePay}
        disabled={loading || checking}
      >
        {loading ? 'Memproses...' : 'Bayar sekarang'}
      </Button>
      <Button
        type="button"
        variant="outline"
        className="h-11 w-full rounded-full text-[14px] font-semibold"
        onClick={handleCheck}
        disabled={loading || checking}
      >
        {checking ? 'Memeriksa...' : 'Cek status pembayaran'}
      </Button>
    </div>
  )
}
