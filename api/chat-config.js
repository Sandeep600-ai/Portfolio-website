const https = require('https');

/**
 * Serverless proxy for Botpress Webchat configuration script.
 * Keeps the private Botpress config URL in server-side environment variables
 * (BOTPRESS_CONFIG_URL) so it is never exposed in public source control.
 */
module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  const configUrl = (process.env.BOTPRESS_CONFIG_URL || '').trim().replace(/^["']|["']$/g, '');
  if (!configUrl) {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send('/* Aivio chat config not configured */');
    return;
  }

  let parsed;
  try {
    parsed = new URL(configUrl);
  } catch (e) {
    res.status(400).send('/* Invalid chat configuration */');
    return;
  }

  const allowedHosts = ['files.bpcontent.cloud', 'cdn.botpress.cloud'];
  if (parsed.protocol !== 'https:' || !allowedHosts.includes(parsed.hostname)) {
    res.status(403).send('/* Disallowed chat configuration host */');
    return;
  }

  await new Promise((resolve) => {
    const reqOptions = {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept': '*/*'
      }
    };
    const upstreamReq = https.get(configUrl, reqOptions, (upstreamRes) => {
      if (upstreamRes.statusCode !== 200) {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.status(200).send('/* Chat configuration temporarily unavailable */');
        upstreamRes.resume();
        resolve();
        return;
      }

      let body = '';
      upstreamRes.setEncoding('utf8');
      upstreamRes.on('data', (chunk) => { body += chunk; });
      upstreamRes.on('end', () => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'private, no-store');
        res.status(200).send(body);
        resolve();
      });
    });

    upstreamReq.on('error', () => {
      if (!res.headersSent) {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.status(200).send('/* Chat configuration unavailable */');
      }
      resolve();
    });
  });
};
