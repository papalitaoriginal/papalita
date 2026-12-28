/* =====================================================================
   PAPALITA LIVE DELIVERY MAP — MapLibre GL JS (ZERO Leaflet, ZERO API Key)
   Foodpanda-style Light <-> Dark 3D Vector Navigation Map
   Drop-in replacement for js/live-delivery-map.js
   API matched to Papalita app.js:
     window.PapalitaLiveMap.open(order, db, isActiveFn)
     window.PapalitaLiveMap.close()
     window.PapalitaLiveMap.pickPin(startLngLat) -> Promise<[lng, lat] | null>
     window.PapalitaLiveMap.staticUrl(lat, lng, zoom, width, height)
   ===================================================================== */
(function () {
  'use strict';

  var MAPLIBRE_JS = 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js';
  var MAPLIBRE_CSS = 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css';

  // Free CORS-enabled WebGL vector styles (no API key needed)
  var STYLE_LIGHT = 'https://tiles.openfreemap.org/styles/liberty';
  var STYLE_DARK = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';
  var STYLE_DARK_FALLBACK = 'https://tiles.openfreemap.org/styles/fiord';

  var DEFAULT_CENTER = [125.5744, 9.4671]; // Poblacion, Alegria, Surigao del Norte [lng, lat]
  var RIDER_PITCH = 46;
  var RIDER_BEARING = -14;

  // Verified coordinates (PhilAtlas) for all 12 official barangays of Alegria, Surigao del Norte
  var ALEGRIA_BARANGAYS = [
    { name: 'Alipao', aliases: ['alipao'], lat: 9.4965, lng: 125.5807 },
    { name: 'Anahaw', aliases: ['anahaw'], lat: 9.4708, lng: 125.5757 },
    { name: 'Budlingin', aliases: ['budlingin'], lat: 9.4827, lng: 125.6139 },
    { name: 'Camp Eduard', aliases: ['camp eduard', 'camp edward', 'geotina'], lat: 9.4548, lng: 125.6121 },
    { name: 'Ferlda', aliases: ['ferlda'], lat: 9.4511, lng: 125.6525 },
    { name: 'Gamuton', aliases: ['gamuton'], lat: 9.4630, lng: 125.5746 },
    { name: 'Julio Ouano', aliases: ['julio ouano', 'don julio ouano'], lat: 9.4668, lng: 125.5785 },
    { name: 'Ombong', aliases: ['ombong'], lat: 9.4600, lng: 125.5960 },
    { name: 'Poblacion', aliases: ['poblacion', 'town proper'], lat: 9.4671, lng: 125.5744 },
    { name: 'Pongtud', aliases: ['pongtud'], lat: 9.5246, lng: 125.5791 },
    { name: 'San Juan', aliases: ['san juan'], lat: 9.5025, lng: 125.5786 },
    { name: 'San Pedro', aliases: ['san pedro'], lat: 9.4798, lng: 125.5789 }
  ];

  function findBarangayCoords(text) {
    var hay = String(text || '').toLowerCase();
    if (!hay) return null;
    for (var i = 0; i < ALEGRIA_BARANGAYS.length; i++) {
      var b = ALEGRIA_BARANGAYS[i];
      for (var j = 0; j < b.aliases.length; j++) {
        if (hay.indexOf(b.aliases[j]) !== -1) return b;
      }
    }
    return null;
  }

  var SVG = {
    back: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    center: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>',
    gps: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>',
    nav: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>',
    sun: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>',
    moon: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>',
    store: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M2 7h20"/></svg>',
    home: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
    bike: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/></svg>',
    pin: '<svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor"><path d="M12 2C7.8 2 4.5 5.2 4.5 9.2c0 5.4 6.5 11.7 6.8 12 .4.4 1 .4 1.4 0 .3-.3 6.8-6.6 6.8-12C19.5 5.2 16.2 2 12 2zm0 10a2.8 2.8 0 1 1 0-5.6 2.8 2.8 0 0 1 0 5.6z"/></svg>'
  };

  var libPromise = null;
  var activeDialog = null;
  var activeMap = null;
  var pollTimer = null;
  var styleFallbackUsed = false;
  var themeObserver = null;

  function isAppDark() {
    return document.documentElement.classList.contains('dark');
  }

  function validCoord(lat, lng) {
    return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  }

  function normalizeLngLat(value) {
    if (!value) return null;
    if (Array.isArray(value) && value.length >= 2) {
      var a = Number(value[0]);
      var b = Number(value[1]);
      if (!validCoord(b, a)) return null;
      return [a, b];
    }
    if (typeof value === 'object') {
      var lat = Number(value.lat ?? value.latitude);
      var lng = Number(value.lng ?? value.lon ?? value.longitude);
      if (validCoord(lat, lng)) return [lng, lat];
    }
    return null;
  }

  function loadMapLibre() {
    if (window.maplibregl) return Promise.resolve(window.maplibregl);
    if (libPromise) return libPromise;
    libPromise = new Promise(function (resolve, reject) {
      if (!document.querySelector('link[data-pp-maplibre]')) {
        var link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = MAPLIBRE_CSS;
        link.setAttribute('data-pp-maplibre', '1');
        document.head.appendChild(link);
      }
      injectStyles();
      var existing = document.querySelector('script[data-pp-maplibre]');
      if (existing) {
        existing.addEventListener('load', function () { resolve(window.maplibregl); });
        existing.addEventListener('error', reject);
        return;
      }
      var script = document.createElement('script');
      script.src = MAPLIBRE_JS;
      script.async = true;
      script.setAttribute('data-pp-maplibre', '1');
      script.onload = function () {
        if (window.maplibregl) resolve(window.maplibregl);
        else reject(new Error('MapLibre failed to initialize.'));
      };
      script.onerror = function () { reject(new Error('Could not load vector map engine.')); };
      document.head.appendChild(script);
    });
    return libPromise;
  }

  function injectStyles() {
    if (document.getElementById('pp-maplibre-ui-css')) return;
    var css = document.createElement('style');
    css.id = 'pp-maplibre-ui-css';
    css.textContent = [
      '.papa-live-map-dialog{position:fixed;inset:0;width:100%;height:100%;height:100dvh;max-width:none;max-height:100dvh;margin:0;padding:0;border:0;overflow:hidden;z-index:200;background:#e7f1ea;color:#0d2116;font-family:inherit;}',
      '.papa-live-map-dialog.is-dark{background:#09140d;color:#eef6f0;}',
      '.papa-live-map-dialog[open]{display:block;}',
      '.papa-live-map-dialog::backdrop{background:rgba(5,14,9,0.55);backdrop-filter:blur(8px);}',
      '.papa-ml-wrap{position:absolute;inset:0;}',
      '.papa-ml-map{position:absolute;inset:0;transition:opacity .28s ease;}',
      '.papa-ml-map.is-switching{opacity:.52;}',
      '.papa-ml-top{position:absolute;top:calc(12px + env(safe-area-inset-top,0px));left:12px;right:12px;z-index:12;display:flex;align-items:center;justify-content:space-between;gap:10px;pointer-events:none;}',
      '.papa-ml-top>*{pointer-events:auto;}',
      '.papa-ml-fab{min-width:42px;height:42px;padding:0 12px;border-radius:9999px;display:inline-flex;align-items:center;justify-content:center;gap:6px;font-size:12px;font-weight:800;border:1px solid rgba(255,255,255,0.65);background:rgba(255,255,255,0.72);color:#0d2116;box-shadow:0 8px 24px -10px rgba(6,38,18,0.42),inset 0 1px 0 rgba(255,255,255,0.85);backdrop-filter:blur(22px) saturate(185%);-webkit-backdrop-filter:blur(22px) saturate(185%);cursor:pointer;}',
      '.papa-live-map-dialog.is-dark .papa-ml-fab{border-color:rgba(255,255,255,0.18);background:rgba(12,28,19,0.72);color:#eef6f0;box-shadow:0 10px 26px -10px rgba(0,0,0,0.6),inset 0 1px 0 rgba(255,255,255,0.12);}',
      '.papa-ml-pill{max-width:56vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:9px 14px;border-radius:9999px;font-size:12px;font-weight:800;border:1px solid rgba(255,255,255,0.68);background:rgba(255,255,255,0.74);color:#0d2116;box-shadow:0 8px 24px -10px rgba(6,38,18,0.35);backdrop-filter:blur(22px) saturate(185%);-webkit-backdrop-filter:blur(22px) saturate(185%);}',
      '.papa-live-map-dialog.is-dark .papa-ml-pill{border-color:rgba(255,255,255,0.18);background:rgba(12,28,19,0.74);color:#eef6f0;}',
      '.papa-ml-side{position:absolute;right:12px;bottom:calc(182px + env(safe-area-inset-bottom,0px));z-index:12;display:flex;flex-direction:column;gap:8px;}',
      '.papa-ml-side.is-picker{bottom:calc(148px + env(safe-area-inset-bottom,0px));}',
      '.papa-ml-sheet{position:absolute;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:12;border-radius:24px;padding:16px;border:1px solid rgba(255,255,255,0.72);background:rgba(255,255,255,0.76);color:#0d2116;box-shadow:0 18px 42px -18px rgba(6,38,18,0.45),inset 0 1px 0 rgba(255,255,255,0.9);backdrop-filter:blur(26px) saturate(190%);-webkit-backdrop-filter:blur(26px) saturate(190%);}',
      '.papa-live-map-dialog.is-dark .papa-ml-sheet{border-color:rgba(255,255,255,0.16);background:rgba(13,29,20,0.78);color:#eef6f0;box-shadow:0 20px 46px -18px rgba(0,0,0,0.65),inset 0 1px 0 rgba(255,255,255,0.12);}',
      '.papa-ml-row{display:flex;align-items:center;justify-content:space-between;gap:12px;}',
      '.papa-ml-badge{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:9999px;font-size:11px;font-weight:800;background:rgba(8,127,50,0.12);color:#087f32;}',
      '.papa-live-map-dialog.is-dark .papa-ml-badge{background:rgba(34,229,107,0.16);color:#4ef08a;}',
      '.papa-ml-dot{width:8px;height:8px;border-radius:9999px;background:currentColor;box-shadow:0 0 0 4px rgba(8,127,50,0.18);}',
      '.papa-ml-title{margin:8px 0 3px;font-size:18px;font-weight:800;line-height:1.2;}',
      '.papa-ml-sub{margin:0;font-size:12.5px;opacity:.76;line-height:1.35;}',
      '.papa-ml-eta{flex-shrink:0;text-align:right;padding:7px 12px;border-radius:14px;background:rgba(8,127,50,0.1);color:#087f32;font-size:11px;font-weight:700;}',
      '.papa-ml-eta b{display:block;font-size:17px;line-height:1.1;font-variant-numeric:tabular-nums;}',
      '.papa-live-map-dialog.is-dark .papa-ml-eta{background:rgba(34,229,107,0.14);color:#4ef08a;}',
      '.papa-ml-steps{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:12px;}',
      '.papa-ml-step{height:5px;border-radius:9999px;background:rgba(16,42,26,0.14);}',
      '.papa-live-map-dialog.is-dark .papa-ml-step{background:rgba(255,255,255,0.16);}',
      '.papa-ml-step.on{background:#087f32;}',
      '.papa-live-map-dialog.is-dark .papa-ml-step.on{background:#22e56b;}',
      '.papa-ml-btn{margin-top:12px;width:100%;min-height:46px;border-radius:9999px;border:0;display:inline-flex;align-items:center;justify-content:center;gap:8px;text-decoration:none;background:linear-gradient(135deg,#087f32,#0ba342);color:#ffffff;font-size:14px;font-weight:800;box-shadow:0 10px 24px -10px rgba(8,127,50,0.6);cursor:pointer;}',
      '.papa-live-map-dialog.is-dark .papa-ml-btn{background:linear-gradient(135deg,#22e56b,#14b854);color:#041a0c;}',
      '.papa-ml-btn-ghost{margin-top:8px;width:100%;min-height:42px;border-radius:9999px;border:1px solid rgba(16,42,26,0.16);background:rgba(255,255,255,0.6);color:#0d2116;font-size:13px;font-weight:700;cursor:pointer;}',
      '.papa-live-map-dialog.is-dark .papa-ml-btn-ghost{border-color:rgba(255,255,255,0.18);background:rgba(255,255,255,0.08);color:#eef6f0;}',
      '.papa-ml-pin{position:relative;display:flex;align-items:center;justify-content:center;border-radius:9999px;border:3px solid #fff;box-shadow:0 10px 24px rgba(0,0,0,0.38);}',
      '.papa-ml-pulse{position:absolute;inset:-9px;border-radius:9999px;border:2px solid #087f32;background:rgba(8,127,50,0.2);animation:papaMlPulse 1.9s ease-out infinite;pointer-events:none;}',
      '.papa-live-map-dialog.is-dark .papa-ml-pulse{border-color:#22e56b;background:rgba(34,229,107,0.22);}',
      '@keyframes papaMlPulse{0%{transform:scale(.68);opacity:.95;}100%{transform:scale(1.65);opacity:0;}}',
      '.papa-ml-crosshair{position:absolute;top:50%;left:50%;z-index:10;transform:translate(-50%,-92%);color:#087f32;filter:drop-shadow(0 8px 14px rgba(0,0,0,0.4));pointer-events:none;}',
      '.papa-live-map-dialog.is-dark .papa-ml-crosshair{color:#22e56b;}',
      '.papa-ml-crosshair::after{content:"";position:absolute;left:50%;bottom:-3px;width:10px;height:4px;transform:translateX(-50%);border-radius:9999px;background:rgba(0,0,0,0.35);}',
      '.papa-ml-map .maplibregl-ctrl-attrib{font-size:10px!important;background:rgba(255,255,255,0.65)!important;border-top-left-radius:8px;}',
      '.papa-live-map-dialog.is-dark .papa-ml-map .maplibregl-ctrl-attrib{background:rgba(9,20,13,0.65)!important;color:#c7ddd0!important;}',
      '.papa-live-map-dialog.is-dark .papa-ml-map .maplibregl-ctrl-attrib a{color:#c7ddd0!important;}'
    ].join('\n');
    document.head.appendChild(css);
  }

  function makePin(bg, fg, border, svg, size, pulse) {
    var wrap = document.createElement('div');
    wrap.style.cssText = 'position:relative;width:' + size + 'px;height:' + size + 'px;display:flex;align-items:center;justify-content:center;';
    if (pulse) {
      var ring = document.createElement('span');
      ring.className = 'papa-ml-pulse';
      wrap.appendChild(ring);
    }
    var dot = document.createElement('div');
    dot.className = 'papa-ml-pin';
    dot.style.cssText += 'width:' + size + 'px;height:' + size + 'px;background:' + bg + ';color:' + fg + ';border-color:' + border + ';z-index:2;';
    dot.innerHTML = svg;
    wrap.appendChild(dot);
    return wrap;
  }

  function haversineKm(a, b) {
    var toRad = Math.PI / 180;
    var dLat = (b[1] - a[1]) * toRad;
    var dLng = (b[0] - a[0]) * toRad;
    var s = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(a[1] * toRad) * Math.cos(b[1] * toRad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 6371 * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
  }

  function fetchRoute(from, to) {
    var url = 'https://router.project-osrm.org/route/v1/driving/' +
      from[0] + ',' + from[1] + ';' + to[0] + ',' + to[1] +
      '?overview=full&geometries=geojson';
    return fetch(url)
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        var route = data && data.routes && data.routes[0];
        if (!route || !route.geometry || !route.geometry.coordinates) return null;
        return {
          coords: route.geometry.coordinates,
          km: route.distance ? route.distance / 1000 : haversineKm(from, to),
          minutes: route.duration ? Math.max(3, Math.round(route.duration / 60)) : null
        };
      })
      .catch(function () { return null; });
  }

  function applyRouteLayers(map, coords, dark) {
    var accent = dark ? '#22e56b' : '#087f32';
    var glow = dark ? 'rgba(34,229,107,0.34)' : 'rgba(8,127,50,0.24)';
    var geo = {
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: coords }
    };
    var src = map.getSource('pp-live-route');
    if (src) {
      src.setData(geo);
    } else {
      map.addSource('pp-live-route', { type: 'geojson', data: geo });
      map.addLayer({
        id: 'pp-live-route-glow',
        type: 'line',
        source: 'pp-live-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': glow, 'line-width': 14, 'line-blur': 4 }
      });
      map.addLayer({
        id: 'pp-live-route-line',
        type: 'line',
        source: 'pp-live-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': accent, 'line-width': 6 }
      });
    }
    if (map.getLayer('pp-live-route-glow')) map.setPaintProperty('pp-live-route-glow', 'line-color', glow);
    if (map.getLayer('pp-live-route-line')) map.setPaintProperty('pp-live-route-line', 'line-color', accent);
  }

  function close() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    if (themeObserver) { themeObserver.disconnect(); themeObserver = null; }
    if (activeMap) {
      try { activeMap.remove(); } catch (e) {}
      activeMap = null;
    }
    if (activeDialog) {
      try { if (activeDialog.open) activeDialog.close(); } catch (e) {}
      activeDialog.remove();
      activeDialog = null;
    }
  }

  function createDialog(dark) {
    close();
    injectStyles();
    var dialog = document.createElement('dialog');
    dialog.className = 'papa-live-map-dialog' + (dark ? ' is-dark' : '');
    dialog.setAttribute('aria-label', 'Papalita live delivery map');
    dialog.innerHTML = '<div class="papa-ml-wrap"><div class="papa-ml-map"></div></div>';
    document.body.appendChild(dialog);
    activeDialog = dialog;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    return dialog;
  }

  function getStyleUrl(dark) {
    if (!dark) return STYLE_LIGHT;
    return styleFallbackUsed ? STYLE_DARK_FALLBACK : STYLE_DARK;
  }

  function extractOrderPoint(order, keys) {
    if (!order) return null;
    for (var i = 0; i < keys.length; i++) {
      var val = order[keys[i]];
      var pt = normalizeLngLat(val);
      if (pt) return pt;
    }
    return null;
  }

  function statusMeta(raw) {
    var s = String(raw || '').toLowerCase();
    if (s.indexOf('deliver') !== -1 || s.indexOf('complet') !== -1) return { step: 4, label: 'Delivered', title: 'Your order has arrived' };
    if (s.indexOf('way') !== -1 || s.indexOf('transit') !== -1 || s.indexOf('pick') !== -1 || s.indexOf('out') !== -1) return { step: 3, label: 'On the way', title: 'Rider is heading to you' };
    if (s.indexOf('prep') !== -1 || s.indexOf('cook') !== -1 || s.indexOf('ready') !== -1) return { step: 2, label: 'Preparing', title: 'Store is preparing your order' };
    return { step: 1, label: 'Confirmed', title: 'Order confirmed' };
  }

  async function open(order, db, isActiveFn) {
    var dark = isAppDark();
    var is3D = true;
    var dialog = createDialog(dark);
    var mapEl = dialog.querySelector('.papa-ml-map');

    var top = document.createElement('div');
    top.className = 'papa-ml-top';
    top.innerHTML =
      '<button type="button" class="papa-ml-fab" data-ml="close" aria-label="Back">' + SVG.back + '</button>' +
      '<div class="papa-ml-pill">' + escapeHtml(order && order.store_name ? order.store_name : 'Live Delivery Map') + '</div>' +
      '<button type="button" class="papa-ml-fab" data-ml="theme" aria-label="Toggle map light or dark mode">' + (dark ? SVG.sun + '<span>Light</span>' : SVG.moon + '<span>Dark</span>') + '</button>';
    dialog.appendChild(top);

    var side = document.createElement('div');
    side.className = 'papa-ml-side';
    side.innerHTML =
      '<button type="button" class="papa-ml-fab" data-ml="tilt" aria-label="Toggle 2D or 3D view">3D</button>' +
      '<button type="button" class="papa-ml-fab" data-ml="center" aria-label="Recenter map">' + SVG.center + '</button>';
    dialog.appendChild(side);

    var meta = statusMeta(order && order.status);
    var sheet = document.createElement('div');
    sheet.className = 'papa-ml-sheet';
    sheet.innerHTML =
      '<div class="papa-ml-row">' +
        '<div>' +
          '<span class="papa-ml-badge"><span class="papa-ml-dot"></span><span data-ml="badge">' + meta.label + '</span></span>' +
          '<h2 class="papa-ml-title" data-ml="title">' + meta.title + '</h2>' +
          '<p class="papa-ml-sub" data-ml="sub">' + escapeHtml(order && order.delivery_address ? order.delivery_address : 'Alegria, Surigao del Norte') + '</p>' +
        '</div>' +
        '<div class="papa-ml-eta" data-ml="eta" hidden><b>--</b>min</div>' +
      '</div>' +
      '<div class="papa-ml-steps">' +
        [1, 2, 3, 4].map(function (i) { return '<span class="papa-ml-step' + (i <= meta.step ? ' on' : '') + '"></span>'; }).join('') +
      '</div>';
    dialog.appendChild(sheet);

    dialog.addEventListener('cancel', function (e) { e.preventDefault(); close(); });
    dialog.querySelector('[data-ml="close"]').addEventListener('click', close);

    var storePt = extractOrderPoint(order, ['store_pin', 'pickup_pin', 'store_location']) ||
      (validCoord(Number(order && order.store_lat), Number(order && order.store_lng)) ? [Number(order.store_lng), Number(order.store_lat)] : null);
    var destPt = extractOrderPoint(order, ['delivery_pin', 'dropoff_pin', 'pin', 'customer_pin']) ||
      (validCoord(Number(order && order.delivery_lat), Number(order && order.delivery_lng)) ? [Number(order.delivery_lng), Number(order.delivery_lat)] : null);
    var riderPt = extractOrderPoint(order, ['rider_pin', 'rider_location']) ||
      (validCoord(Number(order && order.rider_lat), Number(order && order.rider_lng)) ? [Number(order.rider_lng), Number(order.rider_lat)] : null);

    var maplibregl;
    try {
      maplibregl = await loadMapLibre();
    } catch (err) {
      sheet.querySelector('[data-ml="sub"]').textContent = err.message || 'Could not load live vector map.';
      return;
    }
    if (activeDialog !== dialog) return;

    var initialCenter = riderPt || destPt || storePt || DEFAULT_CENTER;
    var map = new maplibregl.Map({
      container: mapEl,
      style: getStyleUrl(dark),
      center: initialCenter,
      zoom: 15.2,
      pitch: RIDER_PITCH,
      bearing: RIDER_BEARING,
      attributionControl: true
    });
    activeMap = map;

    var storeMarker = null;
    var destMarker = null;
    var riderMarker = null;
    var lastRouteCoords = null;

    function syncMarkers() {
      if (storeMarker) { storeMarker.remove(); storeMarker = null; }
      if (destMarker) { destMarker.remove(); destMarker = null; }
      if (riderMarker) { riderMarker.remove(); riderMarker = null; }
      var border = dark ? '#08140d' : '#ffffff';
      var accent = dark ? '#22e56b' : '#087f32';
      var accentInk = dark ? '#041a0c' : '#ffffff';
      if (storePt) {
        storeMarker = new maplibregl.Marker({ element: makePin(accent, accentInk, border, SVG.store, 34, false) }).setLngLat(storePt).addTo(map);
      }
      if (destPt) {
        destMarker = new maplibregl.Marker({ element: makePin(dark ? '#ffffff' : '#102418', dark ? '#08140d' : '#ffffff', border, SVG.home, 34, false) }).setLngLat(destPt).addTo(map);
      }
      if (riderPt) {
        riderMarker = new maplibregl.Marker({ element: makePin(accent, accentInk, border, SVG.bike, 40, true) }).setLngLat(riderPt).addTo(map);
      }
    }

    function fitView() {
      var pts = [storePt, destPt, riderPt].filter(Boolean);
      var pitch = is3D ? RIDER_PITCH : 0;
      var bearing = is3D ? RIDER_BEARING : 0;
      if (pts.length >= 2) {
        var bounds = new maplibregl.LngLatBounds(pts[0], pts[0]);
        pts.forEach(function (p) { bounds.extend(p); });
        map.fitBounds(bounds, {
          padding: { top: 82, bottom: 210, left: 46, right: 46 },
          maxZoom: 16.5,
          pitch: pitch,
          bearing: bearing,
          duration: 600
        });
      } else {
        map.flyTo({ center: pts[0] || DEFAULT_CENTER, zoom: 15.5, pitch: pitch, bearing: bearing, duration: 600 });
      }
    }

    async function refreshRoute() {
      var start = riderPt || storePt;
      if (!start || !destPt) return;
      var res = await fetchRoute(start, destPt);
      if (!res || activeMap !== map) return;
      lastRouteCoords = res.coords;
      if (map.isStyleLoaded()) applyRouteLayers(map, lastRouteCoords, dark);
      var etaEl = sheet.querySelector('[data-ml="eta"]');
      if (etaEl && res.minutes) {
        etaEl.hidden = false;
        etaEl.innerHTML = '<b>' + res.minutes + '</b>min · ' + res.km.toFixed(1) + ' km';
      }
    }

    function applyTheme(nextDark) {
      dark = nextDark;
      dialog.classList.toggle('is-dark', dark);
      var themeBtn = dialog.querySelector('[data-ml="theme"]');
      if (themeBtn) themeBtn.innerHTML = dark ? SVG.sun + '<span>Light</span>' : SVG.moon + '<span>Dark</span>';
      mapEl.classList.add('is-switching');
      map.setStyle(getStyleUrl(dark));
    }

    map.on('style.load', function () {
      mapEl.classList.remove('is-switching');
      syncMarkers();
      if (lastRouteCoords) applyRouteLayers(map, lastRouteCoords, dark);
    });
    map.on('load', function () {
      syncMarkers();
      fitView();
      refreshRoute();
    });
    map.on('error', function () {
      if (dark && !styleFallbackUsed) {
        styleFallbackUsed = true;
        map.setStyle(STYLE_DARK_FALLBACK);
      }
    });

    dialog.querySelector('[data-ml="theme"]').addEventListener('click', function () { applyTheme(!dark); });
    dialog.querySelector('[data-ml="tilt"]').addEventListener('click', function (e) {
      is3D = !is3D;
      e.currentTarget.textContent = is3D ? '3D' : '2D';
      fitView();
    });
    dialog.querySelector('[data-ml="center"]').addEventListener('click', fitView);

    // Poll live order status / rider coordinates safely via Supabase client when available
    if (db && order && order.id) {
      pollTimer = setInterval(async function () {
        if (typeof isActiveFn === 'function' && !isActiveFn()) { close(); return; }
        try {
          var q = await db.from('orders').select('*').eq('id', order.id).maybeSingle();
          if (q && q.data) {
            var m = statusMeta(q.data.status);
            var bEl = sheet.querySelector('[data-ml="badge"]');
            var tEl = sheet.querySelector('[data-ml="title"]');
            if (bEl) bEl.textContent = m.label;
            if (tEl) tEl.textContent = m.title;
            sheet.querySelectorAll('.papa-ml-step').forEach(function (el, idx) { el.classList.toggle('on', idx < m.step); });
            var nextRider = extractOrderPoint(q.data, ['rider_pin', 'rider_location']) ||
              (validCoord(Number(q.data.rider_lat), Number(q.data.rider_lng)) ? [Number(q.data.rider_lng), Number(q.data.rider_lat)] : null);
            if (nextRider) {
              riderPt = nextRider;
              if (riderMarker) riderMarker.setLngLat(riderPt);
              else syncMarkers();
              refreshRoute();
            }
          }
        } catch (e) {}
      }, 6000);
    }
  }

  function pickPin(start, opts) {
    opts = opts || {};
    return new Promise(async function (resolve) {
      var settled = false;
      function done(val) {
        if (settled) return;
        settled = true;
        close();
        resolve(val);
      }

      var brgyMatch = findBarangayCoords(opts.barangay || '');
      var dark = isAppDark();
      var is3D = false;
      var dialog = createDialog(dark);
      var mapEl = dialog.querySelector('.papa-ml-map');

      var crosshair = document.createElement('div');
      crosshair.className = 'papa-ml-crosshair';
      crosshair.innerHTML = SVG.pin;
      dialog.appendChild(crosshair);

      var top = document.createElement('div');
      top.className = 'papa-ml-top';
      top.innerHTML =
        '<button type="button" class="papa-ml-fab" data-ml="cancel" aria-label="Close expanded map">' + SVG.back + '</button>' +
        '<div class="papa-ml-pill">' + escapeHtml(brgyMatch ? 'Delivery pin · ' + brgyMatch.name : 'Move map to pin drop-off') + '</div>' +
        '<button type="button" class="papa-ml-fab" data-ml="theme" aria-label="Toggle map light or dark mode">' + (dark ? SVG.sun + '<span>Light</span>' : SVG.moon + '<span>Dark</span>') + '</button>';
      dialog.appendChild(top);

      var side = document.createElement('div');
      side.className = 'papa-ml-side is-picker';
      side.innerHTML =
        '<button type="button" class="papa-ml-fab" data-ml="gps" title="Use my phone GPS" aria-label="Use my phone GPS">' + SVG.gps + '<span>GPS</span></button>' +
        '<button type="button" class="papa-ml-fab" data-ml="tilt" aria-label="Toggle 2D or 3D">2D</button>';
      dialog.appendChild(side);

      var sheet = document.createElement('div');
      sheet.className = 'papa-ml-sheet';
      sheet.innerHTML =
        '<div class="papa-ml-row"><div><b style="font-size:15px">Pin exact drop-off location</b><p class="papa-ml-sub" data-ml="coords">Centered on ' + escapeHtml(brgyMatch ? brgyMatch.name + ', Alegria' : 'Alegria') + '. Drag map or tap GPS.</p></div></div>' +
        '<button type="button" class="papa-ml-btn" data-ml="confirm">Confirm this location</button>';
      dialog.appendChild(sheet);

      dialog.addEventListener('cancel', function (e) { e.preventDefault(); done(null); });
      dialog.querySelector('[data-ml="cancel"]').addEventListener('click', function () { done(null); });

      var maplibregl;
      try {
        maplibregl = await loadMapLibre();
      } catch (err) {
        done(null);
        return;
      }
      if (activeDialog !== dialog) { done(null); return; }

      var startPt = normalizeLngLat(start) || (brgyMatch ? [brgyMatch.lng, brgyMatch.lat] : DEFAULT_CENTER);
      var map = new maplibregl.Map({
        container: mapEl,
        style: getStyleUrl(dark),
        center: startPt,
        zoom: 16,
        pitch: 0,
        attributionControl: true
      });
      activeMap = map;

      function updateCoordsText() {
        var c = map.getCenter();
        var el = sheet.querySelector('[data-ml="coords"]');
        if (el) el.textContent = c.lat.toFixed(5) + ', ' + c.lng.toFixed(5) + (brgyMatch ? ' · ' + brgyMatch.name : '');
      }
      map.on('move', updateCoordsText);
      map.on('load', updateCoordsText);
      map.on('error', function () {
        if (dark && !styleFallbackUsed) {
          styleFallbackUsed = true;
          map.setStyle(STYLE_DARK_FALLBACK);
        }
      });

      dialog.querySelector('[data-ml="gps"]').addEventListener('click', function () {
        var el = sheet.querySelector('[data-ml="coords"]');
        if (!navigator.geolocation) {
          if (el) el.textContent = 'GPS is not supported on this device.';
          return;
        }
        if (el) el.textContent = 'Finding your phone GPS…';
        navigator.geolocation.getCurrentPosition(
          function (pos) {
            var lat = pos.coords.latitude;
            var lng = pos.coords.longitude;
            map.flyTo({ center: [lng, lat], zoom: 17, duration: 700 });
          },
          function () {
            if (el) el.textContent = 'Could not access GPS. Drag the map manually to pin.';
          },
          { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
        );
      });

      dialog.querySelector('[data-ml="theme"]').addEventListener('click', function (e) {
        dark = !dark;
        dialog.classList.toggle('is-dark', dark);
        e.currentTarget.innerHTML = dark ? SVG.sun + '<span>Light</span>' : SVG.moon + '<span>Dark</span>';
        map.setStyle(getStyleUrl(dark));
      });
      dialog.querySelector('[data-ml="tilt"]').addEventListener('click', function (e) {
        is3D = !is3D;
        e.currentTarget.textContent = is3D ? '3D' : '2D';
        map.easeTo({ pitch: is3D ? 45 : 0, bearing: is3D ? -12 : 0, duration: 500 });
      });
      dialog.querySelector('[data-ml="confirm"]').addEventListener('click', function () {
        var c = map.getCenter();
        done([Number(c.lng.toFixed(6)), Number(c.lat.toFixed(6))]);
      });
    });
  }

  async function openStoreView(opts) {
    opts = opts || {};
    var brgyMatch = findBarangayCoords(opts.barangay || opts.address || '');
    var pt = (validCoord(Number(opts.lat), Number(opts.lng)) ? [Number(opts.lng), Number(opts.lat)] : null) ||
      (brgyMatch ? [brgyMatch.lng, brgyMatch.lat] : DEFAULT_CENTER);
    var storeName = opts.name || 'Store location';
    var storeAddr = opts.address || (brgyMatch ? brgyMatch.name + ', Alegria, Surigao del Norte' : 'Alegria, Surigao del Norte');
    var gmapsUrl = 'https://www.google.com/maps/dir/?api=1&destination=' + pt[1].toFixed(6) + ',' + pt[0].toFixed(6);

    var dark = isAppDark();
    var is3D = true;
    var dialog = createDialog(dark);
    var mapEl = dialog.querySelector('.papa-ml-map');

    var top = document.createElement('div');
    top.className = 'papa-ml-top';
    top.innerHTML =
      '<button type="button" class="papa-ml-fab" data-ml="close" aria-label="Close store map">' + SVG.back + '</button>' +
      '<div class="papa-ml-pill">' + escapeHtml(storeName) + '</div>' +
      '<button type="button" class="papa-ml-fab" data-ml="theme" aria-label="Toggle map light or dark mode">' + (dark ? SVG.sun + '<span>Light</span>' : SVG.moon + '<span>Dark</span>') + '</button>';
    dialog.appendChild(top);

    var side = document.createElement('div');
    side.className = 'papa-ml-side';
    side.innerHTML =
      '<button type="button" class="papa-ml-fab" data-ml="tilt" aria-label="Toggle 2D or 3D">3D</button>' +
      '<button type="button" class="papa-ml-fab" data-ml="center" aria-label="Recenter on store">' + SVG.center + '</button>';
    dialog.appendChild(side);

    var sheet = document.createElement('div');
    sheet.className = 'papa-ml-sheet';
    sheet.innerHTML =
      '<div class="papa-ml-row"><div><span class="papa-ml-badge"><span class="papa-ml-dot"></span><span>Pick-up location</span></span>' +
      '<h2 class="papa-ml-title">' + escapeHtml(storeName) + '</h2>' +
      '<p class="papa-ml-sub">' + escapeHtml(storeAddr) + '</p>' +
      '<p class="papa-ml-sub" style="margin-top:4px;font-variant-numeric:tabular-nums;">' + pt[1].toFixed(5) + ', ' + pt[0].toFixed(5) + '</p></div></div>' +
      '<a class="papa-ml-btn" href="' + gmapsUrl + '" target="_blank" rel="noopener noreferrer">' + SVG.nav + '<span>Get directions (Google Maps)</span></a>' +
      '<button type="button" class="papa-ml-btn-ghost" data-ml="closeBtn">Done viewing</button>';
    dialog.appendChild(sheet);

    dialog.addEventListener('cancel', function (e) { e.preventDefault(); close(); });
    dialog.querySelector('[data-ml="close"]').addEventListener('click', close);
    dialog.querySelector('[data-ml="closeBtn"]').addEventListener('click', close);

    var maplibregl;
    try {
      maplibregl = await loadMapLibre();
    } catch (err) {
      return;
    }
    if (activeDialog !== dialog) return;

    var map = new maplibregl.Map({
      container: mapEl,
      style: getStyleUrl(dark),
      center: pt,
      zoom: 16.4,
      pitch: 42,
      bearing: -12,
      attributionControl: true
    });
    activeMap = map;
    var marker = null;

    function addStorePin() {
      if (marker) { marker.remove(); marker = null; }
      var accent = dark ? '#22e56b' : '#087f32';
      var ink = dark ? '#041a0c' : '#ffffff';
      var border = dark ? '#08140d' : '#ffffff';
      marker = new maplibregl.Marker({ element: makePin(accent, ink, border, SVG.store, 38, true) })
        .setLngLat(pt)
        .addTo(map);
    }

    map.on('load', addStorePin);
    map.on('style.load', addStorePin);
    map.on('error', function () {
      if (dark && !styleFallbackUsed) {
        styleFallbackUsed = true;
        map.setStyle(STYLE_DARK_FALLBACK);
      }
    });

    dialog.querySelector('[data-ml="theme"]').addEventListener('click', function (e) {
      dark = !dark;
      dialog.classList.toggle('is-dark', dark);
      e.currentTarget.innerHTML = dark ? SVG.sun + '<span>Light</span>' : SVG.moon + '<span>Dark</span>';
      map.setStyle(getStyleUrl(dark));
    });
    dialog.querySelector('[data-ml="tilt"]').addEventListener('click', function (e) {
      is3D = !is3D;
      e.currentTarget.textContent = is3D ? '3D' : '2D';
      map.easeTo({ pitch: is3D ? 42 : 0, bearing: is3D ? -12 : 0, duration: 500 });
    });
    dialog.querySelector('[data-ml="center"]').addEventListener('click', function () {
      map.flyTo({ center: pt, zoom: 16.4, pitch: is3D ? 42 : 0, bearing: is3D ? -12 : 0, duration: 550 });
    });
  }

  function staticUrl(lat, lng, zoom) {
    if (!validCoord(Number(lat), Number(lng))) return '';
    var z = Math.max(10, Math.min(18, Math.round(Number(zoom) || 15)));
    var latNum = Number(lat);
    var lngNum = Number(lng);
    var n = Math.pow(2, z);
    var x = Math.floor(((lngNum + 180) / 360) * n);
    var latRad = (latNum * Math.PI) / 180;
    var y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
    var style = isAppDark() ? 'dark_all' : 'rastertiles/voyager';
    return 'https://a.basemaps.cartocdn.com/' + style + '/' + z + '/' + x + '/' + y + '.png';
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }

  function mountMiniMap(hostEl, opts) {
    if (!hostEl) return null;
    opts = opts || {};
    var mode = opts.mode === 'pickup' ? 'pickup' : 'delivery';
    var brgyFallback = findBarangayCoords(opts.barangay || '');
    var pt = normalizeLngLat(opts.center) ||
      (validCoord(Number(opts.lat), Number(opts.lng)) ? [Number(opts.lng), Number(opts.lat)] : null) ||
      (brgyFallback ? [brgyFallback.lng, brgyFallback.lat] : null) ||
      DEFAULT_CENTER;
    var zoom = Number(opts.zoom) || (mode === 'pickup' ? 16 : 15);
    var interactive = Boolean(opts.interactive);
    var dark = isAppDark();
    var destroyed = false;
    var miniMap = null;
    var marker = null;
    var obs = null;

    loadMapLibre().then(function (maplibregl) {
      if (destroyed || !hostEl.isConnected) return;
      hostEl.classList.add('is-maplibre');
      hostEl.innerHTML = '';

      miniMap = new maplibregl.Map({
        container: hostEl,
        style: getStyleUrl(dark),
        center: pt,
        zoom: zoom,
        pitch: mode === 'pickup' ? 32 : 0,
        interactive: interactive,
        attributionControl: false
      });

      function addMiniPin() {
        if (!miniMap || destroyed) return;
        if (marker) { marker.remove(); marker = null; }
        var isDarkNow = isAppDark();
        var accent = isDarkNow ? '#22e56b' : '#087f32';
        var ink = isDarkNow ? '#041a0c' : '#ffffff';
        var border = isDarkNow ? '#08140d' : '#ffffff';
        var svg = mode === 'pickup' ? SVG.store : SVG.home;
        marker = new maplibregl.Marker({ element: makePin(accent, ink, border, svg, 30, mode === 'pickup') })
          .setLngLat(pt)
          .addTo(miniMap);
      }

      miniMap.on('load', addMiniPin);
      miniMap.on('style.load', addMiniPin);
      miniMap.on('error', function () {
        if (isAppDark() && !styleFallbackUsed) {
          styleFallbackUsed = true;
          try { miniMap.setStyle(STYLE_DARK_FALLBACK); } catch (e) {}
        }
      });

      obs = new MutationObserver(function () {
        var nextDark = isAppDark();
        if (nextDark === dark || !miniMap || destroyed) return;
        dark = nextDark;
        try { miniMap.setStyle(getStyleUrl(dark)); } catch (e) {}
      });
      obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    }).catch(function () {});

    return {
      destroy: function () {
        destroyed = true;
        if (obs) { obs.disconnect(); obs = null; }
        if (marker) { try { marker.remove(); } catch (e) {} marker = null; }
        if (miniMap) { try { miniMap.remove(); } catch (e) {} miniMap = null; }
      },
      setPoint: function (nextLat, nextLng) {
        if (!validCoord(Number(nextLat), Number(nextLng))) return;
        pt = [Number(nextLng), Number(nextLat)];
        if (marker) marker.setLngLat(pt);
        if (miniMap) miniMap.flyTo({ center: pt, zoom: zoom, duration: 500 });
      }
    };
  }

  window.PapalitaLiveMap = {
    open: open,
    close: close,
    pickPin: pickPin,
    openStoreView: openStoreView,
    staticUrl: staticUrl,
    mountMiniMap: mountMiniMap,
    barangays: ALEGRIA_BARANGAYS,
    findBarangayCoords: findBarangayCoords
  };
})();
