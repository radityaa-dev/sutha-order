// Rate limit persisten berbasis RPC Supabase (`consume_rate_limit`).
// Gagal-terbuka (fail-open): bila RPC tidak tersedia, checkout tetap jalan;
// batas otoritatif tetap dijaga di dalam RPC `create_remote_order`.

type RpcResult = { data: any; error: any }
type Rpc = (args: any) => Promise<RpcResult>

type CheckRateLimitOptions = {
  key: string
  limit: number
  windowMs: number
  nowMs?: number
  rpc?: Rpc
}

type RateLimitResult = { allowed: boolean; remaining: number }

async function loadAdminRpc(): Promise<Rpc> {
  const { adminClient } = await import('./supabase/admin')
  return async (args) => {
    const res = await adminClient.rpc('consume_rate_limit', args)
    return { data: res.data, error: res.error }
  }
}

export async function checkRateLimit(options: CheckRateLimitOptions): Promise<RateLimitResult> {
  const { key, limit, windowMs, rpc } = options
  const failOpen: RateLimitResult = { allowed: true, remaining: limit }

  try {
    const call = rpc ?? (await loadAdminRpc())
    const { data, error } = await call({
      p_key: key,
      p_limit: limit,
      p_window_seconds: Math.ceil(windowMs / 1000),
    })

    if (error) {
      console.error('[rate-limit] rpc error, failing open', error)
      return failOpen
    }
    if (!data || typeof data.allowed !== 'boolean') {
      console.error('[rate-limit] missing data, failing open', data)
      return failOpen
    }

    return {
      allowed: data.allowed,
      remaining: typeof data.remaining === 'number' ? data.remaining : 0,
    }
  } catch (err) {
    console.error('[rate-limit] unexpected failure, failing open', err)
    return failOpen
  }
}
