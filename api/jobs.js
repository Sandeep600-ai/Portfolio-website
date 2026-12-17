const fs = require('fs');
const path = require('path');
const { fetchLatestApifyJobs, filterJobs } = require('./_apify-jobs');

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  const platform = req.query.platform;
  const q = (req.query.q || '').toLowerCase().trim();
  const location = req.query.location;
  const type = req.query.type;
  const isRefresh = req.query.refresh === '1';
  const rawToken = process.env.APIFY_TOKEN || process.env.APIFY_API_TOKEN || '';
  const apifyToken = rawToken.trim().replace(/^["']|["']$/g, '');

  try {
    let data = null;
    let source = 'cached';

    // 1. If refresh requested and APIFY_TOKEN is set in Vercel, pull latest Apify dataset items
    if (isRefresh && apifyToken) {
      const liveData = await fetchLatestApifyJobs(apifyToken);
      if (liveData && liveData.jobs.length > 0) {
        data = liveData;
        source = 'live-apify';
      }
    }

    // 2. Default / Fallback: serve weekly-updated data/jobs.json so cards always stay visible
    if (!data) {
      const dataPath = path.resolve(process.cwd(), 'data', 'jobs.json');
      if (!fs.existsSync(dataPath)) {
        res.status(404).json({ error: 'Jobs data not found' });
        return;
      }
      data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
    }

    const filtered = filterJobs(data.jobs || [], { platform, q, location, type });

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', isRefresh ? 'no-store' : 's-maxage=600, stale-while-revalidate=1800');
    res.status(200).json({
      source,
      lastUpdated: data.lastUpdated,
      total: filtered.length,
      totalInCatalog: (data.jobs || []).length,
      platformCounts: data.platforms,
      jobs: filtered
    });
  } catch (err) {
    console.error('Jobs handler error:', err.message);
    res.status(500).json({ error: 'Internal server error processing jobs' });
  }
};
