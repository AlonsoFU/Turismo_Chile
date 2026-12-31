/* MiniMap — mapa de tiles ligero en vanilla JS (sin librerías externas).
   Reemplaza a Leaflet para que la app no dependa de ningún CDN de librerías.
   Solo necesita internet para las imágenes de OpenStreetMap (como cualquier mapa). */
(function (global) {
  "use strict";

  var TILE = 256;

  // Capas base gratuitas que NO piden API key y funcionan abriendo el HTML con doble clic.

  var CAPAS = [

    { nombre: "Mapa", url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}",

      attr: 'Tiles © <a href="https://www.esri.com" target="_blank" rel="noopener">Esri</a> · HERE, Garmin, OpenStreetMap y otros' },

    { nombre: "Satélite", url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",

      attr: 'Imágenes © <a href="https://www.esri.com" target="_blank" rel="noopener">Esri</a> · Maxar, Earthstar Geographics' },

    { nombre: "Relieve", url: "https://tile.opentopomap.org/{z}/{x}/{y}.png",

      attr: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · <a href="https://opentopomap.org" target="_blank" rel="noopener">OpenTopoMap</a>' }

  ];

  var LS_CAPA = "turismo_chile_capa_v1";

  function urlTile(i, z, x, y) {

    return CAPAS[i].url.replace("{z}", z).replace("{x}", x).replace("{y}", y);

  }

  function respaldoTile() {

    this._intento++;

    if (this._intento < CAPAS.length) {

      this.src = urlTile((this._capa + this._intento) % CAPAS.length, this._z, this._x, this._y);

    } else {

      this.style.visibility = "hidden";

    }

  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  function project(lat, lon, z) {
    var ws = TILE * Math.pow(2, z);
    var x = (lon + 180) / 360 * ws;
    var s = clamp(Math.sin(lat * Math.PI / 180), -0.9999, 0.9999);
    var y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * ws;
    return { x: x, y: y };
  }
  function unproject(x, y, z) {
    var ws = TILE * Math.pow(2, z);
    var lon = x / ws * 360 - 180;
    var n = Math.PI - 2 * Math.PI * y / ws;
    var lat = 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
    return { lat: lat, lon: lon };
  }

  function MiniMap(el, opts) {
    opts = opts || {};
    this.el = el;
    this.center = { lat: opts.center ? opts.center[0] : -38, lon: opts.center ? opts.center[1] : -71 };
    this.zoom = opts.zoom || 4;
    this.minZoom = opts.minZoom || 3;
    this.maxZoom = opts.maxZoom || 17;
    this.markers = [];
    this._popupId = null;
    this.capa = 0;
    try {
      var guardada = parseInt(localStorage.getItem(LS_CAPA), 10);
      if (CAPAS[guardada]) this.capa = guardada;
    } catch (e) {}
    this._build();
    this._wire();
    this.render();
  }

  MiniMap.prototype._build = function () {
    var el = this.el, self = this;
    el.style.position = "relative";
    el.style.overflow = "hidden";
    el.style.background = "#aadaff";
    el.style.cursor = "grab";
    el.style.userSelect = "none";
    el.innerHTML = "";

    this.tiles = document.createElement("div");
    this.tiles.className = "minimap-tiles";
    this.mk = document.createElement("div");
    this.mk.className = "minimap-markers";
    this.popup = document.createElement("div");
    this.popup.className = "minimap-popup";
    this.popup.style.display = "none";

    var attr = document.createElement("div");
    attr.className = "minimap-attr";
    this.attr = attr;

    // Selector de capa base (Mapa / Satélite / Relieve)
    var lc = document.createElement("div");
    lc.className = "minimap-layers";
    this.layerBtns = [];
    CAPAS.forEach(function (c, i) {
      var b = document.createElement("button");
      b.type = "button"; b.textContent = c.nombre; b.title = "Ver " + c.nombre.toLowerCase();
      b.addEventListener("click", function (e) { e.stopPropagation(); self.setLayer(i); });
      lc.appendChild(b); self.layerBtns.push(b);
    });

    var zc = document.createElement("div");
    zc.className = "minimap-zoom";
    var bplus = document.createElement("button"); bplus.type = "button"; bplus.textContent = "+"; bplus.setAttribute("aria-label", "Acercar");
    var bminus = document.createElement("button"); bminus.type = "button"; bminus.textContent = "−"; bminus.setAttribute("aria-label", "Alejar");
    bplus.addEventListener("click", function (e) { e.stopPropagation(); self.setZoom(self.zoom + 1); });
    bminus.addEventListener("click", function (e) { e.stopPropagation(); self.setZoom(self.zoom - 1); });
    zc.appendChild(bplus); zc.appendChild(bminus);

    el.appendChild(this.tiles);
    el.appendChild(this.mk);
    el.appendChild(this.popup);
    el.appendChild(attr);
    el.appendChild(zc);
    el.appendChild(lc);
    this._marcarCapa();
  };

  MiniMap.prototype._marcarCapa = function () {
    var c = CAPAS[this.capa];
    this.attr.innerHTML = c.attr;
    for (var i = 0; i < this.layerBtns.length; i++) this.layerBtns[i].classList.toggle("on", i === this.capa);
  };
  MiniMap.prototype.setLayer = function (i) {
    if (i === this.capa || !CAPAS[i]) return;
    this.capa = i;
    try { localStorage.setItem(LS_CAPA, String(i)); } catch (e) {}
    this._marcarCapa();
    this.render();
  };

  MiniMap.prototype._wire = function () {
    var self = this, dragging = false, sx = 0, sy = 0;
    this.el.addEventListener("mousedown", function (e) {
      dragging = true; sx = e.clientX; sy = e.clientY; self._dx = 0; self._dy = 0;
      self.el.style.cursor = "grabbing";
    });
    window.addEventListener("mousemove", function (e) {
      if (!dragging) return;
      self._dx = e.clientX - sx; self._dy = e.clientY - sy;
      self.tiles.style.transform = "translate(" + self._dx + "px," + self._dy + "px)";
      self.mk.style.transform = "translate(" + self._dx + "px," + self._dy + "px)";
    });
    window.addEventListener("mouseup", function () {
      if (!dragging) return;
      dragging = false; self.el.style.cursor = "grab";
      var dx = self._dx || 0, dy = self._dy || 0; self._dx = 0; self._dy = 0;
      self.tiles.style.transform = ""; self.mk.style.transform = "";
      if (dx || dy) self._panBy(-dx, -dy);
    });
    // Zoom con rueda: UN nivel por gesto, hacia el cursor, con freno anti-saltos
    this.el.addEventListener("wheel", function (e) {
      e.preventDefault();
      var now = Date.now();
      if (now - (self._lastWheel || 0) < 90) return; // throttle (trackpads disparan muchos eventos)
      self._lastWheel = now;
      var r = self.el.getBoundingClientRect();
      self._zoomTo(self.zoom + (e.deltaY < 0 ? 1 : -1), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });

    // Doble clic para acercar (hacia el punto clicado)
    this.el.addEventListener("dblclick", function (e) {
      var r = self.el.getBoundingClientRect();
      self._zoomTo(self.zoom + 1, e.clientX - r.left, e.clientY - r.top);
    });

    // Táctil: un dedo = paneo; dos dedos = pinch zoom (hacia el punto medio)
    var tsx = 0, tsy = 0, tdx = 0, tdy = 0, mode = null, d0 = 0, z0 = 0;
    function tdist(t) {
      var dx = t[0].clientX - t[1].clientX, dy = t[0].clientY - t[1].clientY;
      return Math.sqrt(dx * dx + dy * dy);
    }
    this.el.addEventListener("touchstart", function (e) {
      if (e.touches.length >= 2) {
        mode = "pinch"; d0 = tdist(e.touches) || 1; z0 = self.zoom;
        self.tiles.style.transform = ""; self.mk.style.transform = "";
      } else if (e.touches.length === 1) {
        mode = "pan"; tsx = e.touches[0].clientX; tsy = e.touches[0].clientY; tdx = 0; tdy = 0;
      }
    }, { passive: true });
    this.el.addEventListener("touchmove", function (e) {
      if (mode === "pinch" && e.touches.length >= 2) {
        var r = self.el.getBoundingClientRect();
        var mx = (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left;
        var my = (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top;
        var target = Math.round(z0 + Math.log(tdist(e.touches) / d0) / Math.log(2));
        if (target !== self.zoom) self._zoomTo(target, mx, my);
      } else if (mode === "pan" && e.touches.length === 1) {
        tdx = e.touches[0].clientX - tsx; tdy = e.touches[0].clientY - tsy;
        self.tiles.style.transform = "translate(" + tdx + "px," + tdy + "px)";
        self.mk.style.transform = "translate(" + tdx + "px," + tdy + "px)";
      }
    }, { passive: true });
    this.el.addEventListener("touchend", function (e) {
      if (mode === "pan") {
        self.tiles.style.transform = ""; self.mk.style.transform = "";
        if (tdx || tdy) self._panBy(-tdx, -tdy);
      }
      mode = e.touches && e.touches.length === 1 ? "pan" : null;
      if (mode === "pan") { tsx = e.touches[0].clientX; tsy = e.touches[0].clientY; tdx = 0; tdy = 0; }
    });

    window.addEventListener("resize", function () { self.render(); });
  };

  MiniMap.prototype._origin = function () {
    var w = this.el.clientWidth, h = this.el.clientHeight;
    var c = project(this.center.lat, this.center.lon, this.zoom);
    return { x: c.x - w / 2, y: c.y - h / 2, w: w, h: h };
  };

  MiniMap.prototype._panBy = function (dxWorld, dyWorld) {
    var c = project(this.center.lat, this.center.lon, this.zoom);
    this.center = unproject(c.x + dxWorld, c.y + dyWorld, this.zoom);
    this.render();
  };

  MiniMap.prototype.setZoom = function (z) {
    // zoom centrado (usado por los botones + / −)
    var w = this.el.clientWidth, h = this.el.clientHeight;
    this._zoomTo(z, w / 2, h / 2);
  };
  MiniMap.prototype._latLonAtPixel = function (sx, sy) {
    var o = this._origin();
    return unproject(o.x + sx, o.y + sy, this.zoom);
  };
  MiniMap.prototype._zoomTo = function (newZoom, sx, sy) {
    // cambia el zoom manteniendo fijo el punto geográfico bajo (sx, sy)
    newZoom = clamp(Math.round(newZoom), this.minZoom, this.maxZoom);
    if (newZoom === this.zoom) return;
    var ll = this._latLonAtPixel(sx, sy);
    var w = this.el.clientWidth, h = this.el.clientHeight;
    var p = project(ll.lat, ll.lon, newZoom);
    var ox = p.x - sx, oy = p.y - sy;
    this.zoom = newZoom;
    this.center = unproject(ox + w / 2, oy + h / 2, newZoom);
    this.render();
  };
  MiniMap.prototype.setView = function (center, zoom) {
    if (center) this.center = { lat: center[0], lon: center[1] };
    if (zoom != null) this.zoom = clamp(Math.round(zoom), this.minZoom, this.maxZoom);
    this.render();
  };
  MiniMap.prototype.flyTo = function (center, zoom) { this.setView(center, zoom); };

  MiniMap.prototype.clearMarkers = function () {
    this.markers = []; this.mk.innerHTML = ""; this.closePopup();
  };
  MiniMap.prototype.addMarker = function (m) {
    var wrap = document.createElement("div");
    wrap.className = "minimap-marker";
    wrap.innerHTML = m.html;
    var rec = { id: m.id, lat: m.lat, lon: m.lon, el: wrap, popupHtml: m.popupHtml, onDetail: m.onDetail };
    var self = this;
    wrap.addEventListener("click", function (e) {
      e.stopPropagation();
      self.openPopup(m.id);
    });
    this.markers.push(rec);
    this.mk.appendChild(wrap);
    this._placeMarker(rec);
    return rec;
  };
  MiniMap.prototype._placeMarker = function (rec) {
    var o = this._origin();
    var p = project(rec.lat, rec.lon, this.zoom);
    var left = p.x - o.x, top = p.y - o.y;
    rec.el.style.left = left + "px";
    rec.el.style.top = top + "px";
    rec.el.style.display = (left > -30 && left < o.w + 30 && top > -40 && top < o.h + 10) ? "block" : "none";
  };

  MiniMap.prototype.render = function () {
    var o = this._origin(), ws = Math.pow(2, this.zoom);
    this.tiles.style.transform = "";
    this.tiles.innerHTML = "";
    var x0 = Math.floor(o.x / TILE), x1 = Math.floor((o.x + o.w) / TILE);
    var y0 = Math.floor(o.y / TILE), y1 = Math.floor((o.y + o.h) / TILE);
    for (var ty = y0; ty <= y1; ty++) {
      if (ty < 0 || ty >= ws) continue;
      for (var tx = x0; tx <= x1; tx++) {
        var wtx = ((tx % ws) + ws) % ws;
        var img = document.createElement("img");
        img.className = "minimap-tile";
        // Capas sin API key. Si un tile falla, se prueba con la siguiente capa
        // y, si todas fallan (sin conexión), se oculta y queda el fondo.
        img._z = this.zoom; img._x = wtx; img._y = ty; img._intento = 0;
        img.src = urlTile(this.capa, this.zoom, wtx, ty);
        img.style.left = (tx * TILE - o.x) + "px";
        img.style.top = (ty * TILE - o.y) + "px";
        img.draggable = false;
        img.alt = "";
        // Si un tile falla (sin conexión o bloqueado), se oculta y queda gris.
        img.onerror = respaldoTile;
        img._capa = this.capa;
        this.tiles.appendChild(img);
      }
    }
    this.mk.style.transform = "";
    this._drawLines(o);
    for (var i = 0; i < this.markers.length; i++) this._placeMarker(this.markers[i]);
    if (this._popupId != null) this._positionPopup();
  };

  /* ---------- Líneas (rutas) ---------- */
  // addLine({ points: [[lat, lon], ...], color: "#c00", width: 3, dash: "6 4" })
  MiniMap.prototype.addLine = function (l) {
    (this.lines = this.lines || []).push(l);
    this.render();
  };
  MiniMap.prototype.clearLines = function () {
    this.lines = [];
    if (this.svg && this.svg.parentNode) this.svg.parentNode.removeChild(this.svg);
  };
  MiniMap.prototype._drawLines = function (o) {
    if (!this.lines || !this.lines.length) return;
    var NS = "http://www.w3.org/2000/svg";
    if (!this.svg) {
      this.svg = document.createElementNS(NS, "svg");
      this.svg.setAttribute("class", "minimap-lines");
      this.svg.style.position = "absolute";
      this.svg.style.left = "0";
      this.svg.style.top = "0";
      this.svg.style.overflow = "visible";
      this.svg.style.pointerEvents = "none";
    }
    // clearMarkers() vacía la capa: se vuelve a insertar debajo de los marcadores
    if (this.svg.parentNode !== this.mk) this.mk.insertBefore(this.svg, this.mk.firstChild);
    this.svg.setAttribute("width", o.w);
    this.svg.setAttribute("height", o.h);
    var html = "";
    for (var i = 0; i < this.lines.length; i++) {
      var l = this.lines[i], d = "";
      for (var j = 0; j < l.points.length; j++) {
        var p = project(l.points[j][0], l.points[j][1], this.zoom);
        d += (j ? "L" : "M") + (p.x - o.x).toFixed(1) + " " + (p.y - o.y).toFixed(1);
      }
      html += '<path d="' + d + '" fill="none" stroke="' + (l.color || "#333") + '" stroke-width="' + (l.width || 3) +
        '" stroke-linecap="round" stroke-linejoin="round"' + (l.dash ? ' stroke-dasharray="' + l.dash + '"' : "") +
        ' opacity="' + (l.opacity || 0.85) + '"/>';
    }
    this.svg.innerHTML = html;
  };

  // Ajusta centro y zoom para que se vean todos los puntos ([[lat, lon], ...]).
  // padRight: espacio extra a la derecha (p. ej. para etiquetas junto a los marcadores).
  MiniMap.prototype.fitBounds = function (pts, pad, padRight) {
    if (!pts || !pts.length) return;
    pad = pad == null ? 50 : pad;
    var padR = padRight == null ? pad : padRight;
    var w = this.el.clientWidth, h = this.el.clientHeight;
    var z, a, b, minX, maxX, minY, maxY;
    for (z = this.maxZoom; z >= this.minZoom; z--) {
      minX = minY = Infinity; maxX = maxY = -Infinity;
      for (var i = 0; i < pts.length; i++) {
        a = project(pts[i][0], pts[i][1], z);
        minX = Math.min(minX, a.x); maxX = Math.max(maxX, a.x);
        minY = Math.min(minY, a.y); maxY = Math.max(maxY, a.y);
      }
      if (maxX - minX <= w - pad - padR && maxY - minY <= h - 2 * pad) break;
    }
    z = Math.max(z, this.minZoom);
    b = unproject((minX + maxX) / 2 + (padR - pad) / 2, (minY + maxY) / 2, z);
    this.setView([b.lat, b.lon], z);
  };

  MiniMap.prototype._find = function (id) {
    for (var i = 0; i < this.markers.length; i++) if (this.markers[i].id === id) return this.markers[i];
    return null;
  };
  MiniMap.prototype.openPopup = function (id) {
    var rec = this._find(id);
    if (!rec) return;
    this._popupId = id;
    this.popup.innerHTML = rec.popupHtml || "";
    this.popup.style.display = "block";
    var btn = this.popup.querySelector("[data-detalle]");
    if (btn) btn.addEventListener("click", function (e) { e.stopPropagation(); if (rec.onDetail) rec.onDetail(); });
    this._positionPopup();
  };
  MiniMap.prototype.closePopup = function () { this._popupId = null; this.popup.style.display = "none"; };
  MiniMap.prototype._positionPopup = function () {
    var rec = this._find(this._popupId);
    if (!rec) { this.closePopup(); return; }
    var o = this._origin();
    var p = project(rec.lat, rec.lon, this.zoom);
    this.popup.style.left = (p.x - o.x) + "px";
    this.popup.style.top = (p.y - o.y - 24) + "px";
  };

  global.MiniMap = MiniMap;
})(window);
