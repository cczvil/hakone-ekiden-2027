/**
 * 真实 3D 地形交互地图引擎（对标 nagix/hakone-ekiden，基于开源 MapLibre GL JS + OpenFreeMap + Terrarium DEM）
 * 无 API Key、零费用；如遇断网/无 WebGL/加载超时则自动回调降级到内置和风 SVG 地图。
 */

const MAPLIBRE_CSS = "https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css";
const MAPLIBRE_JS = "https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js";
const OPENFREEMAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";
const TERRARIUM_DEM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";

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

function sampleLineByRatio(coords, ratio) {
  const clamped = Math.max(0, Math.min(1, ratio));
  if (coords.length === 0) return [139.42, 35.43];
  if (clamped <= 0) return coords[0];
  if (clamped >= 1) return coords[coords.length - 1];

  const cum = [0];
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    total += haversineKm(coords[i - 1], coords[i]);
    cum.push(total);
  }
  const target = clamped * total;
  for (let i = 1; i < cum.length; i++) {
    if (target <= cum[i]) {
      const seg = Math.max(1e-6, cum[i] - cum[i - 1]);
      const t = (target - cum[i - 1]) / seg;
      return [
        coords[i - 1][0] + (coords[i][0] - coords[i - 1][0]) * t,
        coords[i - 1][1] + (coords[i][1] - coords[i - 1][1]) * t,
      ];
    }
  }
  return coords[coords.length - 1];
}

export class Hakone3DMap {
  constructor(containerId, routeGeoJson, callbacks = {}) {
    this.containerId = containerId;
    this.geo = routeGeoJson;
    this.onSelectLeg = callbacks.onSelectLeg || (() => {});
    this.onSelectNode = callbacks.onSelectNode || (() => {});
    this.onReady = callbacks.onReady || (() => {});
    this.onError = callbacks.onError || (() => {});
    this.map = null;
    this.ready = false;
    this.initializing = false;
    this.day = "outbound";
    this.activeLeg = 1;
    this.runnerMarkers = [];
    this.lastLeadCoords = [139.7654, 35.6859];
  }

  async init() {
    if (this.ready || this.initializing) return this.ready;
    this.initializing = true;
    try {
      const container = document.getElementById(this.containerId);
      if (!container) throw new Error("找不到 3D 地图容器");

      // 快速检测 WebGL
      const testCanvas = document.createElement("canvas");
      const gl = testCanvas.getContext("webgl") || testCanvas.getContext("experimental-webgl");
      if (!gl) throw new Error("当前浏览器不支持 WebGL");

      await Promise.all([loadStylesheet(MAPLIBRE_CSS), loadScript(MAPLIBRE_JS)]);
      const ml = window.maplibregl;
      const ov = this.geo.cameras.overview;

      this.map = new ml.Map({
        container,
        style: OPENFREEMAP_STYLE,
        center: ov.center,
        zoom: ov.zoom,
        pitch: ov.pitch,
        bearing: ov.bearing,
        maxPitch: 78,
        attributionControl: true,
      });

      this.map.addControl(new ml.NavigationControl({ visualizePitch: true }), "top-right");

      const loadFailed = new Promise((_, reject) => {
        const timer = setTimeout(() => reject(new Error("3D 地图瓦片加载超时")), 8000);
        this.map.once("load", () => clearTimeout(timer));
        this.map.once("error", () => {
          // 忽略单个 DEM/瓦片偶发抖动，仅在未 ready 时超时降级
        });
      });

      await Promise.race([
        new Promise((resolve) => this.map.once("load", resolve)),
        loadFailed,
      ]);

      // 添加 Terrarium 3D DEM 地形
      if (!this.map.getSource("terrain-dem")) {
        this.map.addSource("terrain-dem", {
          type: "raster-dem",
          tiles: [TERRARIUM_DEM],
          tileSize: 256,
          encoding: "terrarium",
          maxzoom: 14,
        });
        this.map.setTerrain({ source: "terrain-dem", exaggeration: 1.5 });
      }

      // 添加真实路线 GeoJSON
      this.map.addSource("hakone-route", {
        type: "geojson",
        data: this.geo,
      });

      this.map.addLayer({
        id: "route-casing",
        type: "line",
        source: "hakone-route",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": "#FFFFFF",
          "line-width": 8.5,
          "line-opacity": 0.9,
        },
      });

      this.map.addLayer({
        id: "route-line",
        type: "line",
        source: "hakone-route",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": "#0F5C55",
          "line-width": 5,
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

      // 添加 7 个中继所 / 地标交互标记
      for (const lm of this.geo.landmarks) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ml-landmark-pin";
        btn.innerHTML = `<span class="pin-dot"></span><span class="pin-txt">${lm.name}</span>`;
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          this.onSelectNode(lm.key);
        });
        new ml.Marker({ element: btn, anchor: "bottom" }).setLngLat(lm.coords).addTo(this.map);
      }

      // 初始化 3 个追踪点（1/2/3 名）
      for (let i = 0; i < 3; i++) {
        const el = document.createElement("div");
        el.className = i === 0 ? "ml-runner-lead" : "ml-runner-chase";
        if (i === 0) {
          el.innerHTML = `<span class="ml-runner-label">领跑</span><span class="ml-runner-core"></span>`;
        }
        const marker = new ml.Marker({ element: el, anchor: "center" })
          .setLngLat(this.lastLeadCoords)
          .addTo(this.map);
        this.runnerMarkers.push({ marker, el });
      }

      this.ready = true;
      this.initializing = false;
      this.updateActiveLegStyle(this.day, this.activeLeg);
      this.onReady();
      return true;
    } catch (err) {
      this.initializing = false;
      this.ready = false;
      this.onError(err);
      return false;
    }
  }

  resize() {
    if (this.map && this.ready) {
      this.map.resize();
    }
  }

  updateActiveLegStyle(day, activeLeg) {
    this.day = day;
    this.activeLeg = activeLeg;
    if (!this.ready || !this.map.getLayer("route-line")) return;
    const prop = day === "outbound" ? "outboundLeg" : "inboundLeg";
    this.map.setPaintProperty("route-line", "line-color", [
      "case",
      ["==", ["get", prop], activeLeg],
      "#D70016",
      "#0F5C55",
    ]);
    this.map.setPaintProperty("route-line", "line-width", [
      "case",
      ["==", ["get", prop], activeLeg],
      7,
      4.5,
    ]);
  }

  getCoordsForKm(day, km, routePaths) {
    const seg = routePaths[day].find((s) => km >= s.startKm && km <= s.endKm + 0.001) || routePaths[day][routePaths[day].length - 1];
    const rIdx = Number(seg.pathId.replace("leg-path-", ""));
    const feat = this.geo.features.find((f) => f.properties.routeIndex === rIdx);
    if (!feat) return [139.42, 35.43];
    const localRatio = (km - seg.startKm) / Math.max(0.001, seg.endKm - seg.startKm);
    const ratio = seg.reverse ? 1 - localRatio : localRatio;
    return sampleLineByRatio(feat.geometry.coordinates, ratio);
  }

  updateRunners(day, km, routePaths, topTeams, teamMap) {
    if (!this.ready) return;
    const offsets = [0, -1.8, -3.4];
    offsets.forEach((off, idx) => {
      const m = this.runnerMarkers[idx];
      if (!m) return;
      const targetKm = Math.max(0, km + (km > Math.abs(off) ? off : 0));
      const coords = this.getCoordsForKm(day, targetKm, routePaths);
      m.marker.setLngLat(coords);
      if (idx === 0) this.lastLeadCoords = coords;
      const tInfo = topTeams[idx];
      const team = tInfo ? teamMap.get(tInfo.teamId) : null;
      const color = team?.tasuki?.primary || "#D70016";
      if (idx === 0) {
        const core = m.el.querySelector(".ml-runner-core");
        const label = m.el.querySelector(".ml-runner-label");
        if (core) core.style.background = color;
        if (label) {
          const teamLabel = team?.shortName || tInfo?.name || "集团";
          label.textContent = tInfo?.runnerName
            ? `领跑：${teamLabel} · ${tInfo.runnerName}`
            : `领跑：${teamLabel}`;
        }
      } else {
        m.el.style.background = color;
        m.el.style.opacity = km > Math.abs(off) * 0.5 ? "0.92" : "0";
      }
    });
  }

  flyToPreset(presetKey) {
    if (!this.ready || !this.map) return;
    const cam = this.geo.cameras[presetKey];
    if (!cam) return;
    const center = presetKey === "follow" ? this.lastLeadCoords : cam.center;
    this.map.flyTo({
      center,
      zoom: cam.zoom,
      pitch: cam.pitch,
      bearing: cam.bearing,
      duration: 1200,
    });
  }
}
