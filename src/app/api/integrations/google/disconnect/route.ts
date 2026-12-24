import { NextResponse } from 'next/server';
import { revokeAndDisconnectGoogle } from '@/lib/integrations/googleOAuth';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function POST() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  await revokeAndDisconnectGoogle(user.id);
  return NextResponse.json({ ok: true });
}
