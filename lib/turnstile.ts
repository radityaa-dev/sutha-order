// Verifikasi Cloudflare Turnstile untuk form publik.
// Bila secret belum dikonfigurasi, verifikasi dilewati (mode pengembangan).

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'

type TurnstileResult = { ok: boolean; skipped: boolean }

export async function verifyTurnstile(
  token: string | undefined,
  remoteIp?: string,
  fetchImpl: typeof fetch = fetch
): Promise<TurnstileResult> {
  const secret = process.env.TURNSTILE_SECRET_KEY
  if (!secret) return { ok: true, skipped: true }
  if (!token) return { ok: false, skipped: false }

  const body = new URLSearchParams({ secret, response: token })
  if (remoteIp) body.set('remoteip', remoteIp)

  try {
    const res = await fetchImpl(SITEVERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    })
    const data: any = await res.json()
    return { ok: data?.success === true, skipped: false }
  } catch (err) {
    console.error('[turnstile] verification failed', err)
    return { ok: false, skipped: false }
  }
}
