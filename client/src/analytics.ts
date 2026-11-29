/**
 * Tells the server a page was viewed (counted without cookies; see
 * server/src/analytics.ts). The first view of a visit also sends where it came
 * from: the referring site, or a ?utm_source= tag on the link.
 */
let first = true;
let last = '';

export function trackView(path: string): void {
  if (path === last) return;
  last = path;
  const body: Record<string, unknown> = { path };
  if (first) {
    first = false;
    body.first = true;
    body.ref = document.referrer;
    try {
      body.utm = new URLSearchParams(window.location.search).get('utm_source') ?? undefined;
    } catch {
      // No query string to read.
    }
  }
  const json = JSON.stringify(body);
  try {
    if (navigator.sendBeacon?.('/api/hit', new Blob([json], { type: 'application/json' }))) return;
  } catch {
    // Fall through to fetch.
  }
  void fetch('/api/hit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: json, keepalive: true }).catch(
    () => {},
  );
}
