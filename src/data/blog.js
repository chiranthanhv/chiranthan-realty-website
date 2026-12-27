// Helpers shared by the blog index and article pages (build-time only).
// Content lives in blog/posts.json + src/data/site.json + src/data/seo.json.
import site from './site.json';
// Date label: posts.json date (YYYY-MM-DD) shown as e.g. "27 Dec 2026".
export function dateLabel(iso) {
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${months[m - 1]} ${y}`;
}
// Matches Python urllib.parse.quote() (the previous generator) so share /
// WhatsApp hrefs stay byte-identical: '/' is left unescaped.
export function pyQuote(s) {
  return encodeURIComponent(s)
    .replace(/%2F/g, '/')
    .replace(/!/g, '%21').replace(/'/g, '%27')
    .replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/\*/g, '%2A');
}
export const WA = `https://wa.me/${site.contact.phoneInternational}?text=`;
