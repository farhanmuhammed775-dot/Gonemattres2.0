export async function onRequestGet({ env }) {
  const supabaseUrl =
    env.SUPABASE_URL ||
    env.NEXT_PUBLIC_SUPABASE_URL ||
    'https://meriwnifcaevgshgdxaq.supabase.co';

  const supabaseAnonKey =
    env.SUPABASE_ANON_KEY ||
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    'sb_publishable_qjobZ3qj7PbkIAUO_CjVfg_Iz4mLDCi';

  return Response.json(
    { supabaseUrl, supabaseAnonKey },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    }
  );
}

export async function onRequest() {
  return Response.json(
    { error: 'Method not allowed' },
    { status: 405, headers: { Allow: 'GET' } }
  );
}
