/* Customer tracking & location picker. The server returns only the customer's active delivery. */
(() => {
  'use strict';
  const base = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/';
  let loading;
  function leaflet() {
    if (window.L?.map) return Promise.resolve(window.L);
    if (loading) return loading;
    const link = Object.assign(document.createElement('link'), {
      rel: 'stylesheet', href: base + 'leaflet.css',
      integrity: 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=', crossOrigin: 'anonymous'
    });
    const script = Object.assign(document.createElement('script'), {
      src: base + 'leaflet.js', integrity: 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=',
      crossOrigin: 'anonymous'
    });
    loading = Promise.all([link, script].map(node => new Promise((resolve, reject) => {
      node.onload = resolve;
      node.onerror = () => reject(Error('The map could not load. Reopen it to retry.'));
      document.head.append(node);
    }))).then(() => window.L).catch(error => {
      link.remove(); script.remove(); loading = null; throw error;
    });
    return loading;
  }

  const riderIcon = `<svg viewBox="0 0 64 64" width="60" height="60" aria-hidden="true">
    <g stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">
      <path d="M8 38h18l9-10h12l10 16-10 6H19z" fill="#15a653"/>
      <path d="M27 13c9-5 17 1 16 9l-5 3-4 8 9 7H32l-11-9z" fill="#0c8c47"/>
      <path d="M6 24h16v15H6z" fill="#21b45c"/>
      <circle cx="17" cy="49" r="10" fill="#142b26"/><circle cx="51" cy="49" r="10" fill="#142b26"/>
    </g>
    <g stroke="#173b2a" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="17" cy="49" r="9" fill="#182b25"/><circle cx="51" cy="49" r="9" fill="#182b25"/>
      <circle cx="17" cy="49" r="4" fill="#e3e9e6"/><circle cx="51" cy="49" r="4" fill="#e3e9e6"/>
      <path d="M8 39h21l8-9h8l10 10-10 6H27l-9 3z" fill="#16a34a"/>
      <path d="M46 27l5 22m-8-22h5" fill="none"/>
      <rect x="6" y="24" width="17" height="15" rx="3" fill="#30c56b"/><path d="M7 29h15" fill="none"/>
      <path d="M30 23c-4 2-8 8-7 13l12 4 1 7h8l-3-13-7-3 2-6" fill="#149b52"/>
      <path d="M30 36l11 3 1 8h-8l-1-6-8-3z" fill="#243834"/>
      <path d="M32 25l8 4 7-2" fill="none"/>
      <circle cx="35" cy="18" r="8" fill="#18a653"/><path d="M35 17h9l-2 5h-5" fill="#d5f7ee"/>
    </g></svg>`;

  const redPinIcon = `<svg viewBox="0 0 34 44" width="34" height="44" aria-hidden="true">
    <path d="M17 42S2 25 2 16a15 15 0 1 1 30 0c0 9-15 26-15 26z" fill="#dc2626" stroke="#fff" stroke-width="2.5"/>
    <circle cx="17" cy="16" r="5.5" fill="#fff"/></svg>`;

  const storeIcon = `<svg viewBox="0 0 34 44" width="32" height="40" aria-hidden="true">
    <path d="M17 42S2 25 2 16a15 15 0 1 1 30 0c0 9-15 26-15 26z" fill="#087f32" stroke="#fff" stroke-width="2"/>
    <rect x="9" y="12" width="16" height="10" rx="2" fill="#fff"/></svg>`;

  const active = new Set(['pending', 'confirmed', 'preparing', 'ready', 'out_for_delivery']);
  const stepKeys = ['confirmed', 'preparing', 'ready', 'out_for_delivery', 'delivered'];
  const stepLabels = ['Confirmed', 'Preparing', 'Picked up', 'On the way', 'Delivered'];
  const valid = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) &&
    Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  const point = (lat, lng) => valid(lat, lng) ? [lat, lng] : null;
  let currentDialog;

  function stepIndex(status) {
    if (status === 'pending') return 0;
    if (status === 'confirmed') return 0;
    if (status === 'preparing') return 1;
    if (status === 'ready') return 2;
    if (status === 'out_for_delivery') return 3;
    if (['delivered', 'completed'].includes(status)) return 4;
    return -1;
  }

  function open(order, db, isCurrent) {
    if (currentDialog?.open) return;
    const previous = document.activeElement;
    const shortId = String(order?.order_code || order?.code || order?.id || '').slice(0, 8).toUpperCase();
    const dialog = document.createElement('dialog');
    dialog.className = 'papa-live-map-dialog';
    dialog.setAttribute('aria-label', 'Track delivery on map');
    dialog.innerHTML = `
      <div class="papa-map-stage">
        <div class="papa-live-map" aria-label="Delivery map"></div>
        <span class="papa-map-crosshair" aria-hidden="true" hidden></span>
      </div>
      <div class="papa-map-topbar">
        <button class="papa-map-back-fab papa-map-back" type="button" autofocus aria-label="Back to order tracking">&lsaquo;</button>
        <div class="papa-map-order-pill">Order #${shortId || 'LIVE'}</div>
        <button class="papa-map-center-fab papa-map-center" type="button" aria-label="Fit rider and drop-off on map" hidden>&#9678;</button>
      </div>
      <div class="papa-map-sheet">
        <div class="papa-map-handle" role="button" tabindex="0" aria-label="Expand or collapse sheet"></div>
        <div class="papa-map-live-row">
          <span class="papa-live-badge"><span class="papa-live-dot"></span><span class="papa-live-text">Live</span></span>
          <span class="papa-eta-big" hidden></span>
        </div>
        <h2>Delivery tracking</h2>
        <p class="papa-map-status" role="status">Loading delivery map&hellip;</p>
        <div class="papa-finding-pill" hidden><span class="papa-spinner"></span><span>Finding you a rider&hellip;</span></div>
        <div class="papa-steps" aria-label="Delivery progress">
          ${stepLabels.map((lbl, i) => `<div class="papa-step" data-step="${i}"><div class="papa-step-bar"></div><span class="papa-step-label">${lbl}</span></div>`).join('')}
        </div>
        <div class="papa-map-collapsible">
          <div class="papa-rider-card" hidden>
            <div class="papa-rider-info">
              <div class="papa-rider-avatar">R</div>
              <div>
                <div class="papa-rider-name">Assigned Rider</div>
                <div class="papa-rider-meta"></div>
              </div>
            </div>
            <div class="papa-rider-actions">
              <a class="papa-rider-btn papa-rider-call" href="#" hidden>Call</a>
            </div>
          </div>
          <div class="papa-card papa-timeline-card">
            <h3>Order status</h3>
            <ol class="papa-timeline">
              ${['Order confirmed','Preparing your food','Rider picked up','On the way','Delivered'].map((lbl, i) => `<li data-line="${i}"><span>${lbl}</span><time></time></li>`).join('')}
            </ol>
          </div>
          <div class="papa-card papa-route-card">
            <div class="papa-from"><small>From</small><b></b></div>
            <div class="papa-to"><small>To</small><b></b><span></span></div>
          </div>
          <p class="papa-map-guide" hidden>Dashed line shows the direct path toward your drop-off.</p>
          <div class="papa-map-actions">
            <button class="btn s sm papa-map-pin" type="button" hidden>Set drop-off pin</button>
            <button class="btn s sm papa-map-use-center" type="button" hidden>Use map center</button>
            <button class="btn p sm papa-map-save" type="button" hidden>Save pin</button>
            <button class="btn s sm papa-map-cancel" type="button" hidden>Cancel</button>
          </div>
          <div class="papa-arrived-card" hidden>
            <h3>Your food has arrived!</h3>
            <p class="papa-map-guide" style="margin:0">Hope you enjoy your meal from Papalita.</p>
            <div class="papa-stars" aria-label="Rate your delivery">
              ${[1,2,3,4,5].map(n => `<button type="button" class="papa-star" data-star="${n}" aria-label="${n} star">&#9733;</button>`).join('')}
            </div>
            <button type="button" class="papa-map-confirm-btn papa-home-btn">Back to Home</button>
          </div>
        </div>
      </div>`;
    currentDialog = dialog;
    document.body.append(dialog);
    dialog.showModal();

    const select = s => dialog.querySelector(s);
    const sheet = select('.papa-map-sheet'), handle = select('.papa-map-handle');
    const status = select('.papa-map-status'), heading = select('h2');
    const finding = select('.papa-finding-pill'), etaEl = select('.papa-eta-big');
    const riderCard = select('.papa-rider-card'), riderName = select('.papa-rider-name');
    const riderMeta = select('.papa-rider-meta'), riderCall = select('.papa-rider-call');
    const arrived = select('.papa-arrived-card');
    const pin = select('.papa-map-pin'), save = select('.papa-map-save'), cancel = select('.papa-map-cancel');
    const guide = select('.papa-map-guide'), center = select('.papa-map-center');
    const useCenter = select('.papa-map-use-center'), crosshair = select('.papa-map-crosshair');
    select('.papa-from b').textContent = order?.store_name || 'Papalita store';
    select('.papa-to b').textContent = order?.address_label || 'Your drop-off';
    select('.papa-to span').textContent = typeof order?.delivery_address === 'string' ? order.delivery_address : '';
    const clock = date => date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    // Only times of status changes seen while this screen is open; no invented history.
    const seenAt = {};
    let lastIndex = null;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let L, map, rider, home, storeMarker, line, frame, timer, expiry, resize;
    let busy = false, editing = false, draft, snapshot, fitted = false;
    let errorMessage = '', tilesUnavailable = false, loadingMap = true, mapError = '';

    const alive = () => dialog.open && isCurrent();
    const destination = () => draft || point(snapshot?.drop_lat, snapshot?.drop_lng);
    const storePos = () => point(snapshot?.store_lat ?? order?.store_lat, snapshot?.store_lng ?? order?.store_lng);
    const gps = () => document.hidden ? null : point(snapshot?.rider_lat, snapshot?.rider_lng);

    handle.onclick = () => sheet.classList.toggle('is-collapsed');
    dialog.querySelectorAll('.papa-star').forEach(btn => {
      btn.onclick = () => {
        const n = Number(btn.dataset.star);
        dialog.querySelectorAll('.papa-star').forEach(b => {
          b.classList.toggle('is-on', Number(b.dataset.star) <= n);
        });
      };
    });
    select('.papa-home-btn').onclick = () => {
      dialog.close();
      if (window.location.hash !== '#/' && window.location.hash !== '') window.location.hash = '#/';
    };

    function clearGPS() {
      if (snapshot) snapshot = { ...snapshot, rider_lat: null, rider_lng: null };
      paint(); describe();
    }

    function fit() {
      const points = [destination(), gps(), storePos()].filter(Boolean);
      if (points.length === 1) map.setView(points[0], 16);
      if (points.length >= 2) map.fitBounds(points, { paddingTopLeft: [48, 86], paddingBottomRight: [48, 60], maxZoom: 16, animate: !reduced.matches });
    }

    function paint() {
      if (!map) return;
      const target = destination(), position = gps(), shop = storePos();
      if (shop && !storeMarker) {
        storeMarker = L.marker(shop, {
          icon: L.divIcon({ html: storeIcon, className: 'papa-map-marker', iconSize: [32, 40], iconAnchor: [16, 39] }),
          title: 'Store'
        }).addTo(map);
      }
      if (target) {
        if (!home) home = L.marker(target, {
          icon: L.divIcon({ html: redPinIcon + '<span class="papa-map-pin-label">Drop-off</span>', className: 'papa-map-marker', iconSize: [34, 44], iconAnchor: [17, 43] }),
          title: 'Drop-off'
        }).addTo(map);
        else home.setLatLng(target);
      } else if (home) { home.remove(); home = null; }

      cancelAnimationFrame(frame);
      if (position) {
        if (!rider) rider = L.marker(position, {
          icon: L.divIcon({ html: riderIcon, className: 'papa-map-marker', iconSize: [60, 60], iconAnchor: [30, 48] }),
          title: 'Assigned rider', zIndexOffset: 500
        }).addTo(map);
        else if (reduced.matches) rider.setLatLng(position);
        else {
          const from = rider.getLatLng(), start = performance.now();
          if (from.lat !== position[0] || from.lng !== position[1]) {
            const move = now => {
              const f = Math.min(1, (now - start) / 650);
              rider.setLatLng([from.lat + (position[0] - from.lat) * f, from.lng + (position[1] - from.lng) * f]);
              if (line && target) line.setLatLngs([rider.getLatLng(), target]);
              if (f < 1) frame = requestAnimationFrame(move);
            };
            frame = requestAnimationFrame(move);
          }
        }
      } else if (rider) { rider.remove(); rider = null; }

      if (target && position) {
        const endpoints = [rider.getLatLng(), target];
        if (!line) line = L.polyline(endpoints, { color: '#087f32', weight: 4, dashArray: '7 8', interactive: false }).addTo(map);
        else line.setLatLngs(endpoints);
      } else if (line) { line.remove(); line = null; }
      guide.hidden = !(target && position);
      center.hidden = !(target || position);
      if (!fitted && (target || position)) { fit(); fitted = true; }
    }

    function describe() {
      const phase = snapshot?.status || order?.status;
      const complete = ['completed', 'delivered', 'refunded'].includes(phase);
      const title = phase ? window.PapalitaOrderStatus?.copy({ status: phase, fulfillment: 'delivery' })[0] : null;
      heading.textContent = title || 'Delivery tracking';
      const idx = stepIndex(phase);
      dialog.querySelectorAll('.papa-step').forEach(el => {
        const i = Number(el.dataset.step);
        el.classList.toggle('is-done', idx >= 0 && i < idx);
        el.classList.toggle('is-active', idx >= 0 && i === idx);
      });
      if (snapshot?.status && idx >= 0) {
        if (lastIndex !== null && idx > lastIndex) seenAt[idx] = clock(new Date());
        lastIndex = idx;
      }
      select('.papa-timeline-card').hidden = phase === 'cancelled';
      dialog.querySelectorAll('.papa-timeline li').forEach(el => {
        const i = Number(el.dataset.line);
        el.classList.toggle('is-done', idx >= 0 && (i < idx || (complete && i === idx)));
        el.classList.toggle('is-active', !complete && i === idx);
        el.querySelector('time').textContent = seenAt[i] || '';
      });
      finding.hidden = !(active.has(phase) && snapshot && !snapshot.assigned && !gps() && !editing);
      const eta = snapshot?.eta_minutes;
      if (Number.isFinite(eta) && eta > 0 && !complete) {
        const minutes = Math.round(eta) || 1;
        etaEl.innerHTML = `<b>${minutes}</b> min<small>Arriving ${clock(new Date(Date.now() + minutes * 60000))}</small>`;
        etaEl.hidden = false;
      } else { etaEl.hidden = true; }

      const hasRider = !!(snapshot?.rider_name || snapshot?.assigned);
      riderCard.hidden = !hasRider || editing || complete || phase === 'cancelled';
      if (hasRider) {
        riderName.textContent = snapshot.rider_name || 'Papalita Rider';
        const metaParts = [];
        if (snapshot.rider_vehicle) metaParts.push(snapshot.rider_vehicle);
        if (snapshot.rider_plate) metaParts.push(snapshot.rider_plate);
        if (snapshot.rider_rating) metaParts.push(`★ ${snapshot.rider_rating}`);
        riderMeta.textContent = metaParts.join(' · ') || 'On the way with your order';
        if (snapshot.rider_phone) {
          riderCall.href = 'tel:' + String(snapshot.rider_phone).replace(/[^\d+]/g, '');
          riderCall.hidden = false;
        } else riderCall.hidden = true;
      }

      arrived.hidden = !['completed', 'delivered'].includes(phase);
      const message = mapError || errorMessage || (loadingMap ? 'Loading delivery map…' : editing
        ? (draft ? 'Check that the pin matches your delivery address.' : 'Tap your drop-off or move the map and choose its center.')
        : gps() ? 'Your rider is on the way.'
        : phase === 'out_for_delivery' ? (snapshot?.assigned ? 'Waiting for a recent rider GPS update.' : 'Waiting for Papalita to assign a rider.')
        : complete || phase === 'cancelled' ? 'Live location sharing has ended.'
        : 'Rider location appears when delivery starts and the rider shares GPS.');
      const copy = message + (tilesUnavailable ? ' Map tiles may be unavailable.' : '');
      if (status.textContent !== copy) status.textContent = copy;
      pin.hidden = !map || editing || !active.has(phase) || !!order.deliveryPricing;
      pin.textContent = destination() ? 'Change drop-off pin' : 'Set drop-off pin';
      useCenter.hidden = crosshair.hidden = !editing;
      useCenter.disabled = busy;
      save.hidden = !editing; save.disabled = !draft || busy; cancel.hidden = !editing;
    }

    async function sync(write) {
      if (!alive() || busy) return;
      busy = true; describe();
      const started = performance.now();
      try {
        const args = { p_order_id: order.id };
        if (write) [args.p_drop_lat, args.p_drop_lng] = write;
        const { data, error } = await db.rpc('papalita_tracking_customer', args);
        if (!alive()) return;
        if (error?.code === 'PGRST202') throw Error('Live delivery setup is required. Contact Papalita support.');
        if (error?.code === '42501') throw Error('This delivery map is unavailable for your account.');
        if (error || !data?.status) throw Error(write ? 'Could not save the drop-off pin. Try again.' : 'Tracking is unavailable. Retrying…');
        clearTimeout(expiry);
        const lifetime = Math.min(60000, Number(data.fresh_for_ms) || 0) - (performance.now() - started);
        snapshot = lifetime > 0 ? data : { ...data, rider_lat: null, rider_lng: null };
        if (gps()) expiry = setTimeout(clearGPS, lifetime);
        errorMessage = '';
        if (write || !active.has(data.status)) { editing = false; draft = null; }
      } catch (error) {
        if (!alive()) return;
        if (!write && snapshot) snapshot = { ...snapshot, rider_lat: null, rider_lng: null };
        errorMessage = error.message;
      } finally {
        busy = false;
        if (alive()) { paint(); describe(); }
      }
    }

    select('.papa-map-back').onclick = () => dialog.close();
    center.onclick = fit;
    pin.onclick = () => { editing = true; errorMessage = ''; describe(); useCenter.focus(); };
    function choosePoint(coords) {
      if (!editing || busy) return;
      draft = point(coords.lat, coords.lng);
      paint(); describe();
    }
    useCenter.onclick = () => choosePoint(map.getCenter());
    cancel.onclick = () => { editing = false; draft = null; errorMessage = ''; paint(); describe(); };
    save.onclick = () => { if (draft) void sync(draft); };
    const leave = () => { if (!isCurrent() && dialog.open) dialog.close(); };
    const resume = () => { if (document.hidden) clearGPS(); else if (alive()) void sync(); };
    window.addEventListener('hashchange', leave);
    document.addEventListener('visibilitychange', resume);
    dialog.addEventListener('close', () => {
      clearInterval(timer); clearTimeout(expiry); cancelAnimationFrame(frame); resize?.disconnect(); map?.remove();
      window.removeEventListener('hashchange', leave);
      document.removeEventListener('visibilitychange', resume);
      dialog.remove(); currentDialog = null;
      if (previous?.isConnected) previous.focus();
    }, { once: true });

    void sync();
    timer = setInterval(() => { leave(); if (!document.hidden) void sync(); }, 5000);
    leaflet().then(leafletApi => {
      if (!alive()) { leave(); return; }
      L = leafletApi;
      map = L.map(select('.papa-live-map'), { zoomControl: false, zoomSnap: .5 }).setView([9.4671, 125.5744], 14);
      resize = new ResizeObserver(() => map.invalidateSize({ pan: false }));
      resize.observe(select('.papa-map-stage'));
      L.control.zoom({ position: 'topright' }).addTo(map);
      const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19, attribution: '&copy; OpenStreetMap'
      });
      tiles.on('tileerror', () => { tilesUnavailable = true; describe(); }).on('load', () => { tilesUnavailable = false; describe(); });
      tiles.addTo(map);
      map.on('click', event => choosePoint(event.latlng));
      loadingMap = false; paint(); describe();
    }).catch(error => { if (alive()) { mapError = error.message; describe(); } });
  }

  function pickPin(start) {
    if (!valid(start?.[1], start?.[0])) return Promise.reject(Error('Delivery map is not configured.'));
    return new Promise(resolve => {
      const dialog = document.createElement('dialog');
      dialog.className = 'papa-live-map-dialog';
      dialog.setAttribute('aria-label', 'Set delivery pin');
      dialog.innerHTML = `
        <div class="papa-map-stage">
          <div class="papa-live-map" aria-label="Delivery address map"></div>
          <span class="papa-pick-pin" aria-hidden="true">${redPinIcon}</span>
        </div>
        <div class="papa-map-topbar">
          <button class="papa-map-back-fab papa-map-back" type="button" autofocus aria-label="Back to checkout">&lsaquo;</button>
          <form class="papa-map-search-wrap" role="search">
            <input class="papa-map-search-input" type="search" placeholder="Search for an address or place" aria-label="Search address">
            <button class="papa-map-search-btn" type="submit">Go</button>
          </form>
        </div>
        <div class="papa-map-sheet">
          <div class="papa-map-handle"></div>
          <h2>Set your delivery pin</h2>
          <p class="papa-map-status" role="status">Loading the map&hellip;</p>
          <button class="papa-map-confirm-btn" type="button" data-use-pin disabled>Confirm location</button>
        </div>`;
      document.body.append(dialog);
      dialog.showModal();
      const status = dialog.querySelector('.papa-map-status');
      const confirm = dialog.querySelector('[data-use-pin]');
      const searchForm = dialog.querySelector('.papa-map-search-wrap');
      const searchInput = dialog.querySelector('.papa-map-search-input');
      let map, selected, tilesReady = false;
      const leave = () => dialog.close();
      window.addEventListener('hashchange', leave);
      dialog.querySelector('.papa-map-back').onclick = leave;
      confirm.onclick = () => {
        if (!map || !tilesReady) return;
        const { lat, lng } = map.getCenter();
        selected = [lng, lat];
        dialog.close();
      };
      searchForm.onsubmit = async (e) => {
        e.preventDefault();
        const q = searchInput.value.trim();
        if (!q || !map) return;
        status.textContent = 'Searching address…';
        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q + ', Philippines')}`);
          const data = await res.json();
          if (data && data[0]) {
            const lat = parseFloat(data[0].lat), lon = parseFloat(data[0].lon);
            map.setView([lat, lon], 17);
            status.textContent = data[0].display_name || 'Move the map to fine-tune the red pin.';
          } else {
            status.textContent = 'Address not found. Move the map manually to set the pin.';
          }
        } catch {
          status.textContent = 'Search unavailable right now. Move the map manually.';
        }
      };
      dialog.addEventListener('close', () => {
        window.removeEventListener('hashchange', leave);
        map?.remove();
        dialog.remove();
        resolve(selected);
      }, { once: true });
      leaflet().then(L => {
        if (!dialog.open) return;
        map = L.map(dialog.querySelector('.papa-live-map'), { zoomControl: false }).setView([start[1], start[0]], 17);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19, attribution: '&copy; OpenStreetMap'
        }).on('load', () => {
          if (tilesReady) return;
          tilesReady = true;
          status.textContent = 'Move the map until the red pin is on your delivery address.';
          confirm.disabled = false;
        }).on('tileerror', () => {
          if (!tilesReady) status.textContent = 'Map tiles could not load. Try again or use your phone location.';
        }).addTo(map);
      }).catch(error => { if (dialog.open) status.textContent = error.message; });
    });
  }

  window.PapalitaLiveMap = { open, pickPin, close: () => { if (currentDialog?.open) currentDialog.close(); } };
})();
