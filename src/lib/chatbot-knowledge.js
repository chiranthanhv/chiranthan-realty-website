// Builds the chatbot knowledge payload from grouped JSON (single source).
// Images/HTML are stripped so the embedded payload stays small.
import chatbot from '../data/chatbot.json';
import site from '../data/site.json';
import projectsData from '../data/projects.json';
import faqData from '../data/faq.json';
import documentsData from '../data/documents.json';
import postsData from '../../blog/posts.json';
const strip = (s) => String(s || '').replace(/<[^>]+>/g, '').replace(/&rsquo;/g, '’').replace(/&amp;/g, '&').trim();
export function chatbotPayload() {
  return {
    chatbot,
    site: { brandName: site.brand.name, whatsappNumber: site.contact.phoneInternational, phoneDisplay: site.contact.phoneDisplay, baseUrl: site.brand.baseUrl },
    projects: projectsData.projects.filter((p) => p.published).map((p) => ({
      id: p.id, name: p.name, shortName: p.shortName, location: p.location,
      approvalLabel: p.approvalLabel, priceVisibility: p.priceVisibility,
      pricePerSqft: p.pricePerSqft, priceLabel: p.priceLabel, priceNote: p.priceNote,
      sizesLabel: p.sizesLabel, facing: p.facing || null, projectStatus: p.projectStatus || null,
      facingText: p.facingLabel || (p.facing === 'west' ? 'West-facing sites only.' : null),
      loanTieUp: p.loanTieUp || null,
      brochure: p.brochure?.mapHref || null,
      mapHref: (p.cardLinks || []).find((l) => l.icon === 'pin')?.href || null,
      distances: (p.map?.distances || []).map((d) => typeof d === 'string' ? d : `${d.label}: ${d.value}`),
      pinNote: p.map?.pinNote || '',
    })),
    faq: faqData.items.filter((i) => i.published).map((i) => ({ question: i.question, answer: strip(i.answerHtml) })),
    documents: documentsData.items.filter((i) => i.published).map((i) => ({ title: i.title, body: strip(i.bodyHtml) })),
    blog: postsData.posts.map((p) => ({ slug: p.slug, title: p.title, category: p.category, excerpt: p.excerpt })),
  };
}
