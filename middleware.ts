import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

const PUBLIC_AUTH_PATHS = [
  '/auth/login',
  '/auth/signup',
  '/auth/forgot-password',
  '/auth/reset-password',
];

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({
    request: { headers: request.headers },
  });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  const supabase = createServerClient(supabaseUrl!, supabaseKey!, {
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

  const pathname = request.nextUrl.pathname;
  const isApiPath = pathname.startsWith('/api');
  if (isApiPath) {
    return response;
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isAuthPath = PUBLIC_AUTH_PATHS.some((p) => pathname.startsWith(p));
  const isSetupPath = pathname.startsWith('/auth/setup-profile');
  const isResetPath = pathname.startsWith('/auth/reset-password');
  const isBannedNotice =
    pathname === '/auth/login' && request.nextUrl.searchParams.get('error') === 'banned';

  // 1. Unauthenticated visitors: only public auth pages allowed
  if (!user) {
    if (!isAuthPath) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = '/auth/login';
      loginUrl.search = '';
      return NextResponse.redirect(loginUrl);
    }
    return response;
  }

  // Allow password reset page even when logged in via recovery link
  if (isResetPath || isBannedNotice) {
    return response;
  }

  // 2. Authenticated users: always verify profile exists and status is not banned
  const { data: profile, error: profileError } = await supabase
    .from('users')
    .select('id, role_weight, status')
    .eq('id', user.id)
    .maybeSingle();

  // If no profile yet (or DB error reading profile), force user onto /auth/setup-profile
  if (profileError || !profile) {
    if (!isSetupPath) {
      const setupUrl = request.nextUrl.clone();
      setupUrl.pathname = '/auth/setup-profile';
      setupUrl.search = '';
      return NextResponse.redirect(setupUrl);
    }
    return response;
  }

  // 3. Banned users are kicked back to login with banned notice
  if (profile.status === 'banned') {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/auth/login';
    loginUrl.search = '?error=banned';
    return NextResponse.redirect(loginUrl);
  }

  // 4. Profile complete: redirect away from auth/setup pages back into app
  if (isAuthPath || isSetupPath) {
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = '/';
    homeUrl.search = '';
    return NextResponse.redirect(homeUrl);
  }

  // 5. Role-based route guards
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
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|icon.svg|manifest.json|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
