async function sha1Hex(input) {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-1', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function verifyAdminUser(authHeader, env) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Missing authentication token.' };
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return { ok: false, status: 401, error: 'Invalid authentication token.' };
  }

  const supabaseUrl =
    env.SUPABASE_URL ||
    env.NEXT_PUBLIC_SUPABASE_URL ||
    'https://meriwnifcaevgshgdxaq.supabase.co';

  const supabaseAnonKey =
    env.SUPABASE_ANON_KEY ||
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    'sb_publishable_qjobZ3qj7PbkIAUO_CjVfg_Iz4mLDCi';

  const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: supabaseAnonKey,
    },
  });

  if (!userRes.ok) {
    return { ok: false, status: 401, error: 'Session expired or unauthorized.' };
  }

  const user = await userRes.json();
  if (!user || !user.id || !user.email) {
    return { ok: false, status: 401, error: 'Authenticated user not found.' };
  }

  const adminEmailsRaw = env.ADMIN_EMAILS || '';
  if (adminEmailsRaw.trim()) {
    const allowed = adminEmailsRaw
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean);

    if (!allowed.includes(user.email.toLowerCase())) {
      return { ok: false, status: 403, error: 'This account is not an authorized admin.' };
    }
  }

  return { ok: true, user };
}

export async function onRequestPost({ request, env }) {
  try {
    const auth = await verifyAdminUser(request.headers.get('authorization'), env);
    if (!auth.ok) {
      return Response.json(
        { error: auth.error },
        { status: auth.status, headers: { 'X-Robots-Tag': 'noindex, nofollow' } }
      );
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const image = body && body.image;
    if (
      typeof image !== 'string' ||
      !/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image)
    ) {
      return Response.json({ error: 'Invalid image payload.' }, { status: 400 });
    }

    const cloudName = env.CLOUDINARY_CLOUD_NAME;
    const apiKey = env.CLOUDINARY_API_KEY;
    const apiSecret = env.CLOUDINARY_API_SECRET;
    const uploadPreset = env.CLOUDINARY_UPLOAD_PRESET;

    if (!cloudName || (!(apiKey && apiSecret) && !uploadPreset)) {
      return Response.json(
        { error: 'Cloudinary environment variables are not configured in Cloudflare Pages.' },
        { status: 500 }
      );
    }

    const params = new URLSearchParams();
    params.append('file', image);

    if (apiKey && apiSecret) {
      const timestamp = Math.floor(Date.now() / 1000).toString();
      const folder = (env.CLOUDINARY_FOLDER || 'g1-mattress').trim();
      const signBase = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
      const signature = await sha1Hex(signBase);

      params.append('folder', folder);
      params.append('timestamp', timestamp);
      params.append('api_key', apiKey);
      params.append('signature', signature);
    } else {
      params.append('upload_preset', uploadPreset);
    }

    const cloudRes = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      }
    );

    const cloudData = await cloudRes.json();
    if (!cloudRes.ok || !cloudData.secure_url) {
      const msg =
        (cloudData && cloudData.error && cloudData.error.message) ||
        'Cloudinary upload failed.';
      return Response.json({ error: msg }, { status: 502 });
    }

    return Response.json(
      { url: cloudData.secure_url },
      { status: 200, headers: { 'X-Robots-Tag': 'noindex, nofollow' } }
    );
  } catch (err) {
    console.error('Upload error:', err);
    return Response.json({ error: 'Failed to process image upload.' }, { status: 500 });
  }
}

export async function onRequest() {
  return Response.json(
    { error: 'Method not allowed' },
    { status: 405, headers: { Allow: 'POST' } }
  );
}
