const TRACKING_PARAMS = new Set([
  'ref', 'type', 'origin', 'sol', 'tracking', 'trackingid', 'campaign',
  'source', 'from', 'fbclid', 'gclid',
]);

function canonicalizeSourceUrl(value) {
  if (!value || typeof value !== 'string') return null;

  try {
    const url = new URL(value.trim());
    url.hash = '';

    for (const key of [...url.searchParams.keys()]) {
      if (key.toLowerCase().startsWith('utm_') || TRACKING_PARAMS.has(key.toLowerCase())) {
        url.searchParams.delete(key);
      }
    }
    url.searchParams.sort();

    url.hostname = url.hostname.toLowerCase();
    url.pathname = url.pathname.replace(/\/+$/, '') || '/';
    return url.toString();
  } catch (_) {
    return value.trim().replace(/#.*$/, '');
  }
}

module.exports = { canonicalizeSourceUrl };
