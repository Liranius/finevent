import type { Connect } from 'vite';

// Apply the release's History routes without swallowing missing assets or API responses.
export const readerPages: Connect.NextHandleFunction = (req, res, next) => {
  const path = (req.url ?? '').split('?')[0];
  if (path === '/finevent/api/v1/calendar-imports/bls' && req.method !== 'POST') {
    res.writeHead(405, { Allow: 'POST' }).end();
    return;
  }
  if (/^\/finevent\/api\/v1\/fund-drafts(?:\/|$)/.test(path)) {
    const methods = path.endsWith('/confirm') ? ['POST'] : ['GET', 'HEAD'];
    if (path === '/finevent/api/v1/fund-drafts') methods.push('POST');
    if (!methods.includes(req.method ?? '')) {
      res.writeHead(405, { Allow: methods.join(', ') }).end();
      return;
    }
  }
  if (/^\/finevent\/api\/v1\/calendar(?:-snapshots)?(?:\/|$)/.test(path)) {
    const methods = ['GET', 'HEAD'];
    if (path === '/finevent/api/v1/calendar') methods.push('POST');
    if (/^\/finevent\/api\/v1\/calendar\/[a-f0-9]{32}$/.test(path)) methods.push('PUT', 'DELETE');
    if (!methods.includes(req.method ?? '')) {
      res.writeHead(405, { Allow: methods.join(', ') }).end();
      return;
    }
  }
  if (
    (req.method === 'GET' || req.method === 'HEAD') &&
    /^\/finevent\/(?:verification(?:\/(?:push|sources|resources))?|ai|news(?:\/(?:[1-9][0-9]*|search|results|push))?|calendar(?:\/(?:events\/[\w-]+|reminders))?|settings(?:\/(?:appearance|trendradar|news-channels|source-failures|calendar-sources|ai-history|notification-devices|news-notifications|reminder-history))?)\/?(?:\?|$)/.test(
      req.url ?? '',
    )
  ) {
    req.url = '/finevent/index.html';
  }
  next();
};
