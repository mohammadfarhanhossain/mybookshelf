import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { jwtVerify } from 'jose'

const JWT_SECRET = new TextEncoder().encode(
    process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || 'mybookshelf-neon-super-secret-key-32-chars-minimum'
)

export async function updateSession(request: NextRequest) {
    let supabaseResponse = NextResponse.next({
        request,
    })

    let isAuthenticated = false

    // 1. Check Neon native session cookie
    const neonSessionCookie = request.cookies.get('mybookshelf_session')?.value
    if (neonSessionCookie) {
        try {
            const { payload } = await jwtVerify(neonSessionCookie, JWT_SECRET)
            if (payload?.userId) {
                isAuthenticated = true
            }
        } catch {
            // Invalid or expired token
        }
    }

    // 2. Check Supabase session if not already authenticated
    if (!isAuthenticated && process.env.NEXT_PUBLIC_SUPABASE_URL && !process.env.NEXT_PUBLIC_SUPABASE_URL.includes('placeholder')) {
        try {
            const supabase = createServerClient(
                process.env.NEXT_PUBLIC_SUPABASE_URL,
                process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
                {
                    cookies: {
                        getAll() {
                            return request.cookies.getAll()
                        },
                        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
                            cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
                            supabaseResponse = NextResponse.next({
                                request,
                            })
                            cookiesToSet.forEach(({ name, value, options }) =>
                                supabaseResponse.cookies.set(name, value, options)
                            )
                        },
                    },
                }
            )

            const { data: { user } } = await supabase.auth.getUser()
            if (user) {
                isAuthenticated = true
            }
        } catch {
            // Ignore
        }
    }

    // Protected routes
    const protectedRoutes = ['/dashboard']
    const isProtectedRoute = protectedRoutes.some(route => 
        request.nextUrl.pathname.startsWith(route)
    )

    if (isProtectedRoute && !isAuthenticated) {
        const url = request.nextUrl.clone()
        url.pathname = '/login'
        return NextResponse.redirect(url)
    }

    // Redirect logged in users away from auth pages
    const authRoutes = ['/login', '/register']
    const isAuthRoute = authRoutes.some(route => 
        request.nextUrl.pathname === route
    )

    if (isAuthRoute && isAuthenticated) {
        const url = request.nextUrl.clone()
        url.pathname = '/dashboard'
        return NextResponse.redirect(url)
    }

    // Redirect logged in users from root to dashboard
    if (request.nextUrl.pathname === '/' && isAuthenticated) {
        const url = request.nextUrl.clone()
        url.pathname = '/dashboard'
        return NextResponse.redirect(url)
    }

    return supabaseResponse
}
