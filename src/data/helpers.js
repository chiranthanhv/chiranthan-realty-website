// Structural helpers only — all content lives in the JSON files beside this.
// Used at build time by Astro components; never imported by client scripts
// (client JS receives its data via embedded JSON rendered from the same files).
import site from './site.json';

export const telHref = `tel:+${site.contact.phoneInternational}`;
export const waHref = (message) => message
  ? `https://wa.me/${site.contact.phoneInternational}?text=${encodeURIComponent(message)}`
  : `https://wa.me/${site.contact.phoneInternational}`;
export const fill = (template, vars) =>
  template.replace(/\{(\w+)\}/g, (_, key) => String(vars[key] ?? ''));
