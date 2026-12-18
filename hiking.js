/* ================================================================
   hiking.js — Hiking route: GPX, elevation profile, sunset on the trail

   What it computes
   - Heights: from the DEM (and the basemap relief outside it), not from GPX.
   - Walking time: 4 km/h + 1 h per 600 m up + 1 h per 1500 m down, without
     breaks, divided by the chosen pace.
   - Sun: NOAA / Meeus low-precision position, with refraction.
   - Sunlight on the trail: for every point the skyline is measured from the
     relief in all directions the sun can take (earth curvature included), so
     "sun sets here" is when the sun drops behind a ridge or the sea horizon.
     Trees, buildings and weather are not included.
   ================================================================ */
(function () {
  "use strict";
  const RAD = Math.PI / 180;
  const SAMPLES = 400; // along one direction
  const AZ0 = 50, AZ_STEP = 2, AZ_BINS = 131; // skyline bins: 50°…310°
  // Validated for colour-vision deficiency on the dark dock
  const COLORS = { sun: "#c98500", shade: "#3987e5", dark: "#d55181" };
  const LABELS = { sun: "In sunlight", shade: "Mountain shade", dark: "Sun is down" };
  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // ─── SUN ───────────────────────────────────────────────────────
  /** Sun at a UTC time: azimuth from north clockwise, true altitude (degrees). */
  function sunAt(ms, lat, lon) {
    const n = ms / 86400000 - 10957.5; // days since J2000
    const g = (357.528 + 0.9856003 * n) * RAD;
    const l = (280.46 + 0.9856474 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
    const e = (23.439 - 0.0000004 * n) * RAD;
    const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
    const dec = Math.asin(Math.sin(e) * Math.sin(l));
    const ha = (280.46062 + 360.98564737 * n + lon) * RAD - ra;
    const p = lat * RAD;
    const alt = Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(ha));
    const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(p) - Math.sin(p) * Math.cos(ha));
    return { az: (az / RAD + 360) % 360, alt: alt / RAD };
  }
  /** Altitude as seen, lifted by the air (Sæmundsson). */
  const apparent = (alt) => (alt < -3 ? alt : alt + 1.02 / Math.tan((alt + 10.3 / (alt + 5.11)) * RAD) / 60);

  /** Minutes after local midnight when the sun crosses `level`; null if it does not. */
  function sunCrossing(day, lat, lon, level, rising) {
    const f = (m) => sunAt(day + m * 60000, lat, lon).alt - level;
    let noon = 720, best = -99; // highest sun, to 10 min
    for (let m = 420; m <= 1080; m += 10) if (f(m) > best) { best = f(m); noon = m; }
    let a = rising ? noon - 720 : noon, b = rising ? noon : noon + 720;
    if (f(a) * f(b) > 0) return null;
    for (let i = 0; i < 24; i++) {
      const m = (a + b) / 2;
      if (f(a) * f(m) <= 0) b = m; else a = m;
    }
    return (a + b) / 2;
  }

  // ─── GPX ───────────────────────────────────────────────────────
  function parseGPX(text) {
    const xml = new DOMParser().parseFromString(text, "application/xml");
    if (xml.getElementsByTagName("parsererror").length) throw new Error("This is not a valid GPX file.");
    const all = (tag) => Array.from(xml.getElementsByTagNameNS("*", tag));
    let nodes = all("trkpt");
    if (nodes.length < 2) nodes = all("rtept");
    const points = nodes
      .map((n) => [parseFloat(n.getAttribute("lat")), parseFloat(n.getAttribute("lon"))])
      .filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
    if (points.length < 2) throw new Error("The GPX file has no track or route.");
    const holder = all("trk")[0] || all("rte")[0];
    const title = holder && Array.from(holder.children).find((c) => c.localName === "name");
    return { points, name: title ? title.textContent.trim() : "" };
  }

  // ─── FORMAT ────────────────────────────────────────────────────
  const clock = (m) => {
    if (m === null || !Number.isFinite(m)) return "—";
    const t = Math.round(m), d = Math.floor(t / 1440), r = ((t % 1440) + 1440) % 1440;
    return String(Math.floor(r / 60)).padStart(2, "0") + ":" + String(r % 60).padStart(2, "0") + (d > 0 ? " +1d" : "");
  };
  const span = (m) => {
    const t = Math.round(Math.abs(m)), h = Math.floor(t / 60);
    return h ? h + " h " + String(t % 60).padStart(2, "0") + " min" : t + " min";
  };
  const km = (m) => (m / 1000).toFixed(m < 9950 ? 2 : 1) + " km";

  // ─── LINE ON THE TERRAIN ───────────────────────────────────────
  // Constant width on screen; WebGL lines are limited to 1 px.
  const LINE_VERTEX = /* glsl */ `
    attribute vec3 prev, next, tint;
    attribute float side;
    uniform vec2 resolution;
    uniform float width, lift;
    varying vec3 vTint;
    vec4 project(vec3 p) {
      vec4 v = modelViewMatrix * vec4(p, 1.0);
      v.xyz *= 1.0 - min(lift / max(length(v.xyz), 1.0), 0.5);  // toward the eye: same pixel, nearer
      return projectionMatrix * v;
    }
    void main() {
      vTint = tint;
      vec4 c = project(position), a = project(prev), b = project(next);
      vec2 d = (b.xy / max(b.w, 1e-3) - a.xy / max(a.w, 1e-3)) * resolution;
      d = length(d) > 1e-4 ? normalize(d) : vec2(1.0, 0.0);
      c.xy += vec2(-d.y, d.x) * side * width / resolution * c.w;
      gl_Position = c;
    }`;
  const LINE_FRAGMENT = /* glsl */ `
    uniform vec3 flat_color;
    uniform float use_tint, alpha;
    varying vec3 vTint;
    void main() { gl_FragColor = vec4(mix(flat_color, vTint, use_tint), alpha); }`;

  function dotTexture(fill, text) {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    g.beginPath();
    g.arc(32, 32, 24, 0, 7);
    g.fillStyle = fill;
    g.fill();
    g.lineWidth = 6;
    g.strokeStyle = "#ffffff";
    g.stroke();
    if (text) {
      g.fillStyle = "#fff";
      g.font = "bold 30px sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(text, 32, 34);
    }
    return new THREE.CanvasTexture(c);
  }

  /**
   * api: { scene, renderer, location(), demHeight(x, z), worldHeight(x, z), size(loc),
   *        reliefVersion(), setSun(altitude, azimuth, label), releaseSun(),
   *        frame(x, z), resize(), switchTo(key), notice(html) }
   */
  window.createHiking = function (api) {
    const group = new THREE.Group();
    group.visible = false;
    api.scene.add(group);
    const resolution = { value: new THREE.Vector2(1, 1) };
    let geometry = null, meshes = [];
    const sprite = (fill, text, scale, order) => {
      const s = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: dotTexture(fill, text), sizeAttenuation: false, depthTest: false, transparent: true, toneMapped: false }),
      );
      s.scale.setScalar(scale);
      s.renderOrder = order;
      group.add(s);
      return s;
    };
    const startPin = sprite("#0b7a58", "S", 0.034, 2010);
    const topPin = sprite("#4a3aa7", "▲", 0.034, 2010);
    const here = sprite("#101820", "", 0.04, 2020);

    let route = null; // { name, local, points, gpx }
    let path = null; // geometry + heights + skyline
    let plan = null; // times and light for the chosen date, start and pace
    let cursor = 0; // minutes since the start
    let playing = false, token = 0, sunQueued = false;

    const tz = () => {
      const [lat, lon] = route.points[0];
      if (lat > 32 && lat < 39.5 && lon > 124 && lon < 132) return { minutes: 540, name: "KST" };
      return { minutes: -new Date($("hike-date").value + "T12:00").getTimezoneOffset(), name: "your time zone" };
    };

    // ── Path: resample, heights, skyline ────────────────────────
    function buildPath(xy) {
      const cum = [0];
      for (let i = 1; i < xy.length; i++) cum.push(cum[i - 1] + Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]));
      const length = cum[cum.length - 1];
      if (length < 20) throw new Error("The route is too short.");
      const n = Math.round(clamp(length / 10, 40, SAMPLES)) + 1;
      const p = { n, length, x: new Float64Array(n), z: new Float64Array(n), lat: new Float64Array(n), lon: new Float64Array(n), h: new Float64Array(n), d: new Float64Array(n) };
      for (let i = 0, k = 0; i < n; i++) {
        const d = (i / (n - 1)) * length;
        while (k < cum.length - 2 && cum[k + 1] < d) k++;
        const t = (d - cum[k]) / (cum[k + 1] - cum[k] || 1), mix = (j) => xy[k][j] + (xy[k + 1][j] - xy[k][j]) * t;
        p.d[i] = d; p.x[i] = mix(0); p.z[i] = mix(1); p.lat[i] = mix(2); p.lon[i] = mix(3);
      }
      return p;
    }

    function addHeights(p) {
      const raw = Array.from(p.x, (x, i) => api.demHeight(x, p.z[i]));
      const known = raw.map((h, i) => (Number.isFinite(h) ? i : -1)).filter((i) => i >= 0);
      if (!known.length) throw new Error("There is no elevation data under this route.");
      p.missing = raw.length - known.length;
      // Short gaps outside the relief data keep the nearest height
      for (let i = 0; i < raw.length; i++)
        if (!Number.isFinite(raw[i])) raw[i] = raw[known.reduce((b, k) => (Math.abs(k - i) < Math.abs(b - i) ? k : b))];
      // A trail is smoother than DEM cells: average over about ±40 m
      const step = p.length / (p.n - 1), w = Math.max(1, Math.round(40 / step));
      for (let i = 0; i < p.n; i++) {
        let sum = 0, weight = 0;
        const reach = Math.min(w, i, p.n - 1 - i); // keeps both ends exact
        for (let j = -reach; j <= reach; j++) {
          const k = reach + 1 - Math.abs(j);
          sum += raw[i + j] * k;
          weight += k;
        }
        p.h[i] = sum / weight;
      }
    }

    function addSkyline(p) {
      const loc = api.location(), { max } = api.size(loc);
      const first = Math.max(10, (max / loc.grid) * 1.5); // ignore the cell the hiker stands on
      const steps = [];
      for (let d = first; d < 70000; d += Math.max(first * 0.5, d * 0.045)) steps.push(d);
      p.skyline = new Float32Array(p.n * AZ_BINS);
      for (let b = 0; b < AZ_BINS; b++) {
        const a = (AZ0 + b * AZ_STEP) * RAD, sx = Math.sin(a), sz = -Math.cos(a);
        for (let i = 0; i < p.n; i++) {
          const eye = p.h[i] + 1.7;
          let top = -1.76 * Math.sqrt(Math.max(0, eye)) / 60 * RAD; // sea horizon seen from this height
          for (const d of steps) {
            const h = api.demHeight(p.x[i] + sx * d, p.z[i] + sz * d);
            if (!Number.isFinite(h)) break;
            const t = (h - eye - (d * d) / 14650000) / d; // curvature with standard refraction
            if (t > top) top = t;
          }
          p.skyline[i * AZ_BINS + b] = Math.atan(top) / RAD;
        }
      }
    }
    function skylineAt(p, i, az) {
      const f = clamp((az - AZ0) / AZ_STEP, 0, AZ_BINS - 1.001), b = Math.floor(f), t = f - b, k = i * AZ_BINS + b;
      return p.skyline[k] * (1 - t) + p.skyline[k + 1] * t;
    }
    const sunSeen = (p, i, ms) => {
      const s = sunAt(ms, p.lat[i], p.lon[i]);
      return s.alt > -3 && apparent(s.alt) + 0.267 > skylineAt(p, i, s.az);
    };

    // ── Plan: when you are where, and in what light ─────────────
    function buildPlan() {
      const p = path, zone = tz();
      const day = Date.parse($("hike-date").value + "T00:00:00Z") - zone.minutes * 60000; // UTC ms of local midnight
      const [hh, mm] = ($("hike-start").value || "08:00").split(":").map(Number);
      const start = hh * 60 + mm, pace = parseFloat($("hike-pace").value), back = $("hike-return").checked;
      const order = Array.from({ length: p.n }, (_, i) => i);
      if (back) for (let i = p.n - 2; i >= 0; i--) order.push(i);

      const step = p.length / (p.n - 1), at = [start], dist = [0];
      let gain = 0, loss = 0, ref = p.h[order[0]];
      for (let k = 1; k < order.length; k++) {
        const dh = p.h[order[k]] - p.h[order[k - 1]];
        at.push(at[k - 1] + ((step / 4000 + Math.max(dh, 0) / 600 + Math.max(-dh, 0) / 1500) * 60) / pace);
        dist.push(dist[k - 1] + step);
        const move = p.h[order[k]] - ref; // ignore ripples under 5 m
        if (Math.abs(move) >= 5 || k === order.length - 1) {
          if (move > 0) gain += move; else loss -= move;
          ref = p.h[order[k]];
        }
      }
      const top = order.reduce((b, i, k) => (p.h[i] > p.h[order[b]] ? k : b), 0);
      const mid = order[top];
      const sunrise = sunCrossing(day, p.lat[mid], p.lon[mid], -0.833, true);
      const sunset = sunCrossing(day, p.lat[mid], p.lon[mid], -0.833, false);
      const dusk = sunCrossing(day, p.lat[mid], p.lon[mid], -6, false);

      // Last direct sun at each point (searching back from a little after sunset)
      const last = new Float64Array(p.n).fill(NaN);
      if (sunset !== null)
        for (let i = 0; i < p.n; i++)
          for (let m = sunset + 14; m > sunset - 600; m -= 2)
            if (sunSeen(p, i, day + m * 60000)) { last[i] = m + 1; break; }

      const light = order.map((i, k) => {
        if (sunSeen(p, i, day + at[k] * 60000)) return "sun";
        return sunAt(day + at[k] * 60000, p.lat[i], p.lon[i]).alt > -0.833 ? "shade" : "dark";
      });
      plan = { day, zone, start, order, at, dist, gain, loss, top, sunrise, sunset, dusk, last, light, end: at[at.length - 1], total: dist[dist.length - 1] };
    }

    /** Position in the plan at a clock time: index + fraction. */
    function stepAt(minute) {
      const a = plan.at;
      let lo = 0, hi = a.length - 1;
      while (hi - lo > 1) {
        const m = (lo + hi) >> 1;
        if (a[m] <= minute) lo = m; else hi = m;
      }
      return { k: lo, t: clamp((minute - a[lo]) / (a[hi] - a[lo] || 1), 0, 1) };
    }

    // ── 3D ──────────────────────────────────────────────────────
    function buildLine() {
      const p = path, n = p.n;
      p.y = Float64Array.from(p.x, (x, i) => api.worldHeight(x, p.z[i], p.h[i]));
      const at = (i) => [p.x[i], p.y[i], p.z[i]];
      const pos = [], prev = [], next = [], side = [], index = [];
      for (let i = 0; i < n; i++)
        for (const s of [-1, 1]) {
          pos.push(...at(i));
          prev.push(...at(Math.max(0, i - 1)));
          next.push(...at(Math.min(n - 1, i + 1)));
          side.push(s);
        }
      for (let i = 0; i < n - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
      clearLine();
      geometry = new THREE.BufferGeometry();
      const set = (name, data, size) => geometry.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
      set("position", pos, 3); set("prev", prev, 3); set("next", next, 3); set("side", side, 1);
      set("tint", new Array(n * 6).fill(1), 3);
      geometry.setIndex(index);
      const lift = { value: api.size(api.location()).max * 0.0022 };
      const make = (width, tinted, alpha, depthTest, order) => {
        const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
          uniforms: { resolution, lift, width: { value: width }, flat_color: { value: new THREE.Color(0x05080d) }, use_tint: { value: tinted }, alpha: { value: alpha } },
          vertexShader: LINE_VERTEX, fragmentShader: LINE_FRAGMENT, transparent: true, depthTest, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
        }));
        mesh.frustumCulled = false;
        mesh.renderOrder = order;
        group.add(mesh);
        meshes.push(mesh);
      };
      make(4, 1, 0.3, false, 2000); // hidden behind a ridge: faint
      make(8, 0, 0.85, true, 2001); // dark edge, readable on any image
      make(4.5, 1, 1, true, 2002);
      tintLine();
    }
    function clearLine() {
      meshes.forEach((m) => { group.remove(m); m.material.dispose(); });
      meshes = [];
      if (geometry) geometry.dispose();
      geometry = null;
    }
    /** Colours by the light on the way out; the way back covers the same ground. */
    function tintLine() {
      const tint = geometry.attributes.tint, c = new THREE.Color();
      for (let i = 0; i < path.n; i++) {
        c.set(COLORS[plan.light[i]]);
        tint.setXYZ(i * 2, c.r, c.g, c.b);
        tint.setXYZ(i * 2 + 1, c.r, c.g, c.b);
      }
      tint.needsUpdate = true;
      const p = path, top = plan.order[plan.top];
      startPin.position.set(p.x[0], p.y[0], p.z[0]);
      topPin.position.set(p.x[top], p.y[top], p.z[top]);
    }

    // ── Chart ───────────────────────────────────────────────────
    const svg = $("hike-chart");
    let scale = null;
    function drawChart() {
      const W = svg.clientWidth, H = svg.clientHeight;
      if (!W || !H) return;
      const L = 46, R = 14, T = 20, B = 20, p = path, q = plan;
      const hs = Array.from(p.h), lo = Math.min(...hs), hi = Math.max(...hs);
      const niceStep = (range, count) => {
        const raw = range / count, e = 10 ** Math.floor(Math.log10(raw)), f = raw / e;
        return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e;
      };
      const ys = niceStep(Math.max(20, hi - lo), 3), y0 = Math.floor(lo / ys) * ys, y1 = Math.max(y0 + ys, Math.ceil(hi / ys) * ys);
      const X = (d) => L + (d / q.total) * (W - L - R), Y = (h) => H - B - ((h - y0) / (y1 - y0)) * (H - T - B);
      scale = { L, R, W, X, Y, T, base: H - B };
      const out = [];
      for (let h = y0; h <= y1 + 1e-6; h += ys)
        out.push(`<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(h)}" y2="${Y(h)}"/><text x="${L - 6}" y="${Y(h) + 3}" text-anchor="end">${Math.round(h)} m</text>`);
      const xs = niceStep(q.total / 1000, Math.max(3, Math.min(8, W / 110)));
      for (let k = 0; k * 1000 <= q.total + 1; k += xs) {
        const x = X(k * 1000);
        if (x < W - R - 24) out.push(`<text x="${x}" y="${H - 5}" text-anchor="middle">${+k.toFixed(2)}${k === 0 ? " km" : ""}</text>`);
      }
      // One run per light state, sharing its end point with the next
      for (let k = 0; k < q.order.length - 1; ) {
        let e = k + 1;
        while (e < q.order.length - 1 && q.light[e] === q.light[k]) e++;
        let line = "";
        for (let i = k; i <= e; i++) line += (i > k ? "L" : "M") + X(q.dist[i]).toFixed(1) + " " + Y(p.h[q.order[i]]).toFixed(1);
        out.push(`<path d="${line}L${X(q.dist[e]).toFixed(1)} ${scale.base}L${X(q.dist[k]).toFixed(1)} ${scale.base}Z" fill="${COLORS[q.light[k]]}" opacity="0.2"/>`);
        out.push(`<path d="${line}" fill="none" stroke="${COLORS[q.light[k]]}" stroke-width="2" stroke-linejoin="round"/>`);
        k = e;
      }
      const mark = (d, text, cls) => {
        const x = X(d), end = x > W - 120;
        return `<line class="${cls}" x1="${x}" x2="${x}" y1="${T - 6}" y2="${scale.base}"/><text class="strong" x="${x + (end ? -5 : 5)}" y="${T - 9}" text-anchor="${end ? "end" : "start"}">${text}</text>`;
      };
      const topD = q.dist[q.top];
      let setD = null;
      if (q.sunset !== null && q.sunset > q.start && q.sunset < q.end) {
        const s = stepAt(q.sunset);
        setD = q.dist[s.k] + s.t * (q.total / (q.order.length - 1));
        out.push(mark(setD, "Sunset " + clock(q.sunset), "event"));
      }
      if (setD === null || Math.abs(X(setD) - X(topD)) > 150)
        out.push(`<text class="strong" x="${clamp(X(topD), L + 50, W - R - 50)}" y="${T - 9}" text-anchor="middle">▲ ${Math.round(p.h[q.order[q.top]])} m · ${clock(q.at[q.top])}</text>`);
      out.push(`<line id="hike-cross" class="cross" y1="${T - 4}" y2="${scale.base}"/><circle id="hike-dot" r="5"/>`);
      svg.innerHTML = out.join("");
    }

    const stat = (label, value) => `<div><span>${label}</span><b>${value}</b></div>`;
    function drawSummary() {
      const q = plan, p = path;
      $("hike-title").textContent = route.name + (route.local ? " · " + route.local : "");
      $("hike-stats").innerHTML =
        stat("Distance", km(q.total)) +
        stat("Up / down", "+" + Math.round(q.gain) + " / −" + Math.round(q.loss) + " m") +
        stat("Walking time", span(q.end - q.start)) +
        stat("Finish", clock(q.end)) +
        stat("Sunrise", clock(q.sunrise)) +
        stat("Sunset", clock(q.sunset)) +
        stat("Dark from", clock(q.dusk));
      const loc = api.location();
      const park = /hallasan/i.test(loc.name || ""); // gates close long before sunset there
      $("hike-park").hidden = !park;
      const v = $("hike-verdict");
      if (q.sunset === null) {
        v.className = "hike-verdict";
        v.textContent = "The sun does not set on this date.";
      } else {
        const left = q.sunset - q.end, latest = q.start + left;
        const state = left < 0 ? "bad" : left < 60 ? "warn" : "good";
        v.className = "hike-verdict " + state;
        v.textContent =
          (state === "good" ? "✓ " : "⚠ ") +
          (left < 0 ? "You finish " + span(left) + " after sunset." : "You finish " + span(left) + " before sunset.") +
          (latest > 0 && !park ? " Latest start to be back by sunset: " + clock(Math.floor(latest)) + "." : "");
      }
      const gaps = p.missing / p.n;
      $("hike-note").textContent =
        (gaps > 0.02 ? Math.round(gaps * 100) + "% of the route has no elevation data. " : "") +
        "Times in " + q.zone.name + ", without breaks. Sunlight uses the relief only, not trees or weather.";
      const used = ["sun", "shade", "dark"].filter((s) => q.light.includes(s));
      $("hike-legend").innerHTML = used.map((s) => `<span><i style="background:${COLORS[s]}"></i>${LABELS[s]}</span>`).join("");
      const r = $("hike-scrub");
      r.max = Math.max(1, Math.round(q.end - q.start));
    }

    // ── Cursor ──────────────────────────────────────────────────
    function showCursor() {
      const p = path, q = plan;
      cursor = clamp(cursor, 0, q.end - q.start);
      const minute = q.start + cursor, { k, t } = stepAt(minute);
      const a = q.order[k], b = q.order[Math.min(k + 1, q.order.length - 1)], mix = (arr) => arr[a] + (arr[b] - arr[a]) * t;
      here.position.set(mix(p.x), mix(p.y), mix(p.z));
      const d = q.dist[k] + t * (q.total / (q.order.length - 1)), h = mix(p.h);
      const i = t < 0.5 ? a : b;
      const w = 6, s0 = Math.max(0, k - w), s1 = Math.min(q.order.length - 1, k + w);
      const slope = ((p.h[q.order[s1]] - p.h[q.order[s0]]) / (q.dist[s1] - q.dist[s0])) * 100;
      const light = q.light[t < 0.5 ? k : Math.min(k + 1, q.light.length - 1)];
      $("hike-readout").innerHTML =
        `<b>${clock(minute)}</b><span>${km(d)}</span><span>${Math.round(h)} m</span><span>slope ${slope > 0 ? "+" : ""}${Math.round(slope)}%</span>` +
        `<span><i style="background:${COLORS[light]}"></i>${LABELS[light]}</span><span>Last sun at this spot <b>${clock(q.last[i])}</b></span>`;
      const r = $("hike-scrub");
      r.value = Math.round(cursor);
      r.setAttribute("aria-valuetext", clock(minute) + ", " + km(d) + ", " + Math.round(h) + " metres, " + LABELS[light]);
      if (scale && $("hike-cross")) {
        const x = scale.X(d);
        $("hike-cross").setAttribute("x1", x);
        $("hike-cross").setAttribute("x2", x);
        $("hike-dot").setAttribute("cx", x);
        $("hike-dot").setAttribute("cy", scale.Y(h));
      }
      if ($("hike-sky").checked && !sunQueued) {
        sunQueued = true; // at most once per frame: it redraws the mountain shadows
        requestAnimationFrame(() => {
          sunQueued = false;
          if (!plan || !$("hike-sky").checked) return;
          const m = plan.start + cursor, s = sunAt(plan.day + m * 60000, path.lat[i], path.lon[i]);
          api.setSun(s.alt < -3 ? s.alt : apparent(s.alt), s.az, clock(m) + " on route");
        });
      }
    }

    function replan() {
      if (!path || !$("hike-date").value) return;
      buildPlan();
      drawSummary();
      drawChart();
      tintLine();
      showCursor();
    }

    // ── Loading ─────────────────────────────────────────────────
    /** Positions in the DEM's frame: x east, z south, metres from its centre. */
    async function toLocal(points, loc) {
      if (!loc.bounds) throw new Error("This DEM has no coordinates, so a route cannot be placed on it.");
      const forward = await window.geoProjection(loc.bounds.epsg);
      const b = loc.bounds, { w, h } = api.size(loc);
      return points.map(([lat, lon]) => {
        const [e, n] = forward(lon, lat);
        return [((e - b.xmin) / (b.xmax - b.xmin) - 0.5) * w, (0.5 - (n - b.ymin) / (b.ymax - b.ymin)) * h, lat, lon];
      });
    }
    const share = (xy, loc) => {
      const { w, h } = api.size(loc);
      return xy.filter((p) => Math.abs(p[0]) < w / 2 && Math.abs(p[1]) < h / 2).length / xy.length;
    };

    async function show(next) {
      const mine = ++token;
      try {
        let loc = api.location(), xy = loc.bounds ? await toLocal(next.points, loc) : null;
        if (next.gpx && (!xy || share(xy, loc) < 0.2)) {
          // The track may belong to the other sample mountain
          let found = null;
          for (const key of Object.keys(LOCATIONS)) {
            const other = LOCATIONS[key];
            if (!other.bounds || other === loc) continue;
            const q = await toLocal(next.points, other);
            if (share(q, other) >= 0.2) { found = { key, q }; break; }
          }
          if (mine !== token) return;
          if (found) {
            api.switchTo(found.key); // clears the route, so claim it again
            token = mine;
            loc = api.location();
            xy = found.q;
          } else if (!xy || share(xy, loc) === 0) {
            throw new Error("This track is outside the current map (" + loc.name + "). Upload a DEM of that area first.");
          }
        }
        if (mine !== token) return;
        const built = buildPath(xy);
        addHeights(built);
        addSkyline(built);
        built.relief = api.reliefVersion();
        route = next;
        path = built;
        $("hike-return").checked = !!next.roundTrip;
        if (next.start) $("hike-start").value = next.start;
        document.body.classList.add("has-route");
        $("hike-options").hidden = false;
        stop();
        buildPlan();
        buildLine();
        group.visible = true;
        cursor = 0;
        drawSummary(); // before resize: the dock's height depends on it
        api.resize(); // also draws the chart
        api.frame(path.x[0], path.z[0]);
        showCursor();
        api.notice("");
      } catch (err) {
        if (mine !== token) return;
        console.error("✗ Route failed", err);
        $("hike-route").value = "";
        if (route) clear();
        api.notice("⚠ " + err.message);
      }
    }

    function clear() {
      token++;
      const had = !!route;
      route = path = plan = null;
      playing = false;
      $("hike-play").textContent = "▶";
      group.visible = false;
      clearLine();
      document.body.classList.remove("has-route");
      $("hike-options").hidden = true;
      $("hike-route").value = "";
      if (had) {
        api.resize();
        api.releaseSun();
      }
    }

    function csv() {
      const q = plan, p = path;
      const rows = [["distance_m", "elevation_m", "lat", "lon", "arrival", "light", "last_direct_sun"]];
      q.order.forEach((i, k) => rows.push([q.dist[k].toFixed(0), p.h[i].toFixed(1), p.lat[i].toFixed(6), p.lon[i].toFixed(6), clock(q.at[k]), LABELS[q.light[k]], clock(q.last[i])]));
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([rows.map((r) => r.join(",")).join("\n")], { type: "text/csv" }));
      a.download = route.name.replace(/[^\p{L}\p{N}]+/gu, "_") + "_" + $("hike-date").value + ".csv";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }

    // ── Events ──────────────────────────────────────────────────
    const today = new Date();
    $("hike-date").value = new Date(today - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    $("hike-route").onchange = (e) => {
      const r = (ROUTES[api.locationKey()] || []).find((x) => x.id === e.target.value);
      if (r) show(Object.assign({ points: routePoints(r) }, r));
      else clear();
    };
    $("gpx-upload").onchange = async (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      try {
        const g = parseGPX(await file.text());
        $("hike-route").value = "";
        show({ name: g.name || file.name.replace(/\.gpx$/i, ""), points: g.points, gpx: true, roundTrip: false });
      } catch (err) {
        api.notice("⚠ " + err.message);
      }
    };
    ["hike-date", "hike-start", "hike-return"].forEach((id) => ($(id).onchange = replan));
    $("hike-pace").oninput = (e) => {
      $("hike-pace-val").textContent = parseFloat(e.target.value).toFixed(1) + "×";
      replan();
    };
    $("hike-sky").onchange = (e) => (e.target.checked ? plan && showCursor() : api.releaseSun());
    $("hike-scrub").oninput = (e) => { stop(); cursor = +e.target.value; showCursor(); };
    const stop = () => { playing = false; $("hike-play").textContent = "▶"; $("hike-play").setAttribute("aria-label", "Play the hike"); };
    $("hike-play").onclick = () => {
      if (playing) return stop();
      if (cursor >= plan.end - plan.start - 0.5) cursor = 0;
      playing = true;
      $("hike-play").textContent = "❚❚";
      $("hike-play").setAttribute("aria-label", "Pause");
    };
    $("hike-close").onclick = clear;
    $("hike-csv").onclick = csv;
    const point = (e) => {
      if (!plan || !scale) return;
      stop();
      const x = e.clientX - svg.getBoundingClientRect().left;
      const f = clamp((x - scale.L) / (scale.W - scale.L - scale.R), 0, 1) * (plan.order.length - 1), k = Math.min(Math.floor(f), plan.order.length - 2);
      cursor = plan.at[k] + (plan.at[k + 1] - plan.at[k]) * (f - k) - plan.start;
      showCursor();
    };
    // Text in the dock may wrap differently: keep the 3D view clear of it
    let dockSeen = 0;
    new ResizeObserver(() => {
      const h = $("hike-dock").offsetHeight;
      if (!route || h === dockSeen) return;
      dockSeen = h;
      api.resize();
    }).observe($("hike-dock"));
    svg.addEventListener("pointermove", point);
    svg.addEventListener("pointerdown", point);

    return {
      /** New location: list its sample routes and drop the old route. */
      onLocation(key) {
        clear();
        const s = $("hike-route"), list = ROUTES[key] || [];
        s.innerHTML = `<option value="">${list.length ? "Select a route…" : "Upload a GPX file"}</option>`;
        list.forEach((r) => {
          const o = document.createElement("option");
          o.value = r.id;
          o.textContent = r.name + " (" + r.local + ")";
          s.appendChild(o);
        });
      },
      /** The terrain mesh was rebuilt: lay the line on it again. */
      onTerrain() {
        [startPin, topPin, here].forEach((s) => {
          if (s.material.map.encoding !== api.renderer.outputEncoding) {
            s.material.map.encoding = api.renderer.outputEncoding;
            s.material.needsUpdate = true;
          }
        });
        if (!path) return;
        if (path.relief !== api.reliefVersion()) { // relief around the DEM has arrived
          path.relief = api.reliefVersion();
          addHeights(path);
          addSkyline(path);
          buildPlan();
          drawSummary();
          drawChart();
        }
        buildLine();
        showCursor();
      },
      onResize() {
        api.renderer.getSize(resolution.value);
        if (plan) { drawChart(); showCursor(); }
      },
      frame(dt) {
        if (!playing || !plan) return;
        cursor += (dt * (plan.end - plan.start)) / 24; // the whole hike in 24 s
        if (cursor >= plan.end - plan.start) stop();
        showCursor();
      },
      dockHeight: () => (route ? $("hike-dock").offsetHeight : 0),
      _test: { sunAt, sunCrossing, parseGPX, state: () => ({ route, path, plan, cursor }) },
    };
  };
})();
