const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const PORT = 3000;
const PUBLIC_DIR = path.resolve(__dirname);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm'
};

// Zero-dependency .env loader for local development
function loadEnv() {
  const envPath = path.resolve(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    try {
      const content = fs.readFileSync(envPath, 'utf8');
      for (const rawLine of content.split('\n')) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eqIdx = line.indexOf('=');
        if (eqIdx !== -1) {
          const key = line.slice(0, eqIdx).trim();
          let val = line.slice(eqIdx + 1).trim();
          if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
            val = val.slice(1, -1);
          }
          if (!process.env[key]) {
            process.env[key] = val;
          }
        }
      }
    } catch (e) { }
  }
}
loadEnv();

const server = http.createServer(async (req, res) => {
  const host = req.headers.host || `localhost:${PORT}`;
  const parsedUrl = new URL(req.url, `http://${host}`);
  const pathname = parsedUrl.pathname;

  // CORS headers for all responses
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // 1. API: /api/jobs
  if (pathname === '/api/jobs') {
    const jobsFile = path.resolve(PUBLIC_DIR, 'data', 'jobs.json');
    const { fetchLatestApifyJobs, filterJobs } = require('./api/_apify-jobs');
    const isRefresh = parsedUrl.searchParams.get('refresh') === '1';
    const rawToken = process.env.APIFY_TOKEN || process.env.APIFY_API_TOKEN || '';
    const apifyToken = rawToken.trim().replace(/^["']|["']$/g, '');

    try {
      let data = null;
      let source = 'cached';

      if (isRefresh && apifyToken) {
        const liveData = await fetchLatestApifyJobs(apifyToken);
        if (liveData && liveData.jobs.length > 0) {
          data = liveData;
          source = 'live-apify';
          try {
            fs.writeFileSync(jobsFile, JSON.stringify(liveData, null, 2));
          } catch (writeErr) {
            console.warn('[server.js] Could not persist live Apify jobs:', writeErr.message);
          }
        }
      }

      if (!data) {
        if (!fs.existsSync(jobsFile)) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Jobs data not found' }));
          return;
        }
        data = JSON.parse(fs.readFileSync(jobsFile, 'utf8'));
      }

      const platform = parsedUrl.searchParams.get('platform');
      const q = (parsedUrl.searchParams.get('q') || '').toLowerCase().trim();
      const location = parsedUrl.searchParams.get('location');
      const type = parsedUrl.searchParams.get('type');

      const filtered = filterJobs(data.jobs || [], { platform, q, location, type });

      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Cache-Control': isRefresh ? 'no-store' : 'no-cache'
      });
      res.end(JSON.stringify({
        source,
        lastUpdated: data.lastUpdated,
        total: filtered.length,
        totalInCatalog: (data.jobs || []).length,
        platformCounts: data.platforms,
        jobs: filtered
      }));
      return;
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Failed to read jobs data', details: e.message }));
      return;
    }
  }

  // 2. API: /api/status
  if (pathname === '/api/status') {
    const jobsFile = path.resolve(PUBLIC_DIR, 'data', 'jobs.json');
    let info = { status: 'online', apifyEngine: 'connected', totalJobs: 0 };
    if (fs.existsSync(jobsFile)) {
      try {
        const data = JSON.parse(fs.readFileSync(jobsFile, 'utf8'));
        info.lastUpdated = data.lastUpdated;
        info.totalJobs = (data.jobs || []).length;
        info.platforms = data.platforms;
      } catch (e) { }
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(info));
    return;
  }

  // 3. API: /api/news
  if (pathname === '/api/news') {
    const category = (parsedUrl.searchParams.get('category') || 'all').toLowerCase();
    const rawKey = process.env.TAVILY_API_KEY || '';
    const apiKey = rawKey.trim().replace(/^["']|["']$/g, '');

    // A. If Tavily API Key is configured in environment / .env, fetch live results
    if (apiKey) {
      try {
        const topicMap = {
          'all': 'latest artificial intelligence frontier models autonomous agents breakthroughs 2026',
          'ai-tools': 'artificial intelligence new AI tools announcements software releases 2026',
          'tools': 'artificial intelligence new AI tools announcements software releases 2026',
          'automation': 'AI workflow automation n8n agentic autonomous pipelines',
          'llms': 'frontier large language models benchmarks open source LLM updates',
          'business-tech': 'enterprise AI adoption business ROI technology deployment',
          'business': 'enterprise AI adoption business ROI technology deployment'
        };

        const queryStr = topicMap[category] || topicMap.all;
        const tavilyRes = await fetch('https://api.tavily.com/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            api_key: apiKey,
            query: queryStr,
            topic: 'news',
            search_depth: 'basic',
            include_answer: false,
            max_results: 8,
            time_range: 'week'
          })
        });

        if (tavilyRes.ok) {
          const tavilyData = await tavilyRes.json();
          function cleanServerText(text) {
            if (!text) return '';
            return text
              .replace(/\|+/g, ' ')
              .replace(/---+/g, ' ')
              .replace(/#+\s*/g, '')
              .replace(/Log\s*In\s*Log\s*In\s*Forgot\s*Account\??/gi, '')
              .replace(/Accept\s*cookies/gi, '')
              .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
              .replace(/[\[\]\(\)\{\}]/g, '')
              .replace(/\s+/g, ' ')
              .trim();
          }

          const articles = (tavilyData.results || [])
            .filter(r => !/facebook\.com|instagram\.com|twitter\.com\/login|pinterest\.com/i.test(r.url || ''))
            .map((r, i) => ({
              id: `${category}-${i + 1}`,
              title: (r.title || 'AI Development Update').replace(/^Log In.*Post\s*/i, '').trim(),
              summary: cleanServerText(r.content || ''),
              url: r.url || '#',
              source: (r.url ? new URL(r.url).hostname.replace(/^www\./, '') : 'AI Radar'),
              published: 'Updated moments ago',
              timeAgo: 'Recently',
              category: category
            }));

          if (articles.length > 0) {
            const isRefresh = parsedUrl.searchParams.get('refresh') === '1';
            res.writeHead(200, {
              'Content-Type': 'application/json',
              'Cache-Control': isRefresh ? 'no-store' : 'no-cache'
            });
            res.end(JSON.stringify({
              source: 'live-tavily',
              lastUpdated: new Date().toISOString(),
              category: category,
              total: articles.length,
              articles: articles
            }));
            return;
          }
        }
      } catch (err) {
        console.warn('[server.js] Live Tavily fetch failed, falling back to cache:', err.message);
      }
    }

    // B. Fallback to cached verified news data (data/news.json)
    const newsFile = path.resolve(PUBLIC_DIR, 'data', 'news.json');
    if (!fs.existsSync(newsFile)) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'News data not found' }));
      return;
    }

    try {
      const data = JSON.parse(fs.readFileSync(newsFile, 'utf8'));
      let articles = data.categories[category] || data.categories['all'] || [];
      const isRefresh = parsedUrl.searchParams.get('refresh') === '1';

      if (isRefresh && articles.length > 4) {
        // Rotate pool so subsequent refreshes cycle new articles
        articles = [...articles.slice(2), ...articles.slice(0, 2)];
      }

      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache'
      });
      res.end(JSON.stringify({
        source: 'cached',
        lastUpdated: isRefresh ? new Date().toISOString() : data.lastUpdated,
        category: category,
        total: articles.length,
        articles: articles
      }));
      return;
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Failed to read news data', details: e.message }));
      return;
    }
  }

  // 3.5. Video Streaming Proxy from Google Drive (Byte-Range Supported)
  if (pathname === '/api/video' || pathname.startsWith('/api/video')) {
    const id = parsedUrl.searchParams.get('id');
    if (!id || !/^[a-zA-Z0-9_-]{20,60}$/.test(id)) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Invalid or missing video file ID' }));
      return;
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

        const responseHeaders = {
          'Content-Type': driveRes.headers['content-type'] || 'video/mp4',
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'public, max-age=3600',
          'Access-Control-Allow-Origin': '*'
        };
        if (driveRes.headers['content-range']) responseHeaders['Content-Range'] = driveRes.headers['content-range'];
        if (driveRes.headers['content-length']) responseHeaders['Content-Length'] = driveRes.headers['content-length'];

        res.writeHead(status, responseHeaders);
        driveRes.pipe(res);
      });

      activeReq.on('error', (err) => {
        console.error('[Video Proxy Error]:', err.message);
        if (!res.headersSent) {
          res.writeHead(502, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Failed to stream video from Google Drive' }));
        }
      });

      activeReq.end();
    };

    req.on('close', () => {
      if (activeReq) activeReq.destroy();
    });
    proxyDriveRequest(driveUrl);
    return;
  }

  // 3.6. Secure Botpress Chat Config Proxy (Reads BOTPRESS_CONFIG_URL from .env)
  if (pathname === '/api/chat-config') {
    const configUrl = (process.env.BOTPRESS_CONFIG_URL || '').trim();
    const allowedHosts = ['files.bpcontent.cloud', 'cdn.botpress.cloud'];
    let parsedConfig = null;
    try {
      if (configUrl) parsedConfig = new URL(configUrl);
    } catch (e) { }

    if (!parsedConfig || parsedConfig.protocol !== 'https:' || !allowedHosts.includes(parsedConfig.hostname)) {
      res.writeHead(200, {
        'Content-Type': 'application/javascript; charset=utf-8',
        'Cache-Control': 'no-store'
      });
      res.end('/* Aivio chat config not configured */');
      return;
    }

    const reqOptions = {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept': '*/*'
      }
    };
    https.get(configUrl, reqOptions, (upstreamRes) => {
      if (upstreamRes.statusCode !== 200) {
        res.writeHead(200, {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': 'no-store'
        });
        res.end('/* Chat configuration temporarily unavailable */');
        upstreamRes.resume();
        return;
      }

      let body = '';
      upstreamRes.setEncoding('utf8');
      upstreamRes.on('data', (chunk) => { body += chunk; });
      upstreamRes.on('end', () => {
        res.writeHead(200, {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': 'private, no-store'
        });
        res.end(body);
      });
    }).on('error', () => {
      if (!res.headersSent) {
        res.writeHead(200, {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': 'no-store'
        });
        res.end('/* Chat configuration unavailable */');
      }
    });
    return;
  }

  // 4. Static File Serving
  let safePath = decodeURI(pathname).replace(/^\/+/, '');

  if (safePath === '' || safePath === '/') {
    safePath = 'index.html';
  } else if (safePath === 'jobs' || safePath === 'jobs/') {
    safePath = 'jobs/index.html';
  }

  let filePath = path.resolve(PUBLIC_DIR, safePath);

  // Security check: prevent directory traversal
  if (!filePath.toLowerCase().startsWith(PUBLIC_DIR.toLowerCase())) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('403 Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err) {
      if (fs.existsSync(path.join(filePath, 'index.html'))) {
        filePath = path.join(filePath, 'index.html');
      } else if (fs.existsSync(filePath + '.html')) {
        filePath = filePath + '.html';
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('404 Not Found');
        return;
      }
    } else if (stats.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }

    const ext = path.extname(filePath).toLowerCase();

    // Stream video files with robust HTTP 206 Partial Content & HEAD support for mobile seeking
    if (ext === '.mp4' || ext === '.webm') {
      const range = req.headers.range;
      const fileSize = stats.size;
      const mime = MIME_TYPES[ext] || 'video/mp4';

      if (req.method === 'HEAD') {
        res.writeHead(200, {
          'Content-Length': fileSize,
          'Accept-Ranges': 'bytes',
          'Content-Type': mime,
          'Cache-Control': 'no-cache'
        });
        res.end();
        return;
      }

      if (range) {
        const match = range.match(/bytes=(\d*)-(\d*)/);
        if (match) {
          let startStr = match[1];
          let endStr = match[2];
          let start = 0;
          let end = fileSize - 1;

          if (!startStr && endStr) {
            // Suffix range: bytes=-65536 (e.g. mobile Safari fetching moov atom at end of file)
            const suffix = parseInt(endStr, 10);
            start = Math.max(0, fileSize - suffix);
            end = fileSize - 1;
          } else {
            start = startStr ? parseInt(startStr, 10) : 0;
            end = endStr ? parseInt(endStr, 10) : fileSize - 1;
          }

          if (isNaN(start) || start < 0) start = 0;
          if (isNaN(end) || end >= fileSize) end = fileSize - 1;

          if (start > end || start >= fileSize) {
            res.writeHead(416, {
              'Content-Range': `bytes */${fileSize}`,
              'Accept-Ranges': 'bytes'
            });
            res.end();
            return;
          }

          const chunksize = (end - start) + 1;
          res.writeHead(206, {
            'Content-Range': `bytes ${start}-${end}/${fileSize}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': chunksize,
            'Content-Type': mime,
            'Cache-Control': 'no-cache'
          });

          const fileStream = fs.createReadStream(filePath, { start, end });
          fileStream.on('error', () => {
            if (!res.headersSent) {
              res.writeHead(500, { 'Content-Type': 'text/plain' });
            }
            res.end();
          });
          res.on('close', () => {
            fileStream.destroy();
          });
          fileStream.pipe(res);
          return;
        }
      }

      res.writeHead(200, {
        'Content-Length': fileSize,
        'Accept-Ranges': 'bytes',
        'Content-Type': mime,
        'Cache-Control': 'no-cache'
      });
      const fullStream = fs.createReadStream(filePath);
      fullStream.on('error', () => res.end());
      res.on('close', () => fullStream.destroy());
      fullStream.pipe(res);
      return;
    }

    fs.readFile(filePath, (readErr, content) => {
      if (readErr) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('500 Internal Server Error');
        return;
      }

      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache'
      });
      res.end(content);
    });
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Portfolio server running at http://localhost:${PORT}/`);
  console.log(`Job Market Command Center at http://localhost:${PORT}/jobs`);
  console.log(`API Jobs Endpoint at http://localhost:${PORT}/api/jobs`);
});
