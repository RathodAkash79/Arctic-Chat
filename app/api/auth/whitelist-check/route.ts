import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createServerClient } from '@/lib/supabase';

/**
 * GET /api/auth/whitelist-check?email=xxx@xxx.com
 * Check if an email is whitelisted
 * 
 * POST /api/auth/whitelist-check
 * Add an email to whitelist (admin 'god' role only)
 */

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const email = searchParams.get('email')?.toLowerCase().trim();

  if (!email || !email.includes('@')) {
    return NextResponse.json(
      { error: 'Valid email parameter is required' },
      { status: 400 }
    );
  }

  try {
    const supabase = createServerClient();

    const { data, error } = await supabase
      .from('whitelist')
      .select('id')
      .ilike('email', email)
      .maybeSingle();

    if (error) {
      console.error('Whitelist check error:', error);
      return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }

    return NextResponse.json(
      { whitelisted: Boolean(data) },
      { status: 200 }
    );
  } catch (error) {
    console.error('API error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const authHeader = request.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }
    const token = authHeader.slice(7);

    const supabaseAuth = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );
    const { data: { user }, error: authError } = await supabaseAuth.auth.getUser(token);
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const supabase = createServerClient();

    // Verify caller has admin ('god') role
    const { data: caller, error: callerError } = await supabase
      .from('users')
      .select('role')
      .eq('id', user.id)
      .single();

    if (callerError || caller?.role !== 'god') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await request.json();
    const email = typeof body?.email === 'string' ? body.email.toLowerCase().trim() : '';

    if (!email || !email.includes('@')) {
      return NextResponse.json(
        { error: 'Valid email is required' },
        { status: 400 }
      );
    }

    const { data, error } = await supabase
      .from('whitelist')
      .insert({
        email,
        added_by: user.id,
      })
      .select('email, created_at')
      .single();

    if (error) {
      console.error('Whitelist insert error:', error);

      if (error.message.includes('duplicate') || error.code === '23505') {
        return NextResponse.json(
          { error: 'Email already exists in whitelist' },
          { status: 409 }
        );
      }

      return NextResponse.json(
        { error: error.message },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { success: true, email: data.email, created_at: data.created_at },
      { status: 201 }
    );
  } catch (error) {
    console.error('API error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
