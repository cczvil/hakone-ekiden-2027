/**
 * 真实 3D 地形交互地图引擎（基于开源 MapLibre GL JS + Terrarium DEM + 国土地理院航拍/色别高程图 + OpenFreeMap）
 * 支持双 DEM 源山体阴影、天空雾效、三底图即时切换、山势夸大调节、坡度/海拔热力路线、3D 山峰标高牌、
 * 连续低空跟拍与高程瓦片自检；如遇断网/无 WebGL/加载超时则自动回调降级到内置和风 SVG 地图。
 */

const MAPLIBRE_CSS_URLS = [
  "https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/4.7.1/maplibre-gl.css",
  "https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css",
];
const MAPLIBRE_JS_URLS = [
  "https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/4.7.1/maplibre-gl.js",
  "https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js",
];
const OPENFREEMAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";
const TERRARIUM_DEM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const GSI_SATELLITE = "https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg";
const GSI_RELIEF = "https://cyberjapandata.gsi.go.jp/xyz/relief/{z}/{x}/{y}.png";

const OUTBOUND_LEG_KM_RANGES = {
  1: [0.0, 21.3],
  2: [21.3, 44.4],
  3: [44.4, 65.8],
  4: [65.8, 86.7],
  5: [86.7, 107.5],
};

function approxHakoneElevation(km) {
  if (km <= 21.3) return 6;
  if (km <= 35.5) return 6 + ((km - 21.3) / 14.2) * 52;
  if (km <= 44.4) return 58 + ((km - 35.5) / 8.9) * 10;
  if (km <= 65.8) return Math.max(6, 68 - ((km - 44.4) / 21.4) * 62);
  if (km <= 86.7) return 6 + ((km - 65.8) / 20.9) * 22;
  if (km <= 103.0) return 28 + ((km - 86.7) / 16.3) * 846;
  return Math.max(725, 874 - ((km - 103.0) / 4.5) * 149);
}

function loadStylesheet(href) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`link[href="${href}"]`)) {
      resolve();
      return;
    }
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.onload = resolve;
    link.onerror = () => reject(new Error("MapLibre CSS 加载失败"));
    document.head.appendChild(link);
  });
}

function loadScript(src, timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    if (window.maplibregl) {
      resolve(window.maplibregl);
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    const timer = setTimeout(() => {
      script.remove();
      reject(new Error("MapLibre JS 加载超时"));
    }, timeoutMs);
    script.onload = () => {
      clearTimeout(timer);
      if (window.maplibregl) resolve(window.maplibregl);
      else reject(new Error("MapLibre 全局对象未就绪"));
    };
    script.onerror = () => {
      clearTimeout(timer);
      reject(new Error("MapLibre JS 加载失败"));
    };
    document.head.appendChild(script);
  });
}

async function loadStylesheetWithFallback(urls) {
  let lastErr = new Error("MapLibre CSS 加载失败");
  for (const href of urls) {
    try {
      await loadStylesheet(href);
      return;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

async function loadScriptWithFallback(urls, timeoutMs = 9000) {
  let lastErr = new Error("MapLibre JS 加载失败");
  for (const src of urls) {
    try {
      return await loadScript(src, timeoutMs);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

function haversineKm(a, b) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

function bearingBetween(a, b) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const toDeg = (rad) => (rad * 180) / Math.PI;
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const dLon = toRad(b[0] - a[0]);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

function lerpAngle(from, to, t) {
  const delta = ((to - from + 540) % 360) - 180;
  return (from + delta * t + 360) % 360;
}

function destPointKm(coord, bearingDeg, distKm) {
  const R = 6371;
  const brng = (bearingDeg * Math.PI) / 180;
  const d = distKm / R;
  const lat1 = (coord[1] * Math.PI) / 180;
  const lon1 = (coord[0] * Math.PI) / 180;
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(brng));
  const lon2 = lon1 + Math.atan2(Math.sin(brng) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return [(lon2 * 180) / Math.PI, (lat2 * 180) / Math.PI];
}

function buildArcCache(geo) {
  const cache = new Map();
  for (const feat of geo.features || []) {
    const coords = feat.geometry?.coordinates || [];
    if (!coords.length) continue;
    const cum = new Float64Array(coords.length);
    let total = 0;
    for (let i = 1; i < coords.length; i++) {
      total += haversineKm(coords[i - 1], coords[i]);
      cum[i] = total;
    }
    cache.set(feat.properties.routeIndex, { coords, cum, total });
  }
  return cache;
}

function sampleArcByRatio(arc, ratio) {
  if (!arc || !arc.coords.length) return [139.42, 35.43];
  const clamped = Math.max(0, Math.min(1, ratio));
  if (clamped <= 0) return arc.coords[0];
  if (clamped >= 1) return arc.coords[arc.coords.length - 1];
  const target = clamped * arc.total;
  let lo = 1;
  let hi = arc.cum.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arc.cum[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  const seg = Math.max(1e-9, arc.cum[lo] - arc.cum[lo - 1]);
  const t = (target - arc.cum[lo - 1]) / seg;
  const a = arc.coords[lo - 1];
  const b = arc.coords[lo];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function buildRouteSegmentsGeoJson(geo, getElevationFn) {
  const features = [];
  for (const feat of geo.features || []) {
    const coords = feat.geometry?.coordinates || [];
    if (coords.length < 2) continue;
    const { routeIndex, outboundLeg, inboundLeg, name, elevations } = feat.properties || {};
    const hasExactElevs = Array.isArray(elevations) && elevations.length === coords.length;
    const [kmStart, kmEnd] = OUTBOUND_LEG_KM_RANGES[outboundLeg] || [0, 20];
    const cum = [0];
    let total = 0;
    for (let i = 1; i < coords.length; i++) {
      total += haversineKm(coords[i - 1], coords[i]);
      cum.push(total);
    }
    const safeTotal = Math.max(1e-6, total);
    for (let i = 1; i < coords.length; i++) {
      let elevM;
      if (hasExactElevs) {
        elevM = (Number(elevations[i - 1]) + Number(elevations[i])) / 2;
      } else {
        const midRatio = (cum[i - 1] + cum[i]) / 2 / safeTotal;
        const midKm = kmStart + midRatio * (kmEnd - kmStart);
        elevM = approxHakoneElevation(midKm);
        if (typeof getElevationFn === "function") {
          const val = Number(getElevationFn("outbound", midKm));
          if (Number.isFinite(val)) elevM = val;
        }
      }
      features.push({
        type: "Feature",
        properties: {
          routeIndex,
          outboundLeg,
          inboundLeg,
          name,
          elevM: Math.round(elevM),
        },
        geometry: {
          type: "LineString",
          coordinates: [coords[i - 1], coords[i]],
        },
      });
    }
  }
  return { type: "FeatureCollection", features };
}

function parseGapSeconds(gapStr) {
  const s = String(gapStr ?? "").trim();
  if (!s) return null;
  if (/领跑|领先|并列/.test(s)) return 0;
  const mmss = s.match(/^\+?\s*(\d{1,2})\s*[:：分]\s*(\d{1,2})/);
  if (mmss) return Number(mmss[1]) * 60 + Number(mmss[2]);
  const secOnly = s.match(/^\+?\s*(\d{1,3})\s*秒/);
  if (secOnly) return Number(secOnly[1]);
  return null;
}

function findAnchorId(layers, ids, fallbackSymbol = false) {
  for (const id of ids) {
    if (layers.some((l) => l.id === id)) return id;
  }
  if (fallbackSymbol) {
    const sym = layers.find((l) => l.type === "symbol");
    return sym ? sym.id : undefined;
  }
  return undefined;
}

export class Hakone3DMap {
  constructor(containerId, routeGeoJson, callbacks = {}) {
    this.containerId = containerId;
    this.geo = routeGeoJson;
    this.onSelectLeg = callbacks.onSelectLeg || (() => {});
    this.onSelectNode = callbacks.onSelectNode || (() => {});
    this.onReady = callbacks.onReady || (() => {});
    this.onError = callbacks.onError || (() => {});
    this.getElevation = callbacks.getElevation || null;
    this.onFollowChange = callbacks.onFollowChange || (() => {});
    this.onStatusChange = callbacks.onStatusChange || (() => {});

    this.map = null;
    this.ready = false;
    this.initializing = false;
    this.day = "outbound";
    this.activeLeg = 1;
    this.basemap = "vector"; // "vector" | "satellite" | "relief"
    this.exaggeration = 2.6;
    this.routeColorMode = "elevation"; // "elevation" | "leg"
    this.autoFollow = false;
    this.followFlyingUntil = 0;
    this.lastFollowFrameMs = 0;
    this.smoothedBearing = -115;
    this.camCenter = null;
    this.camZoom = 12.4;
    this.camPitch = 56;
    this.camBearing = -115;
    this.arcCache = buildArcCache(routeGeoJson);
    this.lastLeadTeamId = "";
    this.lastLeadLabelText = "";

    this.demErrorCount = 0;
    this.demVerified = false;
    this.demCheckTimer = null;
    this.demCheckAttempts = 0;

    this.runnerMarkers = [];
    this.lastLeadCoords = [139.76442, 35.6875];
    this.lastLeadKm = 0;
    this.lastRoutePaths = null;
  }

  async init() {
    if (this.ready || this.initializing) return this.ready;
    this.initializing = true;
    try {
      const container = document.getElementById(this.containerId);
      if (!container) throw new Error("找不到 3D 地图容器");

      const testCanvas = document.createElement("canvas");
      const gl = testCanvas.getContext("webgl") || testCanvas.getContext("experimental-webgl");
      if (!gl) throw new Error("当前浏览器不支持 WebGL");

      await Promise.all([
        loadStylesheetWithFallback(MAPLIBRE_CSS_URLS),
        loadScriptWithFallback(MAPLIBRE_JS_URLS, 9000),
      ]);
      const ml = window.maplibregl;
      const initCam = this.geo.cameras.topdown || this.geo.cameras.overview;

      this.map = new ml.Map({
        container,
        style: OPENFREEMAP_STYLE,
        center: initCam.center,
        zoom: initCam.zoom,
        pitch: initCam.pitch,
        bearing: initCam.bearing,
        maxPitch: 82,
        attributionControl: false,
      });

      const collapseMobileAttrib = () => {
        if (window.innerWidth > 680) return;
        const attribEl = container.querySelector(".maplibregl-ctrl-attrib");
        attribEl?.classList.remove("maplibregl-compact-show");
        attribEl?.removeAttribute("open");
      };
      this.map.addControl(new ml.AttributionControl({ compact: true }), "bottom-right");
      this.map.addControl(new ml.NavigationControl({ visualizePitch: true }), "top-right");
      collapseMobileAttrib();
      this.map.once("load", collapseMobileAttrib);
      setTimeout(collapseMobileAttrib, 400);

      this.map.on("error", (ev) => {
        const srcId = ev?.sourceId || "";
        const msg = String(ev?.error?.message || ev?.error || "");
        if (srcId === "terrain-dem" || srcId === "hillshade-dem" || msg.includes("terrarium") || msg.includes("elevation-tiles")) {
          this.demErrorCount += 1;
        }
      });

      const loadFailed = new Promise((_, reject) => {
        const timer = setTimeout(() => reject(new Error("3D 地图瓦片加载超时")), 16000);
        this.map.once("style.load", () => clearTimeout(timer));
      });

      await Promise.race([
        new Promise((resolve) => this.map.once("style.load", resolve)),
        loadFailed,
      ]);

      const layers = this.map.getStyle()?.layers || [];
      const waterAnchor = findAnchorId(layers, ["waterway_tunnel", "water"]);
      const waterFillAnchor = findAnchorId(layers, ["water"]);
      const labelAnchor = findAnchorId(layers, ["boundary_3", "waterway_line_label"], true);

      // 双 DEM 源：terrain-dem 负责 3D 地形网格，hillshade-dem 负责锐利山体阴影
      if (!this.map.getSource("terrain-dem")) {
        this.map.addSource("terrain-dem", {
          type: "raster-dem",
          tiles: [TERRARIUM_DEM],
          tileSize: 256,
          encoding: "terrarium",
          maxzoom: 14,
        });
      }
      if (!this.map.getSource("hillshade-dem")) {
        this.map.addSource("hillshade-dem", {
          type: "raster-dem",
          tiles: [TERRARIUM_DEM],
          tileSize: 256,
          encoding: "terrarium",
          maxzoom: 14,
        });
      }
      this.map.setTerrain({ source: "terrain-dem", exaggeration: this.exaggeration });

      // 天空渐变与远景大气雾效
      if (typeof this.map.setSky === "function") {
        try {
          this.map.setSky({
            "sky-color": "#74B3E8",
            "sky-horizon-blend": 0.52,
            "horizon-color": "#E6F0F8",
            "horizon-fog-blend": 0.48,
            "fog-color": "#D9E6F2",
            "fog-ground-blend": 0.22,
          });
        } catch {
          // 兼容不支持天空属性的渲染环境
        }
      }

      // 国土地理院色别高程地形图（放在水域/道路下层）
      this.map.addSource("gsi-relief", {
        type: "raster",
        tiles: [GSI_RELIEF],
        tileSize: 256,
        maxzoom: 15,
        attribution: "国土地理院",
      });
      this.map.addLayer(
        {
          id: "relief-basemap",
          type: "raster",
          source: "gsi-relief",
          layout: { visibility: this.basemap === "relief" ? "visible" : "none" },
          paint: { "raster-opacity": 0.96, "raster-contrast": 0.08 },
        },
        waterAnchor
      );

      // 独立山体阴影层（放在水面图层之下，让陆地山脊明暗锐利而海面干净）
      this.map.addLayer(
        {
          id: "terrain-hillshade",
          type: "hillshade",
          source: "hillshade-dem",
          paint: {
            "hillshade-exaggeration": 0.85,
            "hillshade-shadow-color": "#1E293B",
            "hillshade-highlight-color": "#FFFBEB",
            "hillshade-accent-color": "#475569",
            "hillshade-illumination-direction": 315,
            "hillshade-illumination-anchor": "map",
          },
        },
        waterFillAnchor
      );

      // 国土地理院高清航拍实景（覆盖街区色块，保留边界/地名标签/赛道线在上）
      this.map.addSource("gsi-satellite", {
        type: "raster",
        tiles: [GSI_SATELLITE],
        tileSize: 256,
        maxzoom: 18,
        attribution: "国土地理院",
      });
      this.map.addLayer(
        {
          id: "satellite-basemap",
          type: "raster",
          source: "gsi-satellite",
          layout: { visibility: this.basemap === "satellite" ? "visible" : "none" },
          paint: {
            "raster-opacity": 0.97,
            "raster-contrast": 0.06,
            "raster-saturation": 0.05,
          },
        },
        labelAnchor
      );

      // 赛道数据源：细分小段支持海拔/坡度热力渐变着色
      const segGeo = buildRouteSegmentsGeoJson(this.geo, this.getElevation);
      this.map.addSource("hakone-route-segments", {
        type: "geojson",
        data: segGeo,
      });

      this.map.addLayer({
        id: "route-active-glow",
        type: "line",
        source: "hakone-route-segments",
        layout: { "line-join": "round", "line-cap": "round" },
        filter: ["==", ["get", "outboundLeg"], this.activeLeg],
        paint: {
          "line-color": "#FDE047",
          "line-width": 10.5,
          "line-blur": 4,
          "line-opacity": 0.5,
        },
      });

      this.map.addLayer({
        id: "route-casing",
        type: "line",
        source: "hakone-route-segments",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": "#FFFFFF",
          "line-width": 7.5,
          "line-opacity": 0.92,
        },
      });

      this.map.addLayer({
        id: "route-line",
        type: "line",
        source: "hakone-route-segments",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": "#0F5C55",
          "line-width": 4.2,
          "line-opacity": 0.95,
        },
      });

      this.map.on("click", "route-line", (e) => {
        const feat = e.features?.[0];
        if (!feat) return;
        const leg = this.day === "outbound" ? feat.properties.outboundLeg : feat.properties.inboundLeg;
        this.onSelectLeg(Number(leg));
      });
      this.map.on("mouseenter", "route-line", () => {
        this.map.getCanvas().style.cursor = "pointer";
      });
      this.map.on("mouseleave", "route-line", () => {
        this.map.getCanvas().style.cursor = "";
      });

      // 用户手动拖动/旋转/缩放时自动解除低空跟拍
      const releaseFollow = (e) => {
        if (this.autoFollow && e?.originalEvent) {
          this.setAutoFollow(false);
        }
      };
      this.map.on("dragstart", releaseFollow);
      this.map.on("pitchstart", releaseFollow);
      this.map.on("rotatestart", releaseFollow);
      this.map.on("wheel", releaseFollow);

      // 3D 名峰标高牌（富士山、神山、驹岳、二子山、明神岳、大山等；次峰按缩放层级显隐避免全景堆叠）
      const peakItems = [];
      for (const peak of this.geo.peaks || []) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `ml-peak-pin${peak.featured ? " is-featured" : ""}`;
        btn.innerHTML = `<span class="peak-tri">▲</span><span class="peak-name">${peak.name}</span><span class="peak-elev">${peak.elevM}m</span>`;
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          this.setAutoFollow(false);
          const cam = peak.camera || {
            center: peak.coords,
            zoom: 11.8,
            pitch: 66,
            bearing: -95,
          };
          this.map.flyTo({ ...cam, duration: 1100 });
        });
        new ml.Marker({ element: btn, anchor: "bottom" }).setLngLat(peak.coords).addTo(this.map);
        if (peak.minZoom) peakItems.push({ el: btn, minZoom: peak.minZoom });
      }
      const syncPeakVisibility = () => {
        const z = this.map.getZoom();
        for (const item of peakItems) {
          item.el.classList.toggle("is-zoom-hidden", z < item.minZoom);
        }
      };
      syncPeakVisibility();
      this.map.on("zoomend", syncPeakVisibility);

      // 7 个中继所 / 地标交互标记（最高点 874m 在远景下也避让芦之湖）
      const lmItems = [];
      for (const lm of this.geo.landmarks || []) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ml-landmark-pin";
        const dotCls = lm.key === "peak"
          ? "pin-dot is-peak"
          : ((lm.key === "otemachi" || lm.key === "ashinoko") ? "pin-dot is-terminal" : "pin-dot");
        btn.innerHTML = `<span class="${dotCls}"></span><span class="pin-txt">${lm.name}</span>`;
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          this.onSelectNode(lm.key);
        });
        new ml.Marker({ element: btn, anchor: "bottom" }).setLngLat(lm.coords).addTo(this.map);
        if (lm.key === "peak") lmItems.push({ el: btn, minZoom: 10.6 });
      }
      const syncLmVisibility = () => {
        const z = this.map.getZoom();
        for (const item of lmItems) {
          item.el.classList.toggle("is-zoom-hidden", z < item.minZoom);
        }
      };
      syncLmVisibility();
      this.map.on("zoomend", syncLmVisibility);

      // 10 个追踪点池：常规/实时模式显示前 3 名，2026 前十回放模式显示全部 10 队（#1 保留领跑胶囊，#2–10 纯色点，悬停/点击显示详情）
      for (let i = 0; i < 10; i++) {
        const el = document.createElement("div");
        el.className = i === 0 ? "ml-runner-lead" : "ml-runner-chase";
        if (i === 0) {
          el.innerHTML = `<span class="ml-runner-tip"></span><span class="ml-runner-label">领跑</span><span class="ml-runner-core"></span>`;
        } else {
          el.innerHTML = `<span class="ml-runner-tip"></span><span class="ml-runner-pill"></span><span class="ml-runner-chase-dot"></span>`;
        }
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          const wasOpen = el.classList.contains("is-tip-open");
          this.runnerMarkers.forEach((rm) => rm.el.classList.remove("is-tip-open"));
          if (!wasOpen) el.classList.add("is-tip-open");
        });
        const marker = new ml.Marker({
          element: el,
          anchor: "center",
          opacityWhenCovered: "1",
        })
          .setLngLat(this.lastLeadCoords)
          .addTo(this.map);
        this.runnerMarkers.push({ marker, el, lastTip: "", lastColor: "" });
      }
      this.map.on("click", () => {
        this.runnerMarkers.forEach((rm) => rm.el.classList.remove("is-tip-open"));
      });
      this.map.on("resize", collapseMobileAttrib);
      const relayoutPills = () => this.layoutSpotlightPills();
      this.map.on("zoom", relayoutPills);
      this.map.on("moveend", relayoutPills);

      this.ready = true;
      this.initializing = false;
      this.setBasemap(this.basemap);
      this.updateActiveLegStyle(this.day, this.activeLeg);
      this.fitTopdown(0);
      syncPeakVisibility();
      syncLmVisibility();
      this.onStatusChange("高空俯瞰实时地图就绪 · 拖拽旋转或切 3D 视角", false);
      this.startDemVerification();
      this.onReady();
      return true;
    } catch (err) {
      this.initializing = false;
      this.ready = false;
      this.onError(err);
      return false;
    }
  }

  startDemVerification() {
    const check = () => {
      if (!this.map || !this.ready || this.demVerified) return;
      this.demCheckAttempts += 1;
      let elev = null;
      if (typeof this.map.queryTerrainElevation === "function") {
        try {
          elev = this.map.queryTerrainElevation([139.03866, 35.21767]);
        } catch {
          elev = null;
        }
      }
      if (elev !== null && Number.isFinite(elev) && elev > 200) {
        this.demVerified = true;
        if (this.demCheckTimer) {
          clearTimeout(this.demCheckTimer);
          this.demCheckTimer = null;
        }
        this.onStatusChange("高空俯瞰实时地图就绪 · 3D 地形已激活（874m / 3776m）", false);
        return;
      }
      if (this.demCheckAttempts >= 3 || (this.demErrorCount >= 3 && this.demCheckAttempts >= 2)) {
        if (elev === null || elev <= 10) {
          this.onStatusChange("地形高程瓦片加载受限（当前为平面底图，可切和风图）", true);
        }
      }
    };

    this.map.on("idle", check);
    this.demCheckTimer = setTimeout(check, 4500);
    setTimeout(check, 9000);
  }

  resize() {
    if (this.map && this.ready) {
      this.map.resize();
    }
  }

  setBasemap(mode) {
    if (!["satellite", "relief", "vector"].includes(mode)) return;
    this.basemap = mode;
    if (!this.ready || !this.map) return;
    if (this.map.getLayer("satellite-basemap")) {
      this.map.setLayoutProperty("satellite-basemap", "visibility", mode === "satellite" ? "visible" : "none");
    }
    if (this.map.getLayer("relief-basemap")) {
      this.map.setLayoutProperty("relief-basemap", "visibility", mode === "relief" ? "visible" : "none");
    }
    if (this.map.getLayer("terrain-hillshade")) {
      const hsExag = mode === "relief" ? 0.72 : (mode === "vector" ? 0.68 : 0.85);
      this.map.setPaintProperty("terrain-hillshade", "hillshade-exaggeration", hsExag);
    }
  }

  getRouteBounds() {
    let minLng = Infinity;
    let maxLng = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (const feat of this.geo.features || []) {
      for (const pt of feat.geometry?.coordinates || []) {
        if (pt[0] < minLng) minLng = pt[0];
        if (pt[0] > maxLng) maxLng = pt[0];
        if (pt[1] < minLat) minLat = pt[1];
        if (pt[1] > maxLat) maxLat = pt[1];
      }
    }
    if (!Number.isFinite(minLng)) return null;
    return [[minLng, minLat], [maxLng, maxLat]];
  }

  fitTopdown(duration = 0) {
    if (!this.ready || !this.map) return;
    const bounds = this.getRouteBounds();
    if (!bounds) return;
    const isMobile = window.innerWidth <= 680;
    const padding = isMobile
      ? { top: 68, bottom: 64, left: 52, right: 56 }
      : { top: 64, bottom: 58, left: 74, right: 74 };
    this.map.fitBounds(bounds, {
      padding,
      pitch: 18,
      bearing: 0,
      maxZoom: 10.8,
      duration,
      essential: true,
    });
  }

  setExaggeration(val) {
    const num = Number(val);
    if (!Number.isFinite(num) || num <= 0) return;
    this.exaggeration = num;
    if (!this.ready || !this.map) return;
    this.map.setTerrain({ source: "terrain-dem", exaggeration: this.exaggeration });
  }

  setRouteColorMode(mode) {
    if (!["elevation", "leg"].includes(mode)) return;
    this.routeColorMode = mode;
    this.updateActiveLegStyle(this.day, this.activeLeg);
  }

  updateActiveLegStyle(day, activeLeg) {
    this.day = day;
    this.activeLeg = activeLeg;
    if (!this.ready || !this.map.getLayer("route-line")) return;
    const prop = day === "outbound" ? "outboundLeg" : "inboundLeg";

    if (this.map.getLayer("route-active-glow")) {
      this.map.setFilter("route-active-glow", ["==", ["get", prop], activeLeg]);
    }

    if (this.routeColorMode === "elevation") {
      this.map.setPaintProperty("route-line", "line-color", [
        "interpolate",
        ["linear"],
        ["get", "elevM"],
        0, "#0EA5A4",
        45, "#22C55E",
        120, "#F59E0B",
        380, "#F97316",
        720, "#DC2626",
      ]);
      this.map.setPaintProperty("route-line", "line-width", [
        "case",
        ["==", ["get", prop], activeLeg],
        5.6,
        4.0,
      ]);
      this.map.setPaintProperty("route-line", "line-opacity", [
        "case",
        ["==", ["get", prop], activeLeg],
        0.98,
        0.84,
      ]);
    } else {
      this.map.setPaintProperty("route-line", "line-color", [
        "case",
        ["==", ["get", prop], activeLeg],
        "#D70016",
        "#0F5C55",
      ]);
      this.map.setPaintProperty("route-line", "line-width", [
        "case",
        ["==", ["get", prop], activeLeg],
        5.6,
        4.0,
      ]);
      this.map.setPaintProperty("route-line", "line-opacity", 0.95);
    }
  }

  getCoordsForKm(day, km, routePaths) {
    const seg =
      routePaths[day].find((s) => km >= s.startKm && km <= s.endKm + 0.001) ||
      routePaths[day][routePaths[day].length - 1];
    const rIdx = Number(seg.pathId.replace("leg-path-", ""));
    const arc = this.arcCache.get(rIdx);
    if (!arc) return [139.42, 35.43];
    const localRatio = (km - seg.startKm) / Math.max(0.001, seg.endKm - seg.startKm);
    const ratio = seg.reverse ? 1 - localRatio : localRatio;
    return sampleArcByRatio(arc, ratio);
  }

  getCoordsAndBearingForKm(day, km, routePaths) {
    const coords = this.getCoordsForKm(day, km, routePaths);
    const maxKm = routePaths[day][routePaths[day].length - 1]?.endKm || 107.5;
    // 用稍宽的切线窗口平滑掉 5 区发卡弯的剧烈左右摆头
    const back = this.getCoordsForKm(day, Math.max(0, km - 0.55), routePaths);
    const ahead = this.getCoordsForKm(day, Math.min(maxKm, km + 0.65), routePaths);
    const dist = haversineKm(back, ahead);
    const bearing = dist > 0.05 ? bearingBetween(back, ahead) : this.smoothedBearing;
    return { coords, bearing };
  }

  sampleTerrainElev(coord) {
    if (!this.map || typeof this.map.queryTerrainElevation !== "function") return null;
    try {
      const val = this.map.queryTerrainElevation(coord);
      return val !== null && Number.isFinite(val) ? val : null;
    } catch {
      return null;
    }
  }

  // 计算不穿山、不被山脊遮挡的最佳低空跟拍视角
  computeClearFollowCamera(coords, rawBearing, km) {
    const baseElev = typeof this.getElevation === "function"
      ? Number(this.getElevation(this.day, km))
      : approxHakoneElevation(km);
    const isMountain = baseElev >= 110;
    const isHighMountain = baseElev >= 320;
    const targetZoom = isHighMountain ? 12.1 : (isMountain ? 12.25 : 12.5);
    let targetPitch = isHighMountain ? 46 : (isMountain ? 50 : 57);

    // 评估某个机位朝向是否有山体遮挡视线（数值越小越通透）
    const runnerRealElev = this.sampleTerrainElev(coords) ?? baseElev;
    const exag = this.exaggeration || 2.6;
    const scoreBearing = (candBearing, pitchDeg) => {
      const backBearing = (candBearing + 180) % 360;
      const tanElev = Math.tan(((90 - pitchDeg) * Math.PI) / 180);
      let worstBlock = -9999;
      for (const distKm of [0.65, 1.35, 2.2]) {
        const samplePt = destPointKm(coords, backBearing, distKm);
        const terrainElev = this.sampleTerrainElev(samplePt);
        if (terrainElev === null) continue;
        // 视线在 distKm 处的高度（含地形夸大系数）
        const sightElev = runnerRealElev + (distKm * 1000 * tanElev) / exag;
        const block = terrainElev - sightElev;
        if (block > worstBlock) worstBlock = block;
      }
      return worstBlock === -9999 ? 0 : worstBlock;
    };

    // 山区或视线受阻时，优先在 ±28° / ±56° / ±84° 中挑选最开阔的谷地侧视角
    let bestBearing = rawBearing;
    if (isMountain) {
      let bestScore = Infinity;
      for (const off of [0, 28, -28, 56, -56, 84, -84]) {
        const cand = (rawBearing + off + 360) % 360;
        const block = scoreBearing(cand, targetPitch);
        // 轻微惩罚过大偏转，避免镜头无故横甩
        const penalty = Math.max(0, block) + Math.abs(off) * 0.9;
        if (penalty < bestScore) {
          bestScore = penalty;
          bestBearing = cand;
        }
      }
      // 若最佳角度仍有山脊遮挡，自动抬高俯视角度（降低 pitch）越过山脊
      const finalBlock = scoreBearing(bestBearing, targetPitch);
      if (finalBlock > 40) {
        const lift = Math.min(12, Math.ceil((finalBlock - 40) / 35) * 3);
        targetPitch = Math.max(36, targetPitch - lift);
      }
    }

    return {
      center: coords,
      zoom: targetZoom,
      pitch: targetPitch,
      bearing: bestBearing,
    };
  }

  setAutoFollow(enabled) {
    const next = Boolean(enabled);
    if (this.autoFollow === next) return;
    this.autoFollow = next;
    this.onFollowChange(next);
    if (next && this.ready && this.map) {
      let rawBearing = this.smoothedBearing;
      if (this.lastRoutePaths) {
        rawBearing = this.getCoordsAndBearingForKm(this.day, this.lastLeadKm, this.lastRoutePaths).bearing;
      }
      const cam = this.computeClearFollowCamera(this.lastLeadCoords, rawBearing, this.lastLeadKm);
      this.smoothedBearing = cam.bearing;
      this.camCenter = [...cam.center];
      this.camZoom = cam.zoom;
      this.camPitch = cam.pitch;
      this.camBearing = cam.bearing;
      this.lastFollowFrameMs = performance.now();
      this.followFlyingUntil = performance.now() + 920;
      this.map.flyTo({
        ...cam,
        duration: 850,
        essential: true,
      });
    }
  }

  toggleAutoFollow() {
    this.setAutoFollow(!this.autoFollow);
    return this.autoFollow;
  }

  updateRunners(day, km, routePaths, mapRunners, teamMap, paceMinPerKm = 2.95, runOpts = {}) {
    if (!this.ready) return;
    this.lastRoutePaths = routePaths;
    this.lastLeadKm = km;

    const isLive = Boolean(runOpts.isLive);
    const isAutoGun = Boolean(runOpts.isAutoGun);
    const isFinished = Boolean(runOpts.isFinished);
    const finishTitle = runOpts.finishTitle || "冠军";
    const offsets = [0, -0.35, -0.75];
    const safePace = Math.max(2.2, Number(paceMinPerKm) || 2.95);
    const list = Array.isArray(mapRunners) ? mapRunners : [];
    for (let idx = 0; idx < this.runnerMarkers.length; idx++) {
      const m = this.runnerMarkers[idx];
      if (!m) continue;
      const tInfo = list[idx];
      if (!tInfo || (isAutoGun && idx > 0)) {
        m.el.style.display = "none";
        m.el.classList.remove("is-spotlight", "is-myteam");
        continue;
      }
      const isExtra = tInfo.kind === "spotlight" || tInfo.kind === "myteam";
      let targetKm = km;
      let shouldShow = true;
      if (idx > 0) {
        const gapSec = parseGapSeconds(tInfo?.gap);
        if (gapSec !== null) {
          const rankOrder = Number(tInfo.rank) || (idx + 1);
          const kmGap = gapSec === 0 ? 0.04 * Math.min(rankOrder, 4) : (gapSec / 60) / safePace;
          targetKm = Math.max(0, km - kmGap);
          shouldShow = km > 0.02;
        } else if (isExtra || isLive) {
          // 实时模式或热门校/主队无真实秒差时不编造落点
          shouldShow = false;
        } else {
          const off = offsets[idx] ?? -0.35 * idx;
          targetKm = Math.max(0, km + (km > Math.abs(off) ? off : 0));
          shouldShow = km > Math.abs(off) * 0.5;
        }
      }
      if (!shouldShow && (isExtra || isLive)) {
        m.el.style.display = "none";
        m.el.classList.remove("is-spotlight", "is-myteam");
        continue;
      }
      m.el.style.display = "";
      const coords = this.getCoordsForKm(day, targetKm, routePaths);
      m.marker.setLngLat(coords);
      if (idx === 0) this.lastLeadCoords = coords;
      const team = tInfo ? teamMap.get(tInfo.teamId) : null;
      const color = isAutoGun ? "#D70016" : (tInfo?.color || team?.tasuki?.primary || "#D70016");
      const teamLabel = tInfo?.shortName || team?.shortName || tInfo?.name || "集团";
      const displayRank = Number(tInfo?.rank) || (idx + 1);
      const tipText = isFinished && displayRank === 1
        ? `${finishTitle} · ${teamLabel}${tInfo?.time ? ` · ${tInfo.time}` : ""}${tInfo?.runnerName ? ` · ${tInfo.runnerName}` : ""}`
        : `第${displayRank}名 · ${teamLabel}${tInfo?.runnerName ? ` · ${tInfo.runnerName}` : ""}${tInfo?.gap ? ` · ${tInfo.gap}` : ""}`;
      if (m.lastTip !== tipText) {
        m.lastTip = tipText;
        const tipEl = m.el.querySelector(".ml-runner-tip");
        if (tipEl) tipEl.textContent = tipText;
        m.el.setAttribute("title", tipText);
      }
      if (idx === 0) {
        const nextLabel = isFinished
          ? `${finishTitle}：${teamLabel}${tInfo?.time ? ` · ${tInfo.time}` : ""}`
          : (isAutoGun
              ? `领先集团 · ${runOpts.legName || "1区"} ${km.toFixed(1)}km`
              : (tInfo?.runnerName
                  ? `领跑：${teamLabel} · ${tInfo.runnerName}`
                  : `领跑：${teamLabel}`));
        if (this.lastLeadTeamId !== color) {
          this.lastLeadTeamId = color;
          const core = m.el.querySelector(".ml-runner-core");
          if (core) core.style.background = color;
        }
        if (this.lastLeadLabelText !== nextLabel) {
          this.lastLeadLabelText = nextLabel;
          const label = m.el.querySelector(".ml-runner-label");
          if (label) label.textContent = nextLabel;
        }
        m.el.style.zIndex = "10";
      } else {
        const dot = m.el.querySelector(".ml-runner-chase-dot");
        if (dot && m.lastColor !== color) {
          m.lastColor = color;
          dot.style.background = color;
        }
        const badgeText = String(tInfo?.badgeText || "").trim();
        const showPill = Boolean(badgeText);
        m.el.classList.toggle("is-spotlight", showPill);
        m.el.classList.toggle("is-myteam", tInfo?.kind === "myteam");
        const pillEl = m.el.querySelector(".ml-runner-pill");
        if (pillEl) {
          if (showPill) {
            if (pillEl.textContent !== badgeText) pillEl.textContent = badgeText;
            pillEl.style.setProperty("--pill-color", color);
          } else if (pillEl.textContent) {
            pillEl.textContent = "";
          }
        }
        m.el.style.zIndex = tInfo?.kind === "myteam" ? "12" : (showPill ? "11" : "6");
        m.el.style.opacity = shouldShow ? "0.96" : "0";
      }
    }

    this.layoutSpotlightPills();
    this._stepFollowCamera(day, km, routePaths);
  }

  // 在总览缩放下自动避免焦点校小胶囊与「领跑」气泡重叠；放大或拉大秒差后自动贴回圆点上方
  layoutSpotlightPills() {
    if (!this.ready || !this.map || !this.runnerMarkers.length) return;
    const occupied = [];
    const lead = this.runnerMarkers[0];
    if (lead && lead.el.style.display !== "none") {
      const lp = this.map.project(lead.marker.getLngLat());
      const leadText = lead.el.querySelector(".ml-runner-label")?.textContent || "领跑";
      const lw = Math.max(76, Math.min(200, leadText.length * 10.5 + 22));
      occupied.push({ x1: lp.x - lw / 2 - 4, x2: lp.x + lw / 2 + 4, y1: lp.y - 40, y2: lp.y - 10 });
      occupied.push({ x1: lp.x - 10, x2: lp.x + 10, y1: lp.y - 10, y2: lp.y + 10 });
    }
    const intersects = (a, b) => !(a.x2 < b.x1 || a.x1 > b.x2 || a.y2 < b.y1 || a.y1 > b.y2);
    for (let idx = 1; idx < this.runnerMarkers.length; idx++) {
      const m = this.runnerMarkers[idx];
      if (!m || m.el.style.display === "none" || !m.el.classList.contains("is-spotlight")) continue;
      const pill = m.el.querySelector(".ml-runner-pill");
      if (!pill || !pill.textContent) continue;
      const p = this.map.project(m.marker.getLngLat());
      const w = Math.max(54, Math.min(130, pill.textContent.length * 9.5 + 16));
      const h = 19;
      const candidates = [
        { mode: "above", y1: p.y - 11 - h, y2: p.y - 11, val: 11 },
        { mode: "below", y1: p.y + 12, y2: p.y + 12 + h, val: 12 },
        { mode: "below", y1: p.y + 34, y2: p.y + 34 + h, val: 34 },
        { mode: "below", y1: p.y + 56, y2: p.y + 56 + h, val: 56 },
        { mode: "above-far", y1: p.y - 42 - h, y2: p.y - 42, val: 42 },
      ];
      let chosen = candidates[0];
      for (const c of candidates) {
        const box = { x1: p.x - w / 2 - 3, x2: p.x + w / 2 + 3, y1: c.y1, y2: c.y2 };
        if (!occupied.some((o) => intersects(box, o))) {
          chosen = c;
          break;
        }
      }
      const finalBox = { x1: p.x - w / 2 - 3, x2: p.x + w / 2 + 3, y1: chosen.y1, y2: chosen.y2 };
      occupied.push(finalBox);
      m.el.classList.toggle("is-pill-below", chosen.mode === "below");
      m.el.classList.toggle("is-pill-above-far", chosen.mode === "above-far");
      if (chosen.mode === "below") {
        m.el.style.setProperty("--pill-top", `${chosen.val}px`);
      } else if (chosen.mode === "above-far") {
        m.el.style.setProperty("--pill-bottom", `${chosen.val}px`);
      }
    }
  }

  // 2026 前十队真实竞速专用渲染：每队严格按各自真实公里数贴线定位
  updateReplayRunners(day, rankedItems, routePaths) {
    if (!this.ready || !rankedItems?.length) return;
    this.lastRoutePaths = routePaths;
    const leader = rankedItems[0];
    this.lastLeadKm = leader.km;

    for (let idx = 0; idx < this.runnerMarkers.length; idx++) {
      const m = this.runnerMarkers[idx];
      const item = rankedItems[idx];
      if (!m || !item) {
        if (m) {
          m.el.style.display = "none";
          m.el.classList.remove("is-spotlight", "is-myteam");
        }
        continue;
      }
      m.el.style.display = "";
      m.el.style.opacity = "1";
      m.el.classList.remove("is-spotlight", "is-myteam", "is-pill-below", "is-pill-above-far");
      const pillEl = m.el.querySelector(".ml-runner-pill");
      if (pillEl && pillEl.textContent) pillEl.textContent = "";
      const coords = this.getCoordsForKm(day, item.km, routePaths);
      m.marker.setLngLat(coords);
      if (idx === 0) this.lastLeadCoords = coords;

      const color = item.color || "#D70016";
      const tipText = `第${item.rank}名 · ${item.shortName} · ${item.runner}（${item.leg}区）· ${item.gapLabel}`;
      if (m.lastTip !== tipText) {
        m.lastTip = tipText;
        const tipEl = m.el.querySelector(".ml-runner-tip");
        if (tipEl) tipEl.textContent = tipText;
        m.el.setAttribute("title", tipText);
      }

      if (idx === 0) {
        const nextLabel = `领跑：${item.shortName} · ${item.runner}`;
        if (this.lastLeadTeamId !== color) {
          this.lastLeadTeamId = color;
          const core = m.el.querySelector(".ml-runner-core");
          if (core) core.style.background = color;
        }
        if (this.lastLeadLabelText !== nextLabel) {
          this.lastLeadLabelText = nextLabel;
          const label = m.el.querySelector(".ml-runner-label");
          if (label) label.textContent = nextLabel;
        }
        m.el.style.zIndex = "10";
      } else {
        const dot = m.el.querySelector(".ml-runner-chase-dot");
        if (dot && m.lastColor !== color) {
          m.lastColor = color;
          dot.style.background = color;
        }
        m.el.style.zIndex = String(Math.max(2, 9 - idx));
      }
    }

    this._stepFollowCamera(day, leader.km, routePaths);
  }

  _stepFollowCamera(day, km, routePaths) {
    // 丝滑指数阻尼无人机跟拍（每帧 jumpTo 无缝推进，彻底告别 easeTo 重启卡顿与山体穿模）
    const now = performance.now();
    if (this.autoFollow && now > this.followFlyingUntil) {
      const dtSec = Math.min(0.1, Math.max(0.008, (now - (this.lastFollowFrameMs || now)) / 1000));
      this.lastFollowFrameMs = now;
      const { coords, bearing: rawBearing } = this.getCoordsAndBearingForKm(day, km, routePaths);
      const targetCam = this.computeClearFollowCamera(coords, rawBearing, km);

      if (!this.camCenter || haversineKm(this.camCenter, targetCam.center) > 2.2) {
        // 大幅拖动滑块或切换往/复路时直接切到新领跑者，避免镜头慢飘跨越几十公里
        this.camCenter = [...targetCam.center];
        this.camZoom = targetCam.zoom;
        this.camPitch = targetCam.pitch;
        this.camBearing = targetCam.bearing;
        this.smoothedBearing = this.camBearing;
        this.map.jumpTo({
          center: this.camCenter,
          zoom: this.camZoom,
          pitch: this.camPitch,
          bearing: this.camBearing,
        });
        return;
      }

      const posK = 1 - Math.exp(-dtSec * 6.5);
      const angK = 1 - Math.exp(-dtSec * 2.2);
      const optK = 1 - Math.exp(-dtSec * 2.4);

      this.camCenter[0] += (targetCam.center[0] - this.camCenter[0]) * posK;
      this.camCenter[1] += (targetCam.center[1] - this.camCenter[1]) * posK;
      this.camBearing = lerpAngle(this.camBearing, targetCam.bearing, angK);
      this.camZoom += (targetCam.zoom - this.camZoom) * optK;
      this.camPitch += (targetCam.pitch - this.camPitch) * optK;
      this.smoothedBearing = this.camBearing;

      this.map.jumpTo({
        center: this.camCenter,
        zoom: this.camZoom,
        pitch: this.camPitch,
        bearing: this.camBearing,
      });
    }
  }

  flyToPreset(presetKey) {
    if (!this.ready || !this.map) return;
    if (presetKey === "follow") {
      this.toggleAutoFollow();
      return;
    }
    if (presetKey === "topdown") {
      this.setAutoFollow(false);
      this.fitTopdown(900);
      return;
    }
    this.setAutoFollow(false);
    const cam = this.geo.cameras?.[presetKey];
    if (!cam) return;
    this.map.flyTo({
      center: cam.center,
      zoom: cam.zoom,
      pitch: cam.pitch,
      bearing: cam.bearing,
      duration: 1200,
    });
  }
}
