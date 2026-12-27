// Project + landmark data for the homepage map (#map).
// Projects belong to SLV Developers; Chiranthan Realty markets them.
// Pin accuracy: "exact" pins were supplied/confirmed; "approx" pins mark the
// general area only and are labelled as such everywhere they appear.
// SLV Enclave is enquiry-only: it has NO coordinates and NO marker by design.
// Price rules: MyDhama / MyVista / SLV Enclave are price-on-enquiry — no price
// figure may be added for them here or in any map popup/card.

export const WHATSAPP_NUMBER = '919019174520';

export const MAP_PROJECTS = [
  {
    id: 'mysthala',
    name: 'MySthala by SLV',
    shortName: 'MySthala',
    area: 'Varakodu, Mellahalli–Bannur Road corridor',
    approval: 'DTCP',
    approvalLabel: 'DTCP approved',
    status: 'upcoming',
    statusLabel: 'Upcoming · Booking open',
    budget: 'under-2500',
    priceLabel: '₹2,100 / sq ft',
    priceNote: 'Pre-launch price · Booking open',
    sizes: '27 sites · 9.0×12.0 m / 9.0×15.0 m / odd sites',
    detail: 'Upcoming DTCP-approved plotted development at Varakodu (Sy. No. 186/3).',
    distances: ['Bannur Main Road 1.1 km', 'Ring Road 8.1 km', 'Mysore Palace 13.9 km'],
    brochure: '/brochures/mysthala-brochure.pdf',
    lat: 12.308373,
    lng: 76.7737511,
    pin: 'exact',
    pinNote: 'Exact project location',
    search: 'mysthala varakodu mellahalli bannur dtcp upcoming booking',
  },
  {
    id: 'myscape',
    name: 'MyScape',
    shortName: 'MyScape',
    area: 'Vardhaman Nagar, Hanchya — near VTU',
    approval: 'MUDA',
    approvalLabel: 'MUDA approved',
    status: 'available',
    statusLabel: 'Plots available on enquiry',
    budget: 'under-5000',
    priceLabel: '₹4,100 / sq ft',
    priceNote: 'Slightly negotiable · 9×12 m (1,163 sq ft) ≈ ₹47.68 lakh · HDFC / ICICI loan tie-up',
    sizes: '20×30 · 30×40 (9×12 m = 1,163 sq ft) · 20×40',
    detail: 'MUDA plots in Vardhaman Nagar, Hanchya, near VTU College. HDFC and ICICI loan tie-up confirmed for MyScape.',
    distances: ['Ring Road 1 km', 'Bannur Road 3 km', 'Mysore Palace 10 km'],
    brochure: '/brochures/myscape-brochure.pdf',
    lat: 12.32323,
    lng: 76.70455,
    pin: 'approx',
    pinNote: 'Approx. area — exact pin on enquiry',
    search: 'myscape vardhaman nagar hanchya vtu muda ring road',
  },
  {
    id: 'mydhama',
    name: 'MyDhāma',
    shortName: 'MyDhāma',
    area: 'Galigarahundi Road, near Vidya Vikas & Bannur Road, Hanchya',
    approval: 'MUDA',
    approvalLabel: 'MUDA approved',
    status: 'available',
    statusLabel: 'West-facing sites only',
    budget: 'enquiry',
    priceLabel: 'Price on enquiry',
    priceNote: 'West-facing sites only · Message us for current pricing',
    sizes: '30×40 · 40×60 & more · West-facing only',
    detail: 'MUDA layout on Galigarahundi Road near Vidya Vikas College. West-facing sites only.',
    distances: ['Bannur Road 1 km', 'Ring Road 2 km', 'Mysore Palace 8 km'],
    brochure: '/brochures/mydhama-brochure.pdf',
    lat: 12.313729,
    lng: 76.714612,
    pin: 'exact',
    pinNote: 'Exact project location',
    search: 'mydhama mydhāma galigarahundi vidya vikas hanchya west facing muda',
  },
  {
    // Approx. pin justification (from published site facts only): MyVista is on
    // Galigara Hundi Road near Vidya Vikas (0.75 km) and Bannur Road (0.5 km),
    // Ring Road 2.5 km — i.e. the Galigarahundi/Vidya Vikas area, closer to
    // Bannur Road than MyDhama (1 km). The pin sits in that area between
    // Vidya Vikas (12.3042, 76.7113) and MyDhama (12.313729, 76.714612).
    // It is an area marker, not the layout entrance — labelled approx.
    id: 'myvista',
    name: 'MyVista',
    shortName: 'MyVista',
    area: 'Galigara Hundi Road, near Vidya Vikas & Bannur Road',
    approval: 'MUDA',
    approvalLabel: 'MUDA approved',
    status: 'available',
    statusLabel: 'Commercial + residential plots',
    budget: 'enquiry',
    priceLabel: 'Price on enquiry',
    priceNote: 'Commercial + residential · Message us for current pricing',
    sizes: 'Commercial + residential plots',
    detail: 'Premium commercial and residential MUDA plots on Galigara Hundi Road near Vidya Vikas College.',
    distances: ['Bannur Road 0.5 km', 'Vidya Vikas 0.75 km', 'Ring Road 2.5 km'],
    brochure: '/brochures/myvista-brochure.pdf',
    lat: 12.3095,
    lng: 76.7125,
    pin: 'approx',
    pinNote: 'Approx. area — exact pin on enquiry',
    search: 'myvista galigara hundi galigarahundi vidya vikas bannur commercial muda',
  },
  {
    id: 'slv-enclave',
    name: 'SLV Enclave',
    shortName: 'SLV Enclave',
    area: 'Location on enquiry',
    approval: 'enquiry',
    approvalLabel: 'Details on enquiry',
    status: 'enquiry',
    statusLabel: 'Enquiry only',
    budget: 'enquiry',
    priceLabel: 'Price on enquiry',
    priceNote: 'Location, availability and pricing on enquiry',
    sizes: 'Enquire for plot sizes',
    detail: 'An enclave address from SLV Developers. Location is shared on enquiry — no public pin.',
    distances: [],
    brochure: null,
    lat: null,
    lng: null,
    pin: 'none',
    pinNote: 'Location on enquiry — no public pin',
    search: 'slv enclave enquiry',
  },
];

// Nearby landmarks (approx. positions, verified 2026-12-27 from public
// sources: Wikipedia/latlong for Mysore Palace, Vidya Vikas official site GPS,
// ATME mandatory disclosure, OSM/Mapcarta for Navkis, place listings for VTU
// Regional Centre, Jnanasarovara and Devegowda Circle). Distances shown are
// the published project distance facts, not computed from these pins.
export const MAP_LANDMARKS = [
  { id: 'palace', name: 'Mysore Palace', lat: 12.3052, lng: 76.6545, note: 'Approx. position · MyDhāma 8 km · MyScape 10 km · MySthala 13.9 km (published distances)' },
  { id: 'devegowda-circle', name: 'Devegowda Circle / Ring Road', lat: 12.3046, lng: 76.7043, note: 'Approx. position · Bannur Road × Ring Road junction' },
  { id: 'vidya-vikas', name: 'Vidya Vikas', lat: 12.3042, lng: 76.7113, note: 'Approx. position · MyVista 0.75 km (published distance)' },
  { id: 'vtu', name: 'VTU Regional Centre', lat: 12.325, lng: 76.6991, note: 'Approx. position · Hanchya Sathagalli, Ring Road — near MyScape' },
  { id: 'atme', name: 'ATME College', lat: 12.3145, lng: 76.7709, note: 'Approx. position · Bannur Road, Mellahalli — near MySthala corridor' },
  { id: 'navkis', name: 'Navkis Educational Centre', lat: 12.3041, lng: 76.7181, note: 'Approx. position · Bhugathahalli, Bannur Road' },
  { id: 'jnanasarovara', name: 'Jnanasarovara School', lat: 12.314, lng: 76.7287, note: 'Approx. position · Bhugathahalli, Bannur Road' },
];

export function whatsappLink(project) {
  const text = `Hello Chiranthan Realty, I want details about ${project.name} (SLV Developers) — location, availability and a site visit.`;
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
}

export function directionsLink(project) {
  if (project.lat == null || project.lng == null) return null;
  return `https://www.google.com/maps/dir/?api=1&destination=${project.lat},${project.lng}`;
}
