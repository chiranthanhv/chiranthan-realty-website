// Copies binary/asset files from their existing repo locations into public/
// so Astro emits them into dist/ at the same URLs as before the migration:
//   brochures/*.pdf   -> /brochures/*.pdf
//   story/*.svg       -> /story/*.svg
//   blog/posts.json   -> /blog/posts.json
//   robots.txt        -> /robots.txt
// and regenerates public/sitemap.xml from blog/posts.json (home + blog index
// + one URL per post), so adding a post needs only a posts.json entry.
// The public/ copies are gitignored; sources above remain the committed files.
import { cpSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');

function copyDir(from, to, ext) {
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from)) {
    if (name.endsWith(ext)) cpSync(join(from, name), join(to, name));
  }
}
copyDir(join(root, 'brochures'), join(pub, 'brochures'), '.pdf');
copyDir(join(root, 'story'), join(pub, 'story'), '.svg');
mkdirSync(join(pub, 'blog'), { recursive: true });
cpSync(join(root, 'blog', 'posts.json'), join(pub, 'blog', 'posts.json'));
cpSync(join(root, 'robots.txt'), join(pub, 'robots.txt'));

const data = JSON.parse(readFileSync(join(root, 'blog', 'posts.json'), 'utf8'));
const domain = JSON.parse(readFileSync(join(root, 'src/data/site.json'), 'utf8')).brand.baseUrl;
const urls = [domain + '/', domain + '/blog/',
  ...data.posts.map((p) => `${domain}/blog/${p.slug}/`)];
const lastmod = data.updated || '2026-12-27';
let sm = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';
for (const u of urls) {
  const pr = u === domain + '/' ? '1.0' : u.endsWith('/blog/') ? '0.9' : '0.8';
  sm += `  <url><loc>${u}</loc><lastmod>${lastmod}</lastmod><changefreq>weekly</changefreq><priority>${pr}</priority></url>\n`;
}
sm += '</urlset>\n';
writeFileSync(join(pub, 'sitemap.xml'), sm);
console.log(`copy-assets: brochures/story/posts.json/robots copied, sitemap.xml regenerated (${urls.length} URLs)`);
