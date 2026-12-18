const https = require('https');

module.exports = (req, res) => {
  const { id } = req.query;
  if (!id || !/^[a-zA-Z0-9_-]{20,60}$/.test(id)) {
    return res.status(400).json({ error: 'Invalid or missing video file ID' });
  }

  const driveUrl = `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t&authuser=0`;
  const driveHeaders = {};
  if (req.headers.range) driveHeaders['Range'] = req.headers.range;
  if (req.headers['user-agent']) driveHeaders['User-Agent'] = req.headers['user-agent'];

  let activeReq = null;
  const proxyDriveRequest = (targetUrl, redirectsLeft = 5) => {
    activeReq = https.request(targetUrl, { method: req.method, headers: driveHeaders }, (driveRes) => {
      const status = driveRes.statusCode || 502;
      if ([301, 302, 303, 307, 308].includes(status) && driveRes.headers.location && redirectsLeft > 0) {
        driveRes.resume();
        const nextUrl = new URL(driveRes.headers.location, targetUrl).toString();
        proxyDriveRequest(nextUrl, redirectsLeft - 1);
        return;
      }

      const headers = {
        'Content-Type': driveRes.headers['content-type'] || 'video/mp4',
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=3600',
        'Access-Control-Allow-Origin': '*'
      };
      if (driveRes.headers['content-range']) headers['Content-Range'] = driveRes.headers['content-range'];
      if (driveRes.headers['content-length']) headers['Content-Length'] = driveRes.headers['content-length'];

      res.writeHead(status, headers);
      driveRes.pipe(res);
    });

    activeReq.on('error', (err) => {
      console.error('[Vercel Video Proxy Error]:', err.message);
      if (!res.headersSent) res.status(502).json({ error: 'Failed to stream video' });
    });

    activeReq.end();
  };

  req.on('close', () => {
    if (activeReq) activeReq.destroy();
  });
  proxyDriveRequest(driveUrl);
};
