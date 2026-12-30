// Interactive project map (#map). Leaflet is lazy-loaded (dynamic import,
// CSS included) only when the section nears the viewport, so it never blocks
// first paint. If JS/Leaflet/tiles fail, the server-rendered card list with
// WhatsApp/directions/brochure links remains fully usable.
// Data is embedded at build time by MapSection.astro from src/data/projects.json
// + src/data/map.json + src/data/site.json — no project/price/contact content
// is hardcoded in this script.
const mapCfg = JSON.parse(document.getElementById('mapData').textContent);
const MAP_PROJECTS = mapCfg.projects;
const MAP_LANDMARKS = mapCfg.landmarks.filter((l) => l.published);
const LABELS = mapCfg.labels;
const fill = (t, v) => t.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));
const whatsappLink = (project) => `https://wa.me/${mapCfg.contact.whatsappNumber}?text=${encodeURIComponent(fill(mapCfg.whatsappMessageTemplate, { projectName: project.name }))}`;
const directionsLink = (project) => project.directionsHref || ((project.lat == null || project.lng == null)
  ? null : fill(mapCfg.directionsUrlTemplate, { lat: project.lat, lng: project.lng }));
// ?url keeps Leaflet CSS out of the page <head> (Astro hoists plain CSS
// imports); the stylesheet is injected only when the map actually loads.
import leafletCssUrl from 'leaflet/dist/leaflet.css?url';

const section = document.getElementById('map');
if (section) initProjectMap();

function initProjectMap() {
  const shell = document.getElementById('mapShell');
  const canvas = document.getElementById('projectMap');
  const controls = document.getElementById('mapControls');
  const statusEl = document.getElementById('mapStatus');
  const countEl = document.getElementById('mapCount');
  const emptyEl = document.getElementById('mapEmpty');
  const searchInput = document.getElementById('mapSearchInput');
  const cards = [...section.querySelectorAll('[data-map-card]')];
  const byId = new Map(MAP_PROJECTS.map((p) => [p.id, p]));

  let map = null;
  let L = null;
  let markers = new Map();
  let landmarkLayer = null;
  let streetLayer = null;
  let satelliteLayer = null;
  let userMarker = null;
  let activeId = null;
  let loadStarted = false;
  let tileFailures = 0;

  const state = { approval: 'all', budget: 'all', query: '' };
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function setStatus(msg) {
    statusEl.textContent = msg || '';
    statusEl.classList.toggle('show', Boolean(msg));
  }

  // ---------- filtering + search (works with or without the map) ----------
  function matches(p) {
    if (state.approval !== 'all' && p.approval !== state.approval) return false;
    if (state.budget === 'upcoming' && p.status !== 'upcoming') return false;
    if (state.budget === 'under-2500' && p.budget !== 'under-2500') return false;
    if (state.budget === 'under-5000' && !['under-2500', 'under-5000'].includes(p.budget)) return false;
    if (state.budget === 'enquiry' && p.budget !== 'enquiry') return false;
    if (state.query) {
      const hay = `${p.name} ${p.area} ${p.approvalLabel} ${p.search}`.toLowerCase();
      if (!state.query.split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    return true;
  }

  function applyFilters() {
    let shown = 0;
    const visible = [];
    for (const card of cards) {
      const p = byId.get(card.dataset.mapCard);
      const show = matches(p);
      card.hidden = !show;
      if (show) { shown += 1; if (p.lat != null) visible.push(p); }
      const marker = markers.get(p.id);
      if (marker && map) {
        if (show && !map.hasLayer(marker)) marker.addTo(map);
        if (!show && map.hasLayer(marker)) map.removeLayer(marker);
      }
    }
    emptyEl.hidden = shown !== 0;
    countEl.textContent = shown === MAP_PROJECTS.length
      ? fill(LABELS.countAllTemplate, { count: shown })
      : fill(LABELS.countTemplate, { shown, count: MAP_PROJECTS.length });
    if (map && visible.length) fitTo(visible);
  }

  function fitTo(projects) {
    if (!map || !L || !projects.length) return;
    const bounds = L.latLngBounds(projects.map((p) => [p.lat, p.lng]));
    map.fitBounds(bounds.pad(0.18), { animate: !reducedMotion, maxZoom: 14 });
  }

  function wireChips(attr, key) {
    const chips = [...section.querySelectorAll(`[${attr}]`)];
    chips.forEach((chip) => chip.addEventListener('click', () => {
      chips.forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
      state[key] = chip.getAttribute(attr);
      applyFilters();
    }));
  }
  wireChips('data-map-approval', 'approval');
  wireChips('data-map-budget', 'budget');
  searchInput.addEventListener('input', () => {
    state.query = searchInput.value.trim().toLowerCase();
    applyFilters();
  });
  document.getElementById('mapResetBtn').addEventListener('click', () => {
    state.approval = 'all'; state.budget = 'all'; state.query = '';
    searchInput.value = '';
    section.querySelectorAll('[data-map-approval],[data-map-budget]').forEach((c) => {
      const v = c.getAttribute('data-map-approval') || c.getAttribute('data-map-budget');
      c.setAttribute('aria-pressed', String(v === 'all'));
    });
    applyFilters();
  });

  // ---------- selection sync (card <-> marker) ----------
  function setActive(id, { pan = true, openPopup = true, scrollCard = false } = {}) {
    activeId = id;
    cards.forEach((c) => c.classList.toggle('isActive', c.dataset.mapCard === id));
    markers.forEach((marker, mid) => {
      const el = marker.getElement();
      if (el) el.classList.toggle('isActive', mid === id);
    });
    const p = byId.get(id);
    if (scrollCard) {
      const card = section.querySelector(`[data-map-card="${id}"]`);
      if (card) card.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'nearest', inline: 'nearest' });
    }
    if (!p || p.lat == null) {
      setStatus(p.directionsHref ? fill(LABELS.messages.directionsStatusTemplate, { projectName: p.name }) : fill(LABELS.messages.noPinTemplate, { projectName: p.name, phoneNational: mapCfg.contact.phoneNational }));
      return;
    }
    if (map && pan) {
      map.flyTo([p.lat, p.lng], Math.max(map.getZoom(), 14), { animate: !reducedMotion, duration: 0.8 });
    }
    if (map && openPopup && markers.get(id)) markers.get(id).openPopup();
  }

  section.querySelectorAll('[data-map-select]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.mapSelect;
      if (!map && byId.get(id)?.lat != null) loadMap().then(() => setActive(id));
      else setActive(id);
    });
  });

  // ---------- share (navigator.share, copy-link fallback) ----------
  async function shareProject(p) {
    const url = `${location.origin}${location.pathname}#map`;
    const text = fill(LABELS.shareTextTemplate, { projectName: p.name, area: p.area, approvalLabel: p.approvalLabel, priceLabel: p.priceLabel });
    if (navigator.share) {
      try { await navigator.share({ title: p.name, text, url }); return; }
      catch (err) { if (err && err.name === 'AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      setStatus(fill(LABELS.messages.linkCopiedTemplate, { projectName: p.name }));
    } catch {
      setStatus(fill(LABELS.messages.copyLinkTemplate, { projectName: p.name, url }));
    }
  }
  section.querySelectorAll('[data-map-share]').forEach((btn) => {
    btn.addEventListener('click', () => shareProject(byId.get(btn.dataset.mapShare)));
  });

  // ---------- lazy Leaflet load ----------
  function popupHtml(p) {
    const dist = p.distances.length
      ? `<div class="popDist">${p.distances.map((d) => `<span class="mapDistChip">${d}</span>`).join('')}</div>` : '';
    const brochure = p.brochure
      ? `<a href="${p.brochure}" target="_blank" rel="noopener" download>${LABELS.actions.brochure}</a>` : '';
    return `<div class="mapPopup">
      <h3>${p.name}</h3>
      <p class="popArea">${p.area}</p>
      <p class="popMeta">${p.approvalLabel} · ${p.statusLabel}<br>${p.sizes}</p>
      ${dist}
      <p class="popPrice"><strong>${p.priceLabel}</strong><small>${p.priceNote}</small></p>
      <p class="popPin">${fill(LABELS.popupPinTemplate, { pinNote: p.pinNote })}</p>
      <div class="popActions">
        <a class="popWa" href="${whatsappLink(p)}" target="_blank" rel="noopener">${LABELS.actions.whatsapp}</a>
        <a href="${directionsLink(p)}" target="_blank" rel="noopener">${LABELS.actions.directions}</a>
        ${brochure}
        <button type="button" data-popup-share="${p.id}">${LABELS.actions.share}</button>
      </div>
    </div>`;
  }

  function loadLeafletCss() {
    return new Promise((resolve) => {
      if (document.querySelector('link[data-leaflet-css]')) return resolve();
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = leafletCssUrl;
      link.dataset.leafletCss = 'true';
      link.onload = () => resolve();
      link.onerror = () => resolve(); // map still works, brand CSS covers chrome
      document.head.appendChild(link);
      setTimeout(resolve, 3000);
    });
  }

  async function loadMap() {
    if (map || loadStarted) return;
    loadStarted = true;
    try {
      const [leaflet] = await Promise.all([import('leaflet'), loadLeafletCss()]);
      L = leaflet.default || leaflet;

      map = L.map(canvas, {
        scrollWheelZoom: false, // avoid page-scroll trap; enabled on focus/click
        tapTolerance: 15,
        attributionControl: true,
      });
      map.attributionControl.setPrefix(false);
      map.zoomControl.setPosition('bottomright');

      streetLayer = L.tileLayer(LABELS.tiles.street.url, {
        maxZoom: LABELS.tiles.street.maxZoom,
        attribution: LABELS.tiles.street.attribution,
      });
      satelliteLayer = L.tileLayer(LABELS.tiles.satellite.url, {
        maxZoom: LABELS.tiles.satellite.maxZoom,
        attribution: LABELS.tiles.satellite.attribution,
      });
      [streetLayer, satelliteLayer].forEach((layer) => layer.on('tileerror', () => {
        tileFailures += 1;
        if (tileFailures === 6) {
          setStatus(LABELS.messages.tilesFailed);
        }
      }));
      streetLayer.addTo(map);

      // Scroll-wheel zoom only after the visitor engages with the map.
      const enableWheel = () => map.scrollWheelZoom.enable();
      canvas.addEventListener('click', enableWheel);
      canvas.addEventListener('focusin', enableWheel);
      canvas.addEventListener('mouseleave', () => map.scrollWheelZoom.disable());

      for (const p of MAP_PROJECTS) {
        if (p.lat == null) continue; // enquiry-only projects have no marker
        const icon = L.divIcon({
          className: `crMarker${p.pin === 'approx' ? ' isApprox' : ''}`,
          html: `<span class="crPin"><span class="crPinLabel">${p.shortName}${p.pin === 'approx' ? LABELS.approxSuffix : ''}</span><span class="crPinDot"></span></span>`,
          iconSize: [44, 44],
          iconAnchor: [22, 40],
          popupAnchor: [0, -38],
        });
        const marker = L.marker([p.lat, p.lng], {
          icon,
          title: fill(LABELS.markerTitleTemplate, { projectName: p.name, pinNote: p.pinNote }),
          keyboard: true,
          alt: fill(LABELS.markerAltTemplate, { projectName: p.name }),
        }).addTo(map);
        marker.bindPopup(popupHtml(p), { maxWidth: 320, closeButton: true });
        marker.on('click', () => setActive(p.id, { pan: false, openPopup: false, scrollCard: true }));
        marker.on('popupopen', (e) => {
          const btn = e.popup.getElement()?.querySelector('[data-popup-share]');
          if (btn) btn.addEventListener('click', () => shareProject(p));
        });
        markers.set(p.id, marker);
      }

      landmarkLayer = L.layerGroup(MAP_LANDMARKS.map((l) => {
        const icon = L.divIcon({
          className: 'crLandmark',
          html: `<span class="crPin"><span class="crLandmarkLabel">${l.name}</span><span class="crLandmarkDot"></span></span>`,
          iconSize: [44, 44],
          iconAnchor: [22, 28],
          popupAnchor: [0, -24],
        });
        return L.marker([l.lat, l.lng], { icon, title: l.name, keyboard: true, alt: fill(LABELS.landmarkAltTemplate, { landmarkName: l.name }) })
          .bindPopup(`<div class="mapPopup"><h3>${l.name}</h3><p class="popArea">${l.note}</p></div>`, { maxWidth: 300 });
      }));

      fitTo(MAP_PROJECTS.filter((p) => p.lat != null));
      shell.classList.add('mapReady');
      controls.hidden = false;
      wireControls();
      applyFilters();
      if (activeId) setActive(activeId, { pan: false, openPopup: false });
    } catch (err) {
      loadStarted = false;
      setStatus(LABELS.messages.mapFailed);
    }
  }

  function wireControls() {
    const layerBtns = [...controls.querySelectorAll('[data-map-layer]')];
    layerBtns.forEach((btn) => btn.addEventListener('click', () => {
      layerBtns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      if (btn.dataset.mapLayer === 'satellite') {
        map.removeLayer(streetLayer); satelliteLayer.addTo(map);
      } else {
        map.removeLayer(satelliteLayer); streetLayer.addTo(map);
      }
    }));

    const landmarksBtn = document.getElementById('mapLandmarksBtn');
    landmarksBtn.addEventListener('click', () => {
      const on = landmarksBtn.getAttribute('aria-pressed') !== 'true';
      landmarksBtn.setAttribute('aria-pressed', String(on));
      if (on) landmarkLayer.addTo(map); else map.removeLayer(landmarkLayer);
    });

    document.getElementById('mapLocateBtn').addEventListener('click', () => {
      if (!('geolocation' in navigator)) {
        setStatus(LABELS.messages.locationUnavailable);
        return;
      }
      setStatus(LABELS.messages.locationAsking);
      // Permission-gated, one-shot, never stored or sent anywhere.
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude } = pos.coords;
          if (userMarker) map.removeLayer(userMarker);
          userMarker = L.marker([latitude, longitude], {
            icon: L.divIcon({ className: 'crMarker', html: '<span class="crUserDot"></span>', iconSize: [18, 18], iconAnchor: [9, 9] }),
            title: LABELS.messages.yourLocation,
          }).addTo(map).bindPopup(LABELS.messages.youAreHere);
          map.flyTo([latitude, longitude], Math.max(map.getZoom(), 12), { animate: !reducedMotion });
          setStatus(LABELS.messages.locationShown);
        },
        () => setStatus('Location permission was not granted — the map still works without it.'),
        { timeout: 10000, maximumAge: 60000 },
      );
    });

    const fsBtn = document.getElementById('mapFullscreenBtn');
    fsBtn.addEventListener('click', async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await shell.requestFullscreen();
      } catch {
        setStatus(LABELS.messages.fullscreenUnavailable);
      }
    });
    document.addEventListener('fullscreenchange', () => {
      if (map) setTimeout(() => map.invalidateSize(), 60);
    });
  }

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); loadMap(); }
    }, { rootMargin: '600px 0px' });
    io.observe(section);
  } else {
    loadMap();
  }
  // Deep link / nav click straight to #map should also trigger the load.
  if (location.hash === '#map') loadMap();
}
