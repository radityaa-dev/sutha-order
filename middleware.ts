import { type NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { SESSION_MAX_AGE } from './lib/auth-config'
import { roleHome, can, type Feature } from './lib/permissions'
import { isRole } from './lib/roles'

// Role types
type Role = 'admin' | 'kasir' | 'dapur'

// Konteks meja pelanggan: diingat 30 hari per perangkat, hanya untuk navigasi.
const TABLE_COOKIE = 'sutha_meja'
const TABLE_COOKIE_MAX_AGE = 60 * 60 * 24 * 30
const TABLE_TOKEN_RE = /^[a-zA-Z0-9]{1,64}$/

// Define route access rules.
// Rute yang punya padanan fitur di lib/permissions.ts diturunkan dari PERMISSIONS
// (satu sumber). Hanya rute tanpa fitur / publik yang ditulis manual di sini.
const ROUTE_ACCESS: Record<string, (Role | '*')[]> = {
    '/admin': ['admin'],
    '/admin/categories': rolesFor('catalog', 'full'),
    '/admin/menus': rolesFor('catalog', 'full'),
    '/admin/modifiers': rolesFor('catalog', 'full'),
    '/admin/orders': rolesFor('orders', 'view'),
    '/admin/tables': ['admin'],                    // halaman lama, kini hanya redirect
    '/dashboard': ['admin', 'kasir', 'dapur'],
    '/dashboard/overview': ['admin'],
    '/dashboard/pos': rolesFor('pos', 'full'),
    '/dashboard/shifts/history': rolesFor('shiftHistory', 'view'),
    '/dashboard/shifts': rolesFor('pos', 'full'),
    '/dashboard/monitor': rolesFor('shiftHistory', 'view'),
    '/dashboard/tables': rolesFor('floorPlan', 'view'),
    '/dashboard/history': rolesFor('salesHistory', 'view'),
    '/dashboard/top-menu': rolesFor('topMenu', 'view'),
    '/dashboard/bundles': ['admin'],
    '/dashboard/kitchen': rolesFor('kitchen', 'view'),
    '/dashboard/logs': rolesFor('auditLog', 'view'),
    '/dashboard/users': rolesFor('catalog', 'full'),
    '/dashboard/settings': rolesFor('catalog', 'full'),
    '/m': ['*'],
    '/order': ['*'],
    '/queue': ['*'],
    '/pesan': ['*'],
}

/** Peran yang boleh membuka sebuah fitur pada level tertentu. */
function rolesFor(feature: Feature, level: 'view' | 'full'): Role[] {
    return (['admin', 'kasir', 'dapur'] as Role[]).filter((r) => can(r, feature, level))
}

function isRouteProtected(pathname: string): boolean {
    const rules = rulesFor(pathname)
    // Rute dengan '*' adalah publik (mis. /m, /order, /queue): jangan minta login.
    if (!rules || rules.includes('*')) return false
    return true
}

/** Ambil aturan dengan prefix terpanjang yang cocok (mis. /dashboard/shifts/history sebelum /dashboard/shifts). */
function rulesFor(pathname: string): (Role | '*')[] | null {
    let best: string | null = null
    for (const route of Object.keys(ROUTE_ACCESS)) {
        const hit = pathname === route || pathname.startsWith(route + '/')
        if (hit && (best === null || route.length > best.length)) best = route
    }
    return best ? ROUTE_ACCESS[best] : null
}

/** Beranda per role. Sumber tunggal: lib/permissions.ts roleHome(). */
function roleHomePath(role: Role): string {
    return roleHome(role)
}

/** Header identitas yang HANYA boleh diisi middleware. */
const IDENTITY_HEADERS = [
    'x-user-id', 'x-user-email', 'x-user-role', 'x-user-active', 'x-user-name',
]

/** Buang header identitas kiriman klien sebelum dipakai/diteruskan. */
function stripIdentityHeaders(headers: Headers) {
    IDENTITY_HEADERS.forEach((h) => headers.delete(h))
    headers.delete('x-user-forged')
}

/**
 * Teruskan identitas terverifikasi ke Server Component lewat header,
 * supaya layout/action tidak mengulang auth.getUser() + query profil.
 */
/** Akun dengan role yang sudah dihapus tidak boleh tetap login. */
async function signOutStaleRole(supabase: ReturnType<typeof createServerClient>) {
    try { await supabase.auth.signOut() } catch { /* cookie akan kedaluwarsa sendiri */ }
}

function withIdentityHeaders(
    request: NextRequest,
    supabaseResponse: NextResponse,
    user: { id: string; email: string; role: Role; fullName: string }
): NextResponse {
    const requestHeaders = new Headers(request.headers)
    requestHeaders.set('x-user-id', user.id)
    requestHeaders.set('x-user-email', user.email ?? '')
    requestHeaders.set('x-user-role', user.role)
    requestHeaders.set('x-user-active', '1')
    // Nama bisa non-ASCII: base64 agar aman di header.
    requestHeaders.set('x-user-name', Buffer.from(user.fullName ?? '', 'utf8').toString('base64'))

    const forwarded = NextResponse.next({ request: { headers: requestHeaders } })
    supabaseResponse.cookies.getAll().forEach((cookie) => forwarded.cookies.set(cookie))
    return forwarded
}

/**
 * Buat respons redirect yang MENYALIN cookie hasil refresh dari supabaseResponse.
 * Pola resmi @supabase/ssr: jangan pernah redirect tanpa menyalin cookie.
 */
function redirectWithCookies(
    request: NextRequest,
    supabaseResponse: NextResponse,
    location: string
): NextResponse {
    const redirectResponse = NextResponse.redirect(new URL(location, request.url))
    supabaseResponse.cookies.getAll().forEach((cookie) => {
        redirectResponse.cookies.set(cookie)
    })
    return redirectResponse
}

export async function middleware(request: NextRequest) {
    const { pathname } = request.nextUrl

    // Skip rute non-halaman & aset
    if (
        pathname.startsWith('/_next') ||
        pathname.startsWith('/api/') ||
        pathname.startsWith('/icon') ||
        pathname.startsWith('/apple-icon') ||
        pathname.includes('.')
    ) {
        return NextResponse.next()
    }

    // Header identitas kiriman klien tidak pernah dipercaya.
    stripIdentityHeaders(request.headers)

    // Pola resmi: buat supabaseResponse lebih dulu, semua set cookie ditulis ke sana.
    let supabaseResponse = NextResponse.next({ request })

    const supabase = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
            cookies: {
                getAll() {
                    return request.cookies.getAll()
                },
                setAll(cookiesToSet) {
                    cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
                    supabaseResponse = NextResponse.next({ request })
                    cookiesToSet.forEach(({ name, value, options }) =>
                        supabaseResponse.cookies.set(name, value, {
                            ...options,
                            maxAge: SESSION_MAX_AGE,
                        })
                    )
                },
            },
            cookieOptions: {
                maxAge: SESSION_MAX_AGE,
            },
        }
    )

    // Verifikasi JWT secara lokal (JWKS di-cache): ~2-3 ms, bukan ~200-500 ms.
    // getClaims() TIDAK memanggil server Auth bila kunci sudah di-cache; token
    // tetap diverifikasi tanda tangannya, jadi tidak sekadar membaca cookie.
    const { data: claimsData } = await supabase.auth.getClaims()
    const claims = claimsData?.claims as Record<string, any> | undefined
    const user = claims?.sub
        ? { id: claims.sub as string, email: (claims.email as string) || '' }
        : null

    const isLoginPath = pathname === '/login'
    const isProtected = isRouteProtected(pathname) && !isLoginPath

    // Klaim dari JWT (diisi hook 019). Bila hook belum aktif, nilainya kosong
    // dan kita jatuh ke query database seperti sebelumnya.
    // Role lama yang sudah dihapus (mis. stakeholder) diperlakukan seperti klaim kosong,
    // lalu dicek ulang di bawah; akun seperti itu diarahkan keluar, bukan loop.
    const claimRole = isRole(claims?.user_role) ? (claims!.user_role as Role) : null
    const claimActive = claims?.user_active
    const claimName = (claims?.full_name as string | undefined) ?? ''

    // Case 1: Sudah login & buka halaman login → redirect sesuai role.
    if (user && isLoginPath) {
        let role: Role = claimRole ?? 'admin'
        if (!claimRole) {
            const { data: p } = await supabase
                .from('user_profiles')
                .select('role')
                .eq('id', user.id)
                .maybeSingle()
            if (!isRole(p?.role)) {
                await signOutStaleRole(supabase as any)
                return redirectWithCookies(request, supabaseResponse, '/login?error=role_removed')
            }
            role = p.role as Role
        }
        return redirectWithCookies(request, supabaseResponse, roleHomePath(role))
    }

    // Case 2: Belum login & akses halaman protected → redirect login (dengan cookie).
    if (!user && isProtected) {
        return redirectWithCookies(request, supabaseResponse, '/login')
    }

    // Case 3: Sudah login & akses protected → cek RBAC.
    if (user && isProtected) {
        // Jalur cepat: klaim JWT sudah membawa role + status aktif → 0 query.
        if (claimRole && typeof claimActive === 'boolean') {
            if (!claimActive) {
                return redirectWithCookies(request, supabaseResponse, '/login?error=inactive')
            }
            const roles = rulesFor(pathname) || ['admin']
            if (!roles.includes('*') && !roles.includes(claimRole)) {
                return redirectWithCookies(request, supabaseResponse, roleHomePath(claimRole))
            }
            return withIdentityHeaders(request, supabaseResponse, {
                id: user.id,
                email: user.email,
                role: claimRole,
                fullName: claimName,
            })
        }

        // Jalur cadangan: hook belum aktif → query profil seperti semula.
        const { data: profile, error: profileError } = await supabase
            .from('user_profiles')
            .select('full_name, email, role, is_active')
            .eq('id', user.id)
            .maybeSingle()

        if (!profileError) {
            if (!profile) {
                return redirectWithCookies(request, supabaseResponse, '/login?error=profile_not_found')
            }

            if (!profile.is_active) {
                return redirectWithCookies(request, supabaseResponse, '/login?error=inactive')
            }

            if (!isRole(profile.role)) {
                await signOutStaleRole(supabase as any)
                return redirectWithCookies(request, supabaseResponse, '/login?error=role_removed')
            }

            const role = profile.role as Role
            const roles = rulesFor(pathname) || ['admin']
            if (!roles.includes('*') && !roles.includes(role)) {
                return redirectWithCookies(request, supabaseResponse, roleHomePath(role))
            }

            return withIdentityHeaders(request, supabaseResponse, {
                id: user.id,
                email: user.email,
                role,
                fullName: profile.full_name ?? '',
            })
        }
    }

    // ---------------- Konteks meja pelanggan ----------------
    // URL /m/<token> adalah satu-satunya tempat token meja diketahui. Tanpa
    // dua langkah di bawah, pelanggan yang membuka /order langsung (tab lama,
    // reload, bookmark) kehilangan meja dan tab Menu jatuh ke /pesan online.
    const tableToken = tableTokenFrom(pathname)
    if (tableToken) {
        // Ingat meja terakhir per perangkat. Nilai hanya untuk navigasi.
        supabaseResponse.cookies.set(TABLE_COOKIE, tableToken, {
            path: '/',
            sameSite: 'lax',
            maxAge: TABLE_COOKIE_MAX_AGE,
        })
        return supabaseResponse
    }

    if (pathname === '/order' && !request.nextUrl.searchParams.has('meja')) {
        const remembered = request.cookies.get(TABLE_COOKIE)?.value
        if (remembered && TABLE_TOKEN_RE.test(remembered)) {
            const url = request.nextUrl.clone()
            url.searchParams.set('meja', remembered)
            return redirectWithCookies(request, supabaseResponse, url.toString())
        }
    }

    // Masuk mode online secara sadar: lupakan meja terakhir, agar tab Menu
    // dari /order kembali ke /pesan — bukan ke meja lama.
    if (pathname === '/pesan' && request.cookies.has(TABLE_COOKIE)) {
        supabaseResponse.cookies.delete(TABLE_COOKIE)
        return supabaseResponse
    }

    // Tidak ada redirect: kembalikan supabaseResponse agar cookie refresh ikut terkirim.
    return supabaseResponse
}

/** Token meja dari /m/<token>, atau null. Token adalah string acak [A-Za-z0-9]. */
function tableTokenFrom(pathname: string): string | null {
    if (!pathname.startsWith('/m/')) return null
    const token = pathname.slice(3)
    return TABLE_TOKEN_RE.test(token) ? token : null
}

export const config = {
    matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
}