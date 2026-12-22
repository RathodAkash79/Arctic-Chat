import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createServerSupabase } from '@/lib/supabase/server';
import { createAdminSupabase } from '@/lib/supabase/admin';

const ProfileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, 'Display name must be at least 2 characters')
    .max(40, 'Display name must be 40 characters or less'),
});

function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, '\\$&');
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerSupabase();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user || !user.email) {
      return NextResponse.json({ error: 'Please sign in first.' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = ProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid display name' },
        { status: 400 }
      );
    }

    const admin = createAdminSupabase();
    const cleanEmail = user.email.trim().toLowerCase();

    // Check if profile already exists
    const { data: existing, error: existingErr } = await admin
      .from('users')
      .select('id, role, role_weight, status')
      .eq('id', user.id)
      .maybeSingle();

    if (existingErr) {
      return NextResponse.json(
        { error: existingErr.message || 'Database error checking profile' },
        { status: 500 }
      );
    }

    if (existing) {
      const { error: updateErr } = await admin
        .from('users')
        .update({ display_name: parsed.data.displayName })
        .eq('id', user.id);

      if (updateErr) {
        return NextResponse.json({ error: updateErr.message }, { status: 500 });
      }
      return NextResponse.json({ success: true });
    }

    // Verify user's email is in whitelist before creating profile
    const { data: whitelisted, error: wlErr } = await admin
      .from('whitelist')
      .select('id')
      .ilike('email', escapeLike(cleanEmail))
      .maybeSingle();

    if (wlErr) {
      return NextResponse.json(
        { error: wlErr.message || 'Database error verifying whitelist' },
        { status: 500 }
      );
    }

    if (!whitelisted) {
      return NextResponse.json(
        { error: 'Your email is not whitelisted. Contact an administrator.' },
        { status: 403 }
      );
    }

    // Bootstrap first user as 'god' if users table is empty
    const { count } = await admin
      .from('users')
      .select('id', { count: 'exact', head: true });

    const isFirstUser = (count ?? 0) === 0;

    const { error: insertErr } = await admin.from('users').insert({
      id: user.id,
      email: cleanEmail,
      display_name: parsed.data.displayName,
      pfp_url: '',
      role: isFirstUser ? 'god' : 'staff',
      role_weight: isFirstUser ? 200 : 50,
      status: 'active',
    });

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, isFirstUser }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
