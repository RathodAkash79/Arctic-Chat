import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createServerSupabase } from '@/lib/supabase/server';
import { createAdminSupabase } from '@/lib/supabase/admin';

const EmailSchema = z.string().trim().toLowerCase().email();

function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, '\\$&');
}

export async function GET(request: NextRequest) {
  const parsed = EmailSchema.safeParse(request.nextUrl.searchParams.get('email'));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Valid email is required' }, { status: 400 });
  }

  try {
    const admin = createAdminSupabase();
    const { data, error } = await admin
      .from('whitelist')
      .select('id')
      .ilike('email', escapeLike(parsed.data))
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { error: error.message || 'Database error while checking whitelist' },
        { status: 500 }
      );
    }

    return NextResponse.json({ whitelisted: Boolean(data) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerSupabase();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const admin = createAdminSupabase();
    const { data: caller } = await admin
      .from('users')
      .select('role_weight')
      .eq('id', user.id)
      .single();

    if (!caller || caller.role_weight < 80) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await request.json();
    const parsed = z.object({ email: EmailSchema }).safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Valid email is required' }, { status: 400 });
    }

    const { data, error } = await admin
      .from('whitelist')
      .insert({ email: parsed.data.email, added_by: user.id })
      .select('id, email, created_at')
      .single();

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json({ error: 'Email already whitelisted' }, { status: 409 });
      }
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ success: true, entry: data }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
