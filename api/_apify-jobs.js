const SKILL_RULES = [
  { label: 'Generative AI', re: /generative\s*ai|genai/i },
  { label: 'AI Solutions', re: /ai\s*solutions?|solution\s*engineer|ai\s*generalist|ai\s*engineer/i },
  { label: 'n8n Automation', re: /\bn8n\b/i },
  { label: 'Prompt Engineering', re: /prompt\s*engineer/i },
  { label: 'Agentic AI', re: /agentic|ai\s*agent/i },
  { label: 'Workflow Automation', re: /workflow\s*automation|automation/i },
  { label: 'RAG', re: /\brag\b|retrieval|vector/i },
  { label: 'LLM', re: /\bllm\b|large\s*language\s*model|openai|claude|gemini/i },
  { label: 'Voice AI', re: /voice\s*ai|vapi|elevenlabs/i }
];

function extractSkills(text) {
  const matched = [];
  for (const rule of SKILL_RULES) {
    if (rule.re.test(text || '')) matched.push(rule.label);
  }
  return matched.length ? matched.slice(0, 4) : ['Generative AI', 'AI Solutions'];
}

function isWithinLast7Days(dateText) {
  if (!dateText) return true;
  const s = String(dateText).toLowerCase().trim();
  if (/just|today|yesterday|minute|hour|recently/i.test(s)) return true;
  const dayMatch = s.match(/(\d+)\s*day/);
  if (dayMatch) return parseInt(dayMatch[1], 10) <= 7;
  const weekMatch = s.match(/(\d+)\s*week/);
  if (weekMatch) return parseInt(weekMatch[1], 10) <= 1;
  if (/month|year/i.test(s)) return false;
  const parsed = Date.parse(dateText);
  if (!Number.isNaN(parsed)) {
    return (Date.now() - parsed) <= 7 * 86400000;
  }
  return true;
}

function formatRelativeDate(isoOrText) {
  if (!isoOrText) return 'Recently';
  if (/ago|today|yesterday|just/i.test(String(isoOrText))) return String(isoOrText);
  const parsed = Date.parse(isoOrText);
  if (Number.isNaN(parsed)) return 'Recently';
  const diffDays = Math.max(0, Math.floor((Date.now() - parsed) / 86400000));
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return '1 day ago';
  if (diffDays < 7) return `${diffDays} days ago`;
  const weeks = Math.floor(diffDays / 7);
  return weeks === 1 ? '1 week ago' : `${weeks} weeks ago`;
}

function normalizeLinkedInJob(item, idx) {
  const title = item.title || 'AI Role';
  const company = item.companyName || 'Confidential';
  const text = `${title} ${item.descriptionText || ''}`;
  const skills = extractSkills(text);
  const loc = item.location || 'India';
  const empType = item.employmentType || (/intern/i.test(title) ? 'Internship' : 'Full-time');
  return {
    id: `li-${item.id || idx + 1}`,
    platform: 'linkedin',
    platformLabel: 'LinkedIn Jobs',
    platformColor: '#0a66c2',
    title,
    company,
    location: loc,
    datePosted: formatRelativeDate(item.postedAt || item.postedAtDate),
    url: item.url || item.applyUrl || 'https://www.linkedin.com/jobs/',
    type: empType,
    salary: item.salary || null,
    skills,
    description: (item.descriptionText || '').replace(/\s+/g, ' ').trim().slice(0, 180) ||
      `AI role at ${company} focusing on ${skills.slice(0, 2).join(', ')}.`
  };
}

function normalizeIndeedJob(item, idx) {
  const title = item.title || 'AI Role';
  const company = (item.employer && item.employer.name) || item.companyName || 'Hiring Company';
  const city = item.location && item.location.city ? item.location.city : '';
  const state = item.location && item.location.admin1Code ? item.location.admin1Code : '';
  const loc = [city, state].filter(Boolean).join(', ') || 'India';
  const text = `${title} ${(item.description && item.description.text) || ''}`;
  const skills = extractSkills(text);
  let salary = null;
  if (item.baseSalary && (item.baseSalary.min || item.baseSalary.max)) {
    const cur = item.baseSalary.currencyCode || 'INR';
    const min = item.baseSalary.min || '';
    const max = item.baseSalary.max || '';
    salary = `${cur} ${min}${max ? ` - ${max}` : ''}`.trim();
  }
  return {
    id: `in-${item.key || idx + 1}`,
    platform: 'indeed',
    platformLabel: 'Indeed',
    platformColor: '#2164f3',
    title,
    company,
    location: loc,
    datePosted: formatRelativeDate(item.datePublished),
    url: item.jobUrl || item.url || 'https://in.indeed.com/',
    type: /intern/i.test(title) ? 'Internship' : (/remote/i.test(loc) ? 'Remote' : 'Full-time'),
    salary,
    skills,
    description: ((item.description && item.description.text) || '').replace(/\s+/g, ' ').trim().slice(0, 180) ||
      `AI opportunity at ${company} focusing on ${skills.slice(0, 2).join(', ')}.`
  };
}

function normalizeNaukriJob(item, idx) {
  const title = item.title || 'AI Role';
  const company = item.companyName || 'Hiring Company';
  const rawTags = Array.isArray(item.tagsAndSkills) ? item.tagsAndSkills.slice(0, 4) : [];
  const text = `${title} ${rawTags.join(' ')} ${item.jobDescription || ''}`;
  const skills = rawTags.length ? rawTags : extractSkills(text);
  const rawUrl = item.jdURL || item.jobURL || '';
  const url = rawUrl.startsWith('http') ? rawUrl : (rawUrl ? `https://www.naukri.com${rawUrl}` : 'https://www.naukri.com/');
  return {
    id: `nk-${item.jobId || idx + 1}`,
    platform: 'naukri',
    platformLabel: 'Naukri',
    platformColor: '#275df5',
    title,
    company,
    location: item.locationLabel || 'India',
    datePosted: formatRelativeDate(item.postedAt || item.createdDate),
    url,
    type: /intern/i.test(title) ? 'Internship' : 'Full-time',
    salary: item.salaryLabel && !/not disclosed/i.test(item.salaryLabel) ? item.salaryLabel : null,
    skills,
    description: (item.jobDescription || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180) ||
      `AI role at ${company} focusing on ${skills.slice(0, 2).join(', ')}.`
  };
}

async function fetchActorLastDataset(actorId, token, normalizer) {
  const endpoint = `https://api.apify.com/v2/acts/${actorId}/runs/last/dataset/items?status=SUCCEEDED&limit=20&clean=true&token=${encodeURIComponent(token)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(endpoint, { signal: controller.signal });
    if (!res.ok) return [];
    const items = await res.json();
    return Array.isArray(items) ? items.map(normalizer) : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLatestApifyJobs(token) {
  if (!token) return null;
  const [li, ind, nk] = await Promise.all([
    fetchActorLastDataset('automation-lab~linkedin-jobs-scraper', token, normalizeLinkedInJob),
    fetchActorLastDataset('valig~indeed-jobs-scraper', token, normalizeIndeedJob),
    fetchActorLastDataset('epicscrapers~naukri-scraper', token, normalizeNaukriJob)
  ]);
  const jobs = [...li, ...ind, ...nk].filter(j => isWithinLast7Days(j.datePosted));
  if (jobs.length === 0) return null;
  return {
    lastUpdated: new Date().toISOString(),
    totalJobs: jobs.length,
    platforms: {
      linkedin: jobs.filter(j => j.platform === 'linkedin').length,
      indeed: jobs.filter(j => j.platform === 'indeed').length,
      naukri: jobs.filter(j => j.platform === 'naukri').length
    },
    jobs
  };
}

function filterJobs(jobs, { platform, q, location, type }) {
  let filtered = Array.isArray(jobs) ? jobs : [];

  if (platform && platform !== 'all') {
    filtered = filtered.filter(j => (j.platform || '').toLowerCase() === platform.toLowerCase());
  }

  if (q) {
    const query = q.toLowerCase().trim();
    filtered = filtered.filter(j =>
      (j.title || '').toLowerCase().includes(query) ||
      (j.company || '').toLowerCase().includes(query) ||
      (Array.isArray(j.skills) && j.skills.some(s => s.toLowerCase().includes(query))) ||
      (j.description || '').toLowerCase().includes(query)
    );
  }

  if (location && location !== 'All') {
    if (location.toLowerCase() === 'remote') {
      filtered = filtered.filter(j =>
        (j.location || '').toLowerCase().includes('remote') ||
        (j.type || '').toLowerCase().includes('remote')
      );
    } else {
      filtered = filtered.filter(j =>
        (j.location || '').toLowerCase().includes(location.toLowerCase())
      );
    }
  }

  if (type && type.toLowerCase() !== 'all') {
    if (type.toLowerCase() === 'remote') {
      filtered = filtered.filter(j =>
        (j.location || '').toLowerCase().includes('remote') ||
        (j.type || '').toLowerCase().includes('remote')
      );
    } else {
      filtered = filtered.filter(j =>
        (j.type || '').toLowerCase() === type.toLowerCase()
      );
    }
  }

  return filtered;
}

module.exports = {
  isWithinLast7Days,
  normalizeLinkedInJob,
  normalizeIndeedJob,
  normalizeNaukriJob,
  fetchLatestApifyJobs,
  filterJobs
};
