import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

const PUBLIC_AUTH_PATHS = [
  '/auth/login',
  '/auth/signup',
  '/auth/forgot-password',
  '/auth/reset-password',
];

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (pathname.startsWith('/api')) {
    return NextResponse.next({ request: { headers: request.headers } });
  }

  let response = NextResponse.next({
    request: { headers: request.headers },
  });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return response;
  }

  try {
    const supabase = createServerClient(supabaseUrl, supabaseKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options?: CookieOptions }[]) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          response = NextResponse.next({
            request: { headers: request.headers },
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    });

    const {
      data: { user },
    } = await supabase.auth.getUser();

    const isAuthPath = PUBLIC_AUTH_PATHS.some((p) => pathname.startsWith(p));
    const isSetupPath = pathname.startsWith('/auth/setup-profile');
    const isResetPath = pathname.startsWith('/auth/reset-password');
    const isBannedNotice =
      pathname === '/auth/login' && request.nextUrl.searchParams.get('error') === 'banned';

    if (!user) {
      if (!isAuthPath) {
        const loginUrl = request.nextUrl.clone();
        loginUrl.pathname = '/auth/login';
        loginUrl.search = '';
        return NextResponse.redirect(loginUrl);
      }
      return response;
    }

    if (isResetPath || isBannedNotice) {
      return response;
    }

    const { data: profile, error: profileError } = await supabase
      .from('users')
      .select('id, role_weight, status')
      .eq('id', user.id)
      .maybeSingle();

    if (profileError || !profile) {
      if (!isSetupPath) {
        const setupUrl = request.nextUrl.clone();
        setupUrl.pathname = '/auth/setup-profile';
        setupUrl.search = '';
        return NextResponse.redirect(setupUrl);
      }
      return response;
    }

    if (profile.status === 'banned') {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = '/auth/login';
      loginUrl.search = '?error=banned';
      return NextResponse.redirect(loginUrl);
    }

    if (isAuthPath || isSetupPath) {
      const homeUrl = request.nextUrl.clone();
      homeUrl.pathname = '/';
      homeUrl.search = '';
      return NextResponse.redirect(homeUrl);
    }

    if (pathname.startsWith('/admin') && profile.role_weight < 80) {
      const homeUrl = request.nextUrl.clone();
      homeUrl.pathname = '/';
      return NextResponse.redirect(homeUrl);
    }

    if (pathname.startsWith('/workspace') && profile.role_weight < 20) {
      const homeUrl = request.nextUrl.clone();
      homeUrl.pathname = '/';
      return NextResponse.redirect(homeUrl);
    }

    return response;
  } catch (err) {
    console.warn('[middleware] error:', err);
    return response;
  }
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|icon.svg|manifest.json|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
