async function sha1Hex(input) {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-1', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return Response.json(payload, {
    status,
    headers: {
      'X-Robots-Tag': 'noindex, nofollow',
      ...extraHeaders,
    },
  });
}

function handleConfig(request, env) {
  if (request.method !== 'GET') {
    return jsonResponse({ error: 'Method not allowed' }, 405, { Allow: 'GET' });
  }

  const supabaseUrl =
    env.SUPABASE_URL ||
    env.NEXT_PUBLIC_SUPABASE_URL ||
    'https://meriwnifcaevgshgdxaq.supabase.co';

  const supabaseAnonKey =
    env.SUPABASE_ANON_KEY ||
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    'sb_publishable_qjobZ3qj7PbkIAUO_CjVfg_Iz4mLDCi';

  return jsonResponse(
    { supabaseUrl, supabaseAnonKey },
    200,
    { 'Cache-Control': 'no-store' }
  );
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

async function handleUpload(request, env) {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, { Allow: 'POST' });
  }

  try {
    const auth = await verifyAdminUser(request.headers.get('authorization'), env);
    if (!auth.ok) {
      return jsonResponse({ error: auth.error }, auth.status);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
    }

    const image = body && body.image;
    if (
      typeof image !== 'string' ||
      !/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image)
    ) {
      return jsonResponse({ error: 'Invalid image payload.' }, 400);
    }

    const cloudName = env.CLOUDINARY_CLOUD_NAME;
    const apiKey = env.CLOUDINARY_API_KEY;
    const apiSecret = env.CLOUDINARY_API_SECRET;
    const uploadPreset = env.CLOUDINARY_UPLOAD_PRESET;

    if (!cloudName || (!(apiKey && apiSecret) && !uploadPreset)) {
      return jsonResponse(
        { error: 'Cloudinary environment variables are not configured in Cloudflare Workers.' },
        500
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
      return jsonResponse({ error: msg }, 502);
    }

    return jsonResponse({ url: cloudData.secure_url }, 200);
  } catch (err) {
    console.error(
      JSON.stringify({
        message: 'Upload handler failed',
        error: err instanceof Error ? err.message : String(err),
      })
    );
    return jsonResponse({ error: 'Failed to process image upload.' }, 500);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/config') {
      return handleConfig(request, env);
    }

    if (url.pathname === '/api/upload') {
      return handleUpload(request, env);
    }

    if (/^\/google[a-z0-9]+\.html$/i.test(url.pathname) && env.ASSETS) {
      const assetUrl = new URL(request.url);
      assetUrl.pathname = url.pathname.replace(/\.html$/i, '');
      const assetResponse = await env.ASSETS.fetch(new Request(assetUrl.toString(), request));
      if (assetResponse.status === 200) {
        return assetResponse;
      }
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not found', { status: 404 });
  },
};
