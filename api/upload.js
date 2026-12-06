const crypto = require('crypto');

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') {
    return req.body;
  }
  if (typeof req.body === 'string') {
    return JSON.parse(req.body);
  }

  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

async function verifyAdminUser(authHeader) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Missing authentication token.' };
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return { ok: false, status: 401, error: 'Invalid authentication token.' };
  }

  const supabaseUrl =
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    'https://meriwnifcaevgshgdxaq.supabase.co';

  const supabaseAnonKey =
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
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

  const adminEmailsRaw = process.env.ADMIN_EMAILS || '';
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

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const auth = await verifyAdminUser(req.headers.authorization);
    if (!auth.ok) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const body = await readJsonBody(req);
    const image = body && body.image;

    if (
      typeof image !== 'string' ||
      !/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image)
    ) {
      return res.status(400).json({ error: 'Invalid image payload.' });
    }

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;
    const uploadPreset = process.env.CLOUDINARY_UPLOAD_PRESET;

    if (!cloudName || (!(apiKey && apiSecret) && !uploadPreset)) {
      return res.status(500).json({
        error: 'Cloudinary environment variables are not configured in Vercel.',
      });
    }

    const params = new URLSearchParams();
    params.append('file', image);

    if (apiKey && apiSecret) {
      const timestamp = Math.floor(Date.now() / 1000).toString();
      const folder = (process.env.CLOUDINARY_FOLDER || 'g1-mattress').trim();
      const signBase = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
      const signature = crypto.createHash('sha1').update(signBase).digest('hex');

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
      return res.status(502).json({ error: msg });
    }

    return res.status(200).json({ url: cloudData.secure_url });
  } catch (err) {
    console.error('Upload error:', err);
    return res.status(500).json({ error: 'Failed to process image upload.' });
  }
};
