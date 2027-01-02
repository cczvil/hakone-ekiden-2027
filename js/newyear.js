/**
 * 「2027 新年驿传（第71回全日本实业团对抗驿传）」独立前端组件。
 * 视觉语言对标箱根驿传主站：全幅大片 Hero、深炭黑企业队横廊、宽松留白看点区、
 * 真实群马经纬度双引擎地图（MapLibre 3D 地形 + GeoJSON 真实投影矢量图）与毕业明星画廊。
 */

import { setSplitFlap } from "./flipclock.js?v=20270101l";
import { ensureShoesCatalog, renderShoeInlineChip, mountShoesShowcase } from "./shoes.js?v=20270102zb";

const NY_SPOTLIGHT_POOL = ["gmo", "toyota", "asahi", "honda", "fujitsu", "sg_holdings", "logisteed"];
const NY_LEG_STARS = {
  1: ["gmo", "toyota", "subaru", "sg_holdings", "logisteed"],
  2: ["logisteed", "fujitsu", "asahi", "sumitomo", "gmo"],
  3: ["toyota", "fujitsu", "honda", "logisteed", "gmo"],
  4: ["fujitsu", "toyota", "honda", "logisteed", "asahi"],
  5: ["gmo", "toyota", "asahi", "sg_holdings", "subaru"],
  6: ["fujitsu", "gmo", "toyota", "honda", "asahi"],
  7: ["gmo", "toyota", "honda", "asahi", "fujitsu"],
};

const SVG_NS = "http://www.w3.org/2000/svg";
const STYLE_ID = "ny-styles";
const POLL_INTERVAL_MS = 60_000;
const COURSE_URL = "./data/newyear-course.json?v=20270101l";
const LIVE_URL = "./data/newyear-live.json";
const GEO_URL = "./data/newyear-route-geojson.json?v=20270101l";
const RESULTS_URL = "./data/newyear-results-2027.json?v=20270101l";

const MAPLIBRE_CSS = "https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css";
const MAPLIBRE_JS = "https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js";
const OPENFREEMAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";
const TERRARIUM_DEM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const GSI_SATELLITE = "https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg";
const GSI_RELIEF = "https://cyberjapandata.gsi.go.jp/xyz/relief/{z}/{x}/{y}.png";

const MODE_LABELS = {
  pre_race: "赛前待机",
  live: "比赛中",
  finished: "已完赛",
};

const ALUMNI_FILTERS = [
  { key: "all", label: "全部明星" },
  { key: "2026", label: "2026 届应届首秀" },
  { key: "aoyama", label: "青山学院系" },
  { key: "komazawa", label: "驹泽系" },
  { key: "others", label: "早大 · 国学院 · 中央" },
];

const TOPIC_ITEMS = [
  {
    badge: "Pickup",
    meta: "1/1 当日换人已确认 · 5 区神仙打架",
    title: "黑田朝日、山川拓马、盐出翔太、山口智规四位 2026 届箱根新星齐聚 5 区",
    desc: "GMO 卫冕战 1/1 07:00 官宣换人：太田苍生空降 1 区顶替鹤川正也，5 区黑田朝日正面对撞丰田山川拓马、旭化成盐出翔太与 SG 控股山口智规，纯本土阵容冲连霸。",
    leg: 5,
  },
  {
    badge: "Pickup",
    meta: "新规首次分化 · 国际区间二选一",
    title: "富士通把外援基梅里押注 6 区，其余强队集中强攻 4 区",
    desc: "第 6 中继所迁至やまひろ群马工厂并缩短至 9.3 km；丰田、Logisteed、Honda、JR 东日本、SUBARU、SG 控股均在 4 区排外援，富士通率先押注 6 区发动后程奇袭。",
    leg: 6,
  },
  {
    badge: "",
    meta: "2 区本土王牌混战 · 1/1 最终名单已锁",
    title: "平林清澄、相泽晃、青木瑠郁、筱原幸太朗决战 21.9 km 最长 2 区",
    desc: "2 区汇聚多名本土王牌（含 Sanbelx 吉田响）；1/1 早间 10 强仅 GMO 做出 1 区换人（启用太田苍生），丰田田泽廉与吉居骏恭、旭化成葛西润均确认留替补未出赛。",
    leg: 2,
  },
];

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function svgEl(tag, attrs = {}, text = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (text !== null) node.textContent = text;
  return node;
}

function fmtCstFromStart(startTimeCst, addMinutes) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(startTimeCst || "08:15"));
  const baseMin = m ? Number(m[1]) * 60 + Number(m[2]) : 8 * 60 + 15;
  const total = baseMin + Math.round(addMinutes);
  return `${String(Math.floor(total / 60) % 24).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function isValidTimeCst(str) {
  const m = /^(\d{2}):(\d{2})$/.exec(String(str || "").trim());
  if (!m) return false;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59;
}

function isContainerVisible(el) {
  if (!el || !el.isConnected) return false;
  if (document.visibilityState !== "visible") return false;
  if (el.hidden || el.closest("[hidden]")) return false;
  return el.offsetParent !== null || el.getClientRects().length > 0;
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

function lerpBearing(from, to, t) {
  const delta = ((to - from + 540) % 360) - 180;
  return (from + delta * t + 360) % 360;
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

function buildNyRouteSegmentsGeoJson(geo) {
  const features = [];
  for (const feat of geo.features || []) {
    const coords = feat.geometry?.coordinates || [];
    if (coords.length < 2) continue;
    const { leg, name, startElevM = 80, endElevM = 80 } = feat.properties || {};
    const cum = [0];
    let total = 0;
    for (let i = 1; i < coords.length; i++) {
      total += haversineKm(coords[i - 1], coords[i]);
      cum.push(total);
    }
    const safeTotal = Math.max(1e-6, total);
    for (let i = 1; i < coords.length; i++) {
      const midRatio = (cum[i - 1] + cum[i]) / 2 / safeTotal;
      const elevM = Math.round(Number(startElevM) + midRatio * (Number(endElevM) - Number(startElevM)));
      features.push({
        type: "Feature",
        properties: { leg, name, elevM },
        geometry: { type: "LineString", coordinates: [coords[i - 1], coords[i]] },
      });
    }
  }
  return { type: "FeatureCollection", features };
}

function sampleLineByRatio(coords, ratio) {
  const clamped = Math.max(0, Math.min(1, ratio));
  if (!coords?.length) return [139.0604, 36.3907];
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
      else reject(new Error("MapLibre 未就绪"));
    };
    script.onerror = () => {
      clearTimeout(timer);
      reject(new Error("MapLibre JS 加载失败"));
    };
    document.head.appendChild(script);
  });
}

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
.ny-shell { color: var(--ink, #1A1D21); }
.ny-shell [hidden] { display: none !important; }

/* ========== 1. 全幅大片 Hero（对标箱根首页） ========== */
.ny-hero-visual {
  position: relative;
  min-height: 520px;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  background: #1A1D21;
}
.ny-hero-bg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 42%;
  transform: scale(1.01);
}
.ny-hero-scrim {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(16, 20, 26, 0.36) 0%, rgba(16, 20, 26, 0.56) 55%, rgba(16, 20, 26, 0.84) 100%);
}
.ny-festive-layer {
  position: absolute;
  inset: 0;
  z-index: 1;
  overflow: hidden;
  pointer-events: none;
}
.ny-mote {
  position: absolute;
  bottom: -14px;
  border-radius: 50%;
  background: radial-gradient(circle, #FFF7D6 0%, #FACC15 55%, rgba(245, 158, 11, 0) 100%);
  opacity: 0;
  animation: nyMoteFloat var(--ny-dur, 9s) linear var(--ny-delay, 0s) infinite;
}
@keyframes nyMoteFloat {
  0% { transform: translate3d(0, 0, 0) scale(0.8); opacity: 0; }
  18% { opacity: 0.72; }
  75% { opacity: 0.48; }
  100% { transform: translate3d(var(--ny-drift, 24px), -560px, 0) scale(1.2); opacity: 0; }
}
.ny-seal-badge {
  display: flex;
  width: fit-content;
  align-items: center;
  gap: 8px;
  padding: 4px 14px;
  border-radius: 999px;
  border: 1.5px solid #F0CC74;
  background: linear-gradient(135deg, rgba(180, 0, 26, 0.88) 0%, rgba(128, 0, 18, 0.92) 100%);
  color: #FFF4CC;
  font-family: var(--font-serif, Georgia, serif);
  font-size: 12.5px;
  font-weight: 800;
  letter-spacing: 0.14em;
  margin: 0 auto 14px;
  box-shadow: 0 4px 16px rgba(180, 0, 26, 0.38);
}
.ny-seal-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #FDE68A;
  box-shadow: 0 0 8px rgba(253, 230, 138, 0.9);
}
@media (prefers-reduced-motion: reduce) {
  .ny-mote { animation: none !important; opacity: 0; }
}
.ny-hero-content {
  position: relative;
  z-index: 2;
  max-width: 900px;
  width: 100%;
  padding: 96px 24px 64px;
  text-align: center;
  color: #FFFFFF;
}
.ny-hero-kicker {
  display: inline-flex;
  align-items: baseline;
  gap: 8px;
  font-size: 16px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.92);
  margin-bottom: 10px;
}
.ny-hero-kicker strong {
  font-family: var(--font-serif, Georgia, serif);
  font-size: clamp(28px, 3.8vw, 40px);
  color: #FFFFFF;
  line-height: 1;
}
.ny-hero-title {
  margin: 0 0 28px;
  font-family: var(--font-serif, Georgia, serif);
  font-size: clamp(26px, 4.4vw, 46px);
  font-weight: 800;
  line-height: 1.22;
  letter-spacing: 0.04em;
  color: #FFFFFF;
  text-shadow: 0 4px 20px rgba(0, 0, 0, 0.36);
}
.ny-cd-label {
  font-size: 12.5px;
  font-weight: 700;
  letter-spacing: 0.16em;
  color: var(--gold-light, #DFC278);
  margin-bottom: 12px;
}
.ny-cd-boxes {
  display: flex;
  justify-content: center;
  gap: 10px;
  margin-bottom: 16px;
}
.ny-cd-box {
  display: flex;
  align-items: baseline;
  gap: 4px;
}
.ny-cd-num {
  display: inline-block;
}
.ny-cd-unit {
  font-size: 13px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.85);
}
.ny-hero-sub {
  margin: 0 auto 28px;
  max-width: 680px;
  font-size: 14px;
  line-height: 1.7;
  color: rgba(255, 255, 255, 0.88);
}
.ny-hero-ctas {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 14px;
}
.ny-cta-outline {
  border: 1.5px solid rgba(255, 255, 255, 0.72);
  background: rgba(255, 255, 255, 0.08);
  color: #FFFFFF;
  border-radius: 999px;
  padding: 12px 24px;
  font-family: inherit;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
  backdrop-filter: blur(6px);
  transition: all 0.18s ease;
}
.ny-cta-outline:hover { background: rgba(255, 255, 255, 0.2); border-color: #FFFFFF; }
.ny-cta-red {
  border: none;
  background: var(--red, #D70016);
  color: #FFFFFF;
  border-radius: 999px;
  padding: 12px 28px;
  font-family: inherit;
  font-size: 14px;
  font-weight: 800;
  cursor: pointer;
  box-shadow: 0 8px 24px rgba(215, 0, 22, 0.35);
  transition: all 0.18s ease;
}
.ny-cta-red:hover { background: var(--red-dark, #B00012); transform: translateY(-1px); }

/* ========== 2. 10 强实业团竖排彩色绶带横廊（对标箱根 .ntv-teams-band） ========== */
.ny-teams-band {
  background: var(--charcoal-2, #25282C);
  color: #FFFFFF;
  padding: 32px 0 36px;
  border-top: 3px solid var(--gold, #C59B43);
  border-bottom: 3px solid var(--gold-light, #DFC278);
  overflow: hidden;
}
.ny-band-inner {
  max-width: 1260px;
  margin: 0 auto;
  padding: 0 24px;
  position: relative;
}
.ny-band-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 22px;
  position: relative;
}
.ny-band-head h2 {
  margin: 0;
  font-family: var(--font-serif, Georgia, serif);
  font-size: clamp(18px, 2.2vw, 22px);
  font-weight: 800;
  letter-spacing: 0.04em;
  color: #FFFFFF;
}
.ny-band-head p {
  margin: 5px 0 0;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.72);
}
.ny-band-watermark {
  font-family: var(--font-serif, Georgia, serif);
  font-size: clamp(32px, 4.4vw, 52px);
  font-weight: 900;
  color: rgba(255, 255, 255, 0.06);
  line-height: 0.85;
  letter-spacing: 0.06em;
  user-select: none;
}
.ny-tasuki-track {
  display: flex;
  justify-content: space-between;
  gap: 14px;
  overflow-x: auto;
  scroll-behavior: smooth;
  padding: 10px 4px 6px;
  scrollbar-width: none;
}
.ny-tasuki-track::-webkit-scrollbar { display: none; }
.ny-tasuki-col {
  flex: 0 0 96px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}
.ny-tasuki-ribbon {
  position: relative;
  width: 96px;
  height: 212px;
  background: linear-gradient(180deg, var(--corp-color, #0066CC) 0%, var(--corp-dark, #003B7A) 100%);
  border: 6px solid var(--tasuki-border, #FFFFFF);
  border-radius: 10px;
  color: #FFFFFF;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 8px 4px;
  overflow: hidden;
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.34);
  transition: transform 0.18s ease, box-shadow 0.18s ease;
}
.ny-tasuki-ribbon::before {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg, rgba(255, 255, 255, 0.14) 0%, rgba(255, 255, 255, 0) 32%, rgba(0, 0, 0, 0.10) 100%);
  pointer-events: none;
}
.ny-tasuki-ribbon:hover {
  transform: translateY(-6px);
  box-shadow: 0 14px 28px rgba(0, 0, 0, 0.48);
}
.ny-tasuki-ribbon.active {
  outline: 3px solid #FACC15;
  outline-offset: 3px;
  transform: translateY(-6px);
  box-shadow: 0 16px 32px rgba(0, 0, 0, 0.55);
}
.ny-tasuki-vtext {
  position: relative;
  z-index: 1;
  writing-mode: vertical-rl;
  text-orientation: upright;
  font-family: var(--font-serif, Georgia, serif);
  font-size: 20px;
  font-weight: 800;
  letter-spacing: 0.16em;
  line-height: 1;
  color: #FFFFFF;
  text-shadow: 0 2px 6px rgba(0, 0, 0, 0.35);
}
.ny-tasuki-vtext.is-long { font-size: 16px; letter-spacing: 0.10em; }
.ny-tasuki-caption {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 2px;
  line-height: 1.25;
}
.ny-tasuki-sname {
  font-size: 12.5px;
  font-weight: 800;
  color: #FFFFFF;
  white-space: nowrap;
}
.ny-tasuki-stag {
  font-size: 11px;
  font-weight: 600;
  color: var(--gold-light, #DFC278);
  white-space: nowrap;
}
.ny-corp-spotlight {
  margin-top: 20px;
  background: linear-gradient(120deg, var(--corp-color, #0066CC) 0%, var(--corp-dark, #161A20) 100%);
  border: 1px solid rgba(255, 255, 255, 0.34);
  border-radius: 14px;
  padding: 18px 22px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px 20px;
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.3);
}
.ny-spot-main h3 { margin: 0 0 4px; font-size: 18px; color: #FFFFFF; }
.ny-spot-main small { color: rgba(255, 255, 255, 0.75); font-size: 12px; margin-left: 8px; }
.ny-spot-main p { margin: 0; font-size: 13.5px; color: rgba(255, 255, 255, 0.92); line-height: 1.55; }
.ny-spot-actions { display: flex; gap: 8px; }
.ny-spot-btn {
  border: 1px solid rgba(255, 255, 255, 0.5);
  background: rgba(0, 0, 0, 0.2);
  color: #FFFFFF;
  border-radius: 999px;
  padding: 7px 15px;
  font-size: 12.5px;
  font-weight: 700;
  font-family: inherit;
  cursor: pointer;
}
.ny-spot-btn.primary { background: #FFFFFF; color: var(--corp-dark, #1E2022); border-color: #FFFFFF; }
.ny-spot-btn:hover { opacity: 0.92; }
.ny-spot-lineup {
  width: 100%;
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
  padding-top: 10px;
  border-top: 1px solid rgba(255, 255, 255, 0.22);
}
.ny-spot-leg-cell {
  background: rgba(0, 0, 0, 0.22);
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 8px;
  padding: 6px 7px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.ny-spot-leg-cell span { font-size: 10px; color: rgba(255, 255, 255, 0.72); font-weight: 700; }
.ny-spot-leg-cell strong { font-size: 12.5px; color: #FFFFFF; font-weight: 800; line-height: 1.25; }
.ny-spot-reserves {
  width: 100%;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.85);
  line-height: 1.5;
}
.ny-spot-reserves strong { color: #FDE68A; margin-right: 6px; }

/* 10强7区官方出赛总表 */
.ny-lineup-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px 16px;
  margin-bottom: 16px;
}
.ny-entries-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 12px;
  border-radius: 999px;
  background: #ECFDF5;
  border: 1px solid #A7F3D0;
  color: #065F46;
  font-size: 12px;
  font-weight: 700;
}
.ny-matrix-wrap {
  background: #FFFFFF;
  border: 1px solid var(--border, #E5E7EB);
  border-radius: 16px;
  overflow-x: auto;
  box-shadow: var(--shadow-sm, 0 2px 10px rgba(26, 29, 33, 0.05));
}
.ny-matrix-table {
  width: 100%;
  min-width: 860px;
  border-collapse: collapse;
  font-size: 12.5px;
}
.ny-matrix-table th {
  background: var(--charcoal, #1E2022);
  color: #F8FAFC;
  padding: 10px 8px;
  text-align: left;
  font-weight: 700;
  white-space: nowrap;
}
.ny-matrix-table th small {
  display: block;
  font-size: 10px;
  font-weight: 500;
  color: #CBD5E1;
}
.ny-matrix-table td {
  padding: 9px 8px;
  border-bottom: 1px solid var(--border, #E5E7EB);
  vertical-align: top;
  line-height: 1.35;
}
.ny-matrix-table tr:last-child td { border-bottom: none; }
.ny-matrix-table tbody tr:hover { background: #F8FAFC; }
.ny-mx-team {
  display: flex;
  align-items: center;
  gap: 7px;
  font-weight: 800;
  color: var(--ink, #1A1D21);
  white-space: nowrap;
}
.ny-mx-bar {
  width: 4px;
  height: 22px;
  border-radius: 3px;
  flex-shrink: 0;
}
.ny-mx-bib {
  font-size: 10px;
  color: var(--ink-soft, #7E8792);
  font-weight: 600;
  display: block;
}
.ny-mx-runner { font-weight: 700; color: var(--ink, #1A1D21); white-space: nowrap; }
.ny-mx-runner.is-star { color: var(--red, #D70016); }
.ny-intl-tag {
  display: inline-block;
  margin-left: 3px;
  padding: 0 4px;
  border-radius: 4px;
  background: #FEF3C7;
  color: #92400E;
  font-size: 9.5px;
  font-weight: 800;
  vertical-align: 1px;
}
.ny-mx-res {
  font-size: 11px;
  color: var(--ink-muted, #525B66);
  min-width: 150px;
}
.ny-leg-runners-box {
  border-top: 1px dashed var(--border, #E5E7EB);
  padding-top: 11px;
}
.ny-leg-runners-title {
  font-size: 11.5px;
  font-weight: 800;
  color: var(--ink-muted, #525B66);
  margin-bottom: 7px;
  display: flex;
  justify-content: space-between;
}
.ny-leg-runners-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px;
}
.ny-leg-runner-chip {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 4px 7px;
  border-radius: 7px;
  background: var(--surface, #F7F8FA);
  border: 1px solid var(--border, #E5E7EB);
  font-size: 11.5px;
  min-width: 0;
}
.ny-leg-runner-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
}
.ny-leg-runner-team { color: var(--ink-soft, #7E8792); font-size: 10.5px; flex-shrink: 0; }
.ny-leg-runner-name { font-weight: 800; color: var(--ink, #1A1D21); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* ========== 3. 宽松留白正文容器 ========== */
.ny-page-wrap {
  max-width: 1260px;
  margin: 0 auto;
  padding: 52px 24px 68px;
  display: flex;
  flex-direction: column;
  gap: 64px;
}
.ny-sec-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 14px 20px;
  margin-bottom: 24px;
}
.ny-dot-label {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-muted, #525B66);
  margin-bottom: 8px;
}
.ny-dot-label .dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--red, #D70016);
}
.ny-dot-label.light { color: rgba(255, 255, 255, 0.9); }
.ny-h2 {
  margin: 0;
  font-family: var(--font-serif, Georgia, serif);
  font-size: clamp(24px, 3vw, 32px);
  font-weight: 800;
  line-height: 1.25;
  color: var(--ink, #1A1D21);
}
.ny-sec-note { font-size: 13px; color: var(--ink-soft, #7E8792); }

/* A. 三大看点（复刻官方 Topics 双栏） */
.ny-topics {
  display: grid;
  grid-template-columns: 280px minmax(0, 1fr);
  gap: 36px;
  align-items: start;
}
.ny-topics-left p {
  margin: 12px 0 0;
  font-size: 14px;
  line-height: 1.75;
  color: var(--ink-muted, #525B66);
}
.ny-topics-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.ny-pickup-row {
  position: relative;
  background: var(--surface, #F7F8FA);
  border: 1px solid var(--border, #E5E7EB);
  border-radius: 14px;
  padding: 20px 54px 20px 22px;
  cursor: pointer;
  transition: transform 0.16s ease, border-color 0.16s ease, background 0.16s ease;
}
.ny-pickup-row.is-pickup { background: #FDF3F4; border-color: #F4C7CC; }
.ny-pickup-row:hover { transform: translateX(3px); border-color: var(--red, #D70016); }
.ny-pickup-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 6px;
  font-size: 12px;
  color: var(--ink-muted, #525B66);
  font-weight: 700;
}
.ny-pickup-badge {
  background: var(--red, #D70016);
  color: #FFFFFF;
  font-size: 11px;
  font-weight: 800;
  padding: 2px 9px;
  border-radius: 999px;
}
.ny-pickup-row h3 {
  margin: 0 0 6px;
  font-size: 17px;
  font-weight: 800;
  color: var(--ink, #1A1D21);
}
.ny-pickup-row p {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.65;
  color: var(--ink-muted, #525B66);
}
.ny-row-arrow {
  position: absolute;
  right: 22px;
  top: 50%;
  transform: translateY(-50%);
  font-size: 18px;
  color: var(--red, #D70016);
  font-weight: 700;
}

/* B. 群马双引擎地图工作台（对标箱根 map-workbench） */
.ny-seg-control {
  display: inline-flex;
  background: var(--surface, #F7F8FA);
  border: 1px solid var(--border-strong, #CBD5E1);
  border-radius: 999px;
  padding: 3px;
}
.ny-seg-btn {
  border: none;
  background: transparent;
  padding: 6px 14px;
  border-radius: 999px;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--ink-muted, #525B66);
  cursor: pointer;
  transition: all 0.15s ease;
}
.ny-seg-btn.active { background: var(--charcoal, #1E2022); color: #FFFFFF; }

.ny-ticker {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px 16px;
  background: var(--charcoal, #1E2022);
  color: #FFFFFF;
  border-radius: 14px;
  padding: 12px 18px;
  margin-bottom: 18px;
}
.ny-ticker-left {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 13.5px;
}
.ny-pulse {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #FF4D5E;
  box-shadow: 0 0 0 0 rgba(255, 77, 94, 0.65);
  animation: nyDotPulse 1.8s infinite;
}
@keyframes nyDotPulse {
  0% { box-shadow: 0 0 0 0 rgba(255, 77, 94, 0.65); }
  70% { box-shadow: 0 0 0 8px rgba(255, 77, 94, 0); }
  100% { box-shadow: 0 0 0 0 rgba(255, 77, 94, 0); }
}
.ny-ticker-mode {
  font-size: 11px;
  font-weight: 800;
  background: var(--red, #D70016);
  color: #FFFFFF;
  padding: 2px 8px;
  border-radius: 4px;
}
.ny-ticker-mode.is-preview { background: var(--gold, #C59B43); color: #1A1D21; }
.ny-ticker-pill {
  font-size: 11.5px;
  color: #E2E8F0;
  background: rgba(255, 255, 255, 0.12);
  padding: 2px 8px;
  border-radius: 999px;
  font-variant-numeric: tabular-nums;
}
.ny-ticker-top3 { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
.ny-top3-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 9px 3px 5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
  font-size: 12px;
  font-weight: 700;
}
.ny-top3-rank {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  color: #FFFFFF;
}
.ny-top3-gap { font-size: 11px; color: #CBD5E1; font-weight: 500; font-variant-numeric: tabular-nums; }

.ny-map-workbench {
  display: grid;
  grid-template-columns: minmax(0, 2.1fr) minmax(290px, 1fr);
  gap: 18px;
  align-items: start;
}
.ny-map-frame {
  background: var(--white, #FFFFFF);
  border: 1px solid var(--border, #E5E7EB);
  border-radius: 18px;
  overflow: hidden;
  box-shadow: var(--shadow-sm, 0 2px 10px rgba(26, 29, 33, 0.06));
  min-width: 0;
  max-width: 100%;
}
.ny-cam-bar {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 9px 14px;
  background: var(--charcoal-2, #25282C);
  color: #E5E7EB;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 12px;
}
.ny-cam-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 10px;
}
.ny-cam-row-sub {
  padding-top: 6px;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
  justify-content: flex-start;
}
.ny-cam-row-sub[hidden], .ny-live-strip[hidden], .ny-live-lb[hidden], .ny-live-lb-pinned[hidden], .ny-live-lb-stars[hidden], .ny-live-lb-legend[hidden], .ny-lb-expand-btn[hidden], .ny-slider-row[hidden] { display: none !important; }
.ny-cam-right-tools { display: inline-flex; align-items: center; gap: 8px; margin-left: auto; flex-wrap: wrap; }
.ny-cam-sub-toggle {
  border: 1px solid rgba(255, 255, 255, 0.24);
  background: rgba(255, 255, 255, 0.08);
  color: #E5E7EB;
  border-radius: 999px;
  padding: 3px 10px;
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}
.ny-cam-sub-toggle:hover, .ny-cam-sub-toggle[aria-expanded="true"] {
  border-color: var(--gold-light, #E5C77A);
  color: var(--gold-light, #E5C77A);
  background: rgba(197, 155, 67, 0.14);
}
.ny-live-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
  padding: 7px 11px;
  border-radius: 9px;
  background: rgba(215, 0, 22, 0.06);
  border: 1px solid rgba(215, 0, 22, 0.18);
  color: #7F1D1D;
  font-size: 12px;
  font-weight: 600;
}
.ny-live-lb {
  padding: 10px 12px;
  border-radius: 12px;
  background: #FFFFFF;
  border: 1px solid var(--border, #E5E7EB);
  min-width: 0;
  max-width: 100%;
}
.ny-live-lb-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 10px;
  margin-bottom: 8px;
}
.ny-live-lb-title { display: inline-flex; align-items: baseline; flex-wrap: wrap; gap: 4px 8px; }
.ny-live-lb-head strong { color: var(--ink, #1A1D21); font-size: 13px; }
.ny-live-lb-meta { color: var(--ink-soft, #7E8792); font-size: 11px; }
.ny-live-lb-prerace {
  padding: 9px 11px;
  border-radius: 9px;
  background: var(--surface, #F7F8FA);
  border: 1px dashed var(--border-strong, #CBD5E1);
  font-size: 12px;
  line-height: 1.55;
  color: var(--ink-muted, #525B66);
}
.ny-live-lb-prerace strong { color: var(--ink, #1A1D21); }
.ny-live-lb-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px 10px;
}
.ny-live-lb-row {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  border-radius: 7px;
  background: #FFFFFF;
  border: 1px solid var(--border, #E5E7EB);
  font-size: 12px;
  min-width: 0;
}
.ny-live-lb-row.is-leader { background: #FFF5F6; border-color: #F4C0C6; }
.ny-live-lb-row.is-spotlight { border-color: rgba(15, 92, 85, 0.35); background: #F8FCFB; }
.ny-live-lb-rank {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10.5px;
  font-weight: 800;
  color: #FFFFFF;
  flex-shrink: 0;
}
.ny-live-lb-team { font-weight: 700; color: var(--ink, #1A1D21); white-space: nowrap; }
.ny-live-lb-tag {
  font-size: 10px;
  font-weight: 700;
  padding: 0 5px;
  border-radius: 999px;
  background: rgba(15, 92, 85, 0.12);
  color: #0F5C55;
  white-space: nowrap;
  flex-shrink: 0;
}
.ny-live-lb-runner {
  color: var(--ink-muted, #525B66);
  font-size: 11px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
  flex: 1;
}
.ny-live-lb-gap {
  font-size: 11px;
  font-weight: 700;
  color: var(--ink-muted, #525B66);
  white-space: nowrap;
  margin-left: auto;
  font-variant-numeric: tabular-nums;
}
.ny-live-lb-row.is-leader .ny-live-lb-gap { color: var(--red, #D70016); }
.ny-live-lb-pinned {
  margin-top: 7px;
  padding-top: 7px;
  border-top: 1px dashed var(--border-strong, #CBD5E1);
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.ny-live-lb-pinned-label { font-size: 10.5px; font-weight: 700; color: var(--ink-soft, #7E8792); }
.ny-live-lb-stars {
  margin-top: 7px;
  padding-top: 7px;
  border-top: 1px dashed var(--border, #E5E7EB);
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  max-width: 100%;
  overflow-x: auto;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
}
.ny-live-lb-stars::-webkit-scrollbar { display: none; }
.ny-live-lb-stars-label {
  font-size: 10.5px;
  font-weight: 700;
  color: var(--ink-soft, #7E8792);
  white-space: nowrap;
  flex-shrink: 0;
}
.ny-star-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--surface, #F7F8FA);
  border: 1px solid var(--border, #E5E7EB);
  font-size: 11px;
  color: var(--ink, #1A1D21);
  white-space: nowrap;
  flex-shrink: 0;
}
.ny-star-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex-shrink: 0;
}
.ny-star-sub {
  color: var(--ink-soft, #7E8792);
  font-size: 10.5px;
}
.ny-live-lb-legend { margin-top: 7px; font-size: 11px; color: var(--ink-soft, #7E8792); line-height: 1.45; }
@media (max-width: 640px) {
  .ny-live-lb-grid { grid-template-columns: 1fr; gap: 4px; }
  .ny-live-lb-row { padding: 4px 7px; font-size: 11.5px; }
}
.ny-chip-btn.is-xs { padding: 3px 9px; font-size: 11.5px; }
.ny-cam-group { display: inline-flex; align-items: center; flex-wrap: wrap; gap: 5px; }
.ny-cam-divider { width: 1px; height: 14px; background: rgba(255, 255, 255, 0.18); margin: 0 2px; }
.ny-cam-label { font-size: 11.5px; font-weight: 800; color: var(--gold-light, #E5C77A); margin-right: 3px; white-space: nowrap; }
.ny-cam-sub-label { font-size: 11px; font-weight: 700; color: #9CA3AF; margin-right: 2px; white-space: nowrap; }
.ny-cam-btn {
  border: 1px solid rgba(255, 255, 255, 0.25);
  background: transparent;
  color: #FFFFFF;
  border-radius: 999px;
  padding: 3px 10px;
  font-size: 12px;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
}
.ny-cam-btn.active, .ny-cam-btn:hover { background: var(--red, #D70016); border-color: var(--red, #D70016); color: #FFFFFF; }
.ny-cam-btn.is-follow-active {
  background: var(--red, #D70016);
  border-color: #FCA5A5;
  box-shadow: 0 0 0 3px rgba(215, 0, 22, 0.35);
  animation: nyDotPulse 1.8s infinite;
}
.ny-cam-sub-btn {
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.06);
  color: #E5E7EB;
  border-radius: 6px;
  padding: 2px 8px;
  font-family: inherit;
  font-size: 11.2px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.ny-cam-sub-btn:hover { border-color: rgba(255, 255, 255, 0.4); color: #FFFFFF; }
.ny-cam-sub-btn.active { background: var(--gold, #C59B43); border-color: var(--gold-light, #E5C77A); color: #1A1D21; font-weight: 800; }
.ny-3d-status { margin-left: auto; font-size: 11.5px; color: #9CA3AF; font-weight: 600; white-space: nowrap; }
.ny-3d-status.is-warn { color: #FBBF24; font-weight: 700; }

.ny-3d-wrap { position: relative; }
.ny-map-3d { width: 100%; height: 560px; background: #DCE7F2; }
.ny-3d-legend {
  position: absolute;
  left: 10px;
  bottom: 12px;
  z-index: 6;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 9px;
  border-radius: 999px;
  background: rgba(20, 24, 30, 0.72);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  border: 1px solid rgba(255, 255, 255, 0.16);
  color: #F8FAFC;
  min-width: 0;
  white-space: nowrap;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.22);
  pointer-events: none;
}
.ny-legend-kicker { font-size: 10px; font-weight: 800; color: #FDE68A; line-height: 1; }
.ny-legend-val { font-size: 10px; color: #E2E8F0; line-height: 1; font-variant-numeric: tabular-nums; }
.ny-legend-bar {
  display: inline-block;
  width: 64px;
  height: 5px;
  margin: 0;
  border-radius: 999px;
  background: linear-gradient(90deg, #0EA5A4 0%, #22C55E 32%, #F59E0B 72%, #EA580C 100%);
}
.ny-svg-wrap { width: 100%; background: #FAF8F3; }
.ny-map-svg { display: block; width: 100%; height: auto; }
.ny-leg-path {
  fill: none;
  stroke: var(--pine, #0F5C55);
  stroke-width: 5.5;
  stroke-linecap: round;
  stroke-linejoin: round;
  opacity: 0.78;
  cursor: pointer;
  transition: stroke 0.18s ease, stroke-width 0.18s ease, opacity 0.18s ease;
}
.ny-leg-path:hover { opacity: 1; stroke-width: 7; }
.ny-leg-path.is-active { stroke: var(--red, #D70016); stroke-width: 8; opacity: 1; }
.ny-leg-badge { cursor: pointer; }
.ny-runner-pulse {
  transform-box: fill-box;
  transform-origin: center;
  animation: nyRingPulse 2.1s ease-out infinite;
}
@keyframes nyRingPulse {
  0% { transform: scale(0.75); opacity: 0.5; }
  80% { transform: scale(1.85); opacity: 0; }
  100% { transform: scale(1.85); opacity: 0; }
}

.ny-preview-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 16px;
  background: #FEF3C7;
  border-bottom: 1px solid #F59E0B;
  color: #92400E;
  font-size: 12.5px;
  font-weight: 700;
}
.ny-controls {
  padding: 14px 18px 16px;
  background: var(--surface, #F7F8FA);
  border-top: 1px solid var(--border, #E5E7EB);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.ny-controls-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}
.ny-btn-group { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
.ny-chip-btn {
  border: 1px solid var(--border-strong, #CBD5E1);
  background: #FFFFFF;
  color: var(--ink-muted, #525B66);
  border-radius: 999px;
  padding: 5px 13px;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
}
.ny-chip-btn:hover { border-color: var(--red, #D70016); color: var(--red, #D70016); }
.ny-chip-btn.active { background: var(--charcoal, #1E2022); border-color: var(--charcoal, #1E2022); color: #FFFFFF; }
.ny-chip-btn.is-red { background: var(--red, #D70016); border-color: var(--red, #D70016); color: #FFFFFF; }
.ny-chip-btn.is-red:hover { background: var(--red-dark, #B00012); color: #FFFFFF; }
.ny-chip-btn.is-live-primary {
  display: inline-flex; align-items: center; gap: 6px;
  border-color: rgba(215, 0, 22, 0.42); color: var(--red, #D70016); background: #FFFFFF; font-weight: 800;
}
.ny-chip-btn.is-live-primary .ny-live-dot {
  width: 7px; height: 7px; border-radius: 50%; background: var(--red, #D70016); flex-shrink: 0;
}
.ny-chip-btn.is-live-primary.active {
  background: var(--red, #D70016); border-color: var(--red, #D70016); color: #FFFFFF;
  box-shadow: 0 2px 8px rgba(215, 0, 22, 0.24);
}
.ny-chip-btn.is-live-primary.active .ny-live-dot { background: #FFFFFF; animation: nyDotPulse 1.8s infinite; }
.ny-chip-btn.is-quiet {
  border-color: var(--border, #E5E7EB); background: #FFFFFF; color: var(--ink-muted, #525B66);
  font-size: 11.5px; padding: 4px 10px; font-weight: 600;
}
.ny-chip-btn.is-quiet:hover, .ny-chip-btn.is-quiet[aria-expanded="true"] {
  border-color: var(--border-strong, #CBD5E1); color: var(--ink, #1A1D21); background: #F1F5F9;
}
.ny-chip-btn.is-play {
  border-color: var(--border-strong, #CBD5E1); background: #FFFFFF; color: var(--ink, #1A1D21); font-weight: 700;
}
.ny-chip-btn.is-play:hover { border-color: var(--charcoal, #1E2022); background: var(--charcoal, #1E2022); color: #FFFFFF; }
.ny-sim-drawer {
  padding: 10px 12px; border-radius: 10px;
  background: #F8FAFC; border: 1px solid var(--border, #E5E7EB);
  display: flex; flex-direction: column; gap: 9px;
}
.ny-sim-drawer[hidden] { display: none !important; }
.ny-sim-drawer-bar {
  display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;
}
.ny-sim-clock {
  font-family: var(--font-serif, Georgia, serif);
  font-size: 19px;
  font-weight: 800;
  color: var(--red, #D70016);
  font-variant-numeric: tabular-nums;
}
.ny-slider-row { display: flex; align-items: center; gap: 10px; }
.ny-slider-row input[type="range"] { flex: 1; accent-color: var(--red, #D70016); cursor: pointer; }
.ny-slider-bound { font-size: 11.5px; color: var(--ink-muted, #525B66); white-space: nowrap; }
.ny-map-footnote { margin: 0; font-size: 12px; color: var(--ink-soft, #7E8792); line-height: 1.5; }

/* 右侧伴看侧栏 */
.ny-sidebar { display: flex; flex-direction: column; gap: 14px; position: sticky; top: 88px; }
.ny-leg-pills { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 7px; }
.ny-leg-pill {
  border: 1px solid var(--border-strong, #CBD5E1);
  background: #FFFFFF;
  border-radius: 10px;
  padding: 7px 4px;
  font-family: inherit;
  cursor: pointer;
  text-align: center;
  transition: all 0.15s ease;
}
.ny-leg-pill strong { display: block; font-size: 12.5px; color: var(--ink, #1A1D21); }
.ny-leg-pill span { font-size: 10.5px; color: var(--ink-soft, #7E8792); font-variant-numeric: tabular-nums; }
.ny-leg-pill.active { background: var(--red, #D70016); border-color: var(--red, #D70016); }
.ny-leg-pill.active strong, .ny-leg-pill.active span { color: #FFFFFF; }

.ny-leg-detail-card {
  background: #FFFFFF;
  border: 1px solid var(--border, #E5E7EB);
  border-radius: 16px;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  box-shadow: var(--shadow-sm, 0 2px 10px rgba(26, 29, 33, 0.05));
}
.ny-ld-kicker { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ny-ld-num {
  background: var(--charcoal, #1E2022);
  color: #FFFFFF;
  font-size: 12px;
  font-weight: 800;
  padding: 3px 10px;
  border-radius: 6px;
}
.ny-ld-nick {
  background: var(--red-soft, #FCEAED);
  color: var(--red, #D70016);
  font-size: 11.5px;
  font-weight: 700;
  padding: 3px 10px;
  border-radius: 999px;
}
.ny-ld-route {
  margin: 0;
  font-family: var(--font-serif, Georgia, serif);
  font-size: 19px;
  font-weight: 800;
  color: var(--ink, #1A1D21);
  line-height: 1.3;
}
.ny-ld-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.ny-stat-box {
  background: var(--surface, #F7F8FA);
  border: 1px solid var(--border, #E5E7EB);
  border-radius: 10px;
  padding: 9px 10px;
}
.ny-stat-box span { display: block; font-size: 10.5px; color: var(--ink-soft, #7E8792); }
.ny-stat-box strong { display: block; font-size: 13px; color: var(--ink, #1A1D21); margin-top: 2px; font-variant-numeric: tabular-nums; }
.ny-ld-summary { margin: 0; font-size: 13.5px; line-height: 1.7; color: var(--ink-muted, #525B66); }
.ny-lm-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 7px; }
.ny-lm-item {
  display: grid;
  grid-template-columns: 46px 1fr auto;
  align-items: center;
  gap: 8px;
  padding: 8px 11px;
  border-radius: 9px;
  background: var(--surface, #F7F8FA);
  font-size: 12.5px;
}
.ny-lm-time { font-weight: 800; color: var(--red, #D70016); font-variant-numeric: tabular-nums; }
.ny-lm-name { color: var(--ink, #1A1D21); font-weight: 600; }
.ny-lm-km { color: var(--ink-soft, #7E8792); font-variant-numeric: tabular-nums; font-size: 11.5px; }

/* C. 箱根毕业明星横幅 + 优雅画廊 */
.ny-alumni-banner {
  position: relative;
  border-radius: 20px;
  overflow: hidden;
  min-height: 265px;
  display: flex;
  align-items: flex-end;
  background: #1E2022;
  margin-bottom: 24px;
}
.ny-alumni-banner img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 42%;
}
.ny-alumni-scrim {
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg, rgba(20, 22, 26, 0.9) 0%, rgba(20, 22, 26, 0.65) 52%, rgba(20, 22, 26, 0.15) 100%);
}
.ny-alumni-banner-copy {
  position: relative;
  z-index: 2;
  padding: 32px 34px;
  max-width: 620px;
  color: #FFFFFF;
}
.ny-alumni-banner-copy h2 {
  margin: 0 0 8px;
  font-family: var(--font-serif, Georgia, serif);
  font-size: clamp(22px, 3vw, 30px);
  font-weight: 800;
  color: #FFFFFF;
}
.ny-alumni-banner-copy p {
  margin: 0;
  font-size: 14px;
  line-height: 1.65;
  color: rgba(255, 255, 255, 0.88);
}

.ny-filter-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px 16px;
  margin-bottom: 22px;
}
.ny-filter-pills { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.ny-search-input {
  min-width: 240px;
  border: 1px solid var(--border-strong, #CBD5E1);
  border-radius: 999px;
  padding: 7px 14px;
  font-size: 13px;
  font-family: inherit;
  background: #FFFFFF;
  color: var(--ink, #1A1D21);
}
.ny-alumni-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
}
.ny-alumni-card {
  background: linear-gradient(180deg, var(--ny-corp-tint, rgba(15, 92, 85, 0.08)) 0%, #FFFFFF 92px);
  border: 1px solid var(--border, #E5E7EB);
  border-top: 4px solid var(--ny-team-color, #0066CC);
  border-radius: 16px;
  padding: 18px 20px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  box-shadow: 0 3px 12px rgba(26, 29, 33, 0.04);
  transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
}
.ny-alumni-card:hover {
  transform: translateY(-3px);
  box-shadow: 0 12px 28px rgba(26, 29, 33, 0.10);
  border-color: var(--ny-team-color, #0066CC);
}
.ny-alumni-head {
  display: flex;
  align-items: center;
  gap: 14px;
}
.ny-avatar-wrap {
  position: relative;
  width: 74px;
  height: 74px;
  border-radius: 16px;
  overflow: hidden;
  flex-shrink: 0;
  border: 2.5px solid var(--ny-team-color, #0066CC);
  background: linear-gradient(135deg, var(--ny-team-color, #0066CC) 0%, var(--ny-team-dark, #1E2022) 100%);
  box-shadow: 0 6px 14px rgba(0, 0, 0, 0.12);
}
.ny-avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 16%;
  display: block;
}
.ny-avatar-fallback {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #FFFFFF;
  font-family: var(--font-serif, Georgia, serif);
  font-size: 24px;
  font-weight: 900;
}
.ny-alumni-info {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.ny-alumni-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.ny-runner-name {
  font-family: var(--font-serif, Georgia, serif);
  font-size: 20px;
  font-weight: 800;
  color: var(--ink, #1A1D21);
  line-height: 1.15;
}
.ny-grad-badge {
  font-size: 10.5px;
  font-weight: 800;
  padding: 2px 8px;
  border-radius: 999px;
  background: #FEF3C7;
  color: #92400E;
  white-space: nowrap;
}
.ny-grad-badge.is-rookie { background: var(--red-soft, #FCEAED); color: var(--red, #D70016); }
.ny-alumni-meta { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.ny-meta-tag {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  font-weight: 700;
  padding: 3px 9px;
  border-radius: 999px;
  background: #F4F5F7;
  color: var(--ink-muted, #525B66);
  border: 1px solid #E5E7EB;
}
.ny-meta-tag.is-corp {
  background: var(--ny-team-color, #0066CC);
  color: #FFFFFF;
  border-color: transparent;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.14);
}
.ny-alma-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--alma-color, #00995D);
  flex-shrink: 0;
}
.ny-alumni-note {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.65;
  color: var(--ink-muted, #525B66);
}
.ny-alumni-status {
  margin-top: auto;
  padding-top: 9px;
  border-top: 1px dashed var(--border, #E5E7EB);
  font-size: 11.5px;
  color: var(--ny-team-color, #0F5C55);
  font-weight: 700;
}

.ny-empty {
  grid-column: 1 / -1;
  padding: 28px;
  text-align: center;
  border: 1px dashed var(--border-strong, #CBD5E1);
  border-radius: 14px;
  color: var(--ink-muted, #525B66);
  font-size: 14px;
}

/* D. 隐藏式站长校准面板 */
.ny-calib-details {
  background: var(--surface-warm, #F6F3EC);
  border: 1.5px solid var(--pine, #0F5C55);
  border-radius: 16px;
  overflow: hidden;
}
.ny-calib-details summary {
  padding: 14px 18px;
  font-weight: 800;
  font-size: 14px;
  cursor: pointer;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
}
.ny-calib-hint { font-size: 12px; font-weight: 500; color: var(--ink-muted, #525B66); }
.ny-calib-body { padding: 16px 18px 20px; border-top: 1px solid var(--border, #E5E7EB); display: flex; flex-direction: column; gap: 12px; }
.ny-form-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
.ny-field { display: flex; flex-direction: column; gap: 4px; font-size: 12px; font-weight: 700; }
.ny-field.span-2 { grid-column: span 2; }
.ny-field input, .ny-field select { padding: 7px 10px; border-radius: 8px; border: 1px solid var(--border-strong, #CBD5E1); background: #FFFFFF; font-family: inherit; }
.ny-calib-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.ny-calib-msg { font-size: 12.5px; color: var(--pine, #0F5C55); font-weight: 700; }
.ny-calib-msg.is-err { color: var(--red, #D70016); }
.ny-json-preview { margin: 0; padding: 12px; background: var(--charcoal, #1E2022); color: #E5E7EB; border-radius: 8px; font-size: 12px; overflow-x: auto; max-height: 220px; }

/* E. 资料来源精简折叠 */
.ny-source-details {
  border: 1px solid var(--border, #E5E7EB);
  border-radius: 12px;
  background: var(--surface, #F7F8FA);
  padding: 12px 18px;
  font-size: 12.5px;
  color: var(--ink-muted, #525B66);
}
.ny-source-details summary { cursor: pointer; font-weight: 700; color: var(--ink, #1A1D21); }
.ny-source-details p { margin: 8px 0 0; line-height: 1.7; }

/* MapLibre marker */
.ny-ml-pin {
  border: none;
  background: none;
  padding: 0;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}
.ny-ml-pin .dot {
  width: 10px;
  height: 10px;
  border-radius: 2px;
  transform: rotate(45deg);
  background: #FFFFFF;
  border: 2.5px solid var(--pine, #0F5C55);
  box-shadow: 0 2px 5px rgba(0, 0, 0, 0.34);
  margin-bottom: 2px;
}
.ny-ml-pin .dot.is-start {
  width: 12px;
  height: 12px;
  background: #B91C1C;
  border: 2.5px solid #FFFFFF;
  box-shadow: 0 0 0 2px rgba(185, 28, 28, 0.28), 0 2px 6px rgba(0, 0, 0, 0.36);
}
.ny-ml-pin .txt {
  background: rgba(255, 255, 255, 0.94);
  color: #1A1D21;
  font-size: 10.5px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 4px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.2);
  white-space: nowrap;
}

.ny-error-card {
  max-width: 720px;
  margin: 40px auto;
  background: #FEF2F2;
  border: 1px solid #FCA5A5;
  color: #991B1B;
  border-radius: 14px;
  padding: 24px;
}

@media (max-width: 1080px) {
  .ny-tasuki-track { justify-content: flex-start; gap: 12px; }
  .ny-map-workbench { grid-template-columns: minmax(0, 1fr); }
  .ny-sidebar { position: static; }
  .ny-topics { grid-template-columns: 1fr; gap: 20px; }
  .ny-alumni-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
/* 完赛官方成绩总览（37队 / 7区间 / 明星选手） */
#ny-results-section { min-width: 0; max-width: 100%; }
.ny-champ-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px 20px;
  background: linear-gradient(115deg, #11141B 0%, #17233B 58%, #3B0B14 100%);
  border: 2px solid #D4A843;
  border-radius: 18px;
  padding: 18px 22px;
  color: #FFFFFF;
  margin-bottom: 16px;
  box-shadow: 0 10px 26px rgba(15, 23, 42, 0.16);
}
.ny-champ-kicker { font-size: 11.5px; font-weight: 800; color: #F5C85B; letter-spacing: 0.08em; }
.ny-champ-title { font-family: var(--font-serif, Georgia, serif); font-size: clamp(20px, 2.6vw, 26px); font-weight: 900; margin: 3px 0 4px; color: #FFFFFF; }
.ny-champ-sub { font-size: 12.5px; color: #CBD5E1; line-height: 1.45; }
.ny-champ-stats { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.ny-champ-stat {
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 12px;
  padding: 8px 13px;
  min-width: 96px;
}
.ny-champ-stat small { display: block; font-size: 10.5px; color: #CBD5E1; }
.ny-champ-stat strong { display: block; font-size: 17px; font-weight: 900; color: #FFE066; font-variant-numeric: tabular-nums; margin-top: 2px; }
.ny-res-tabs { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 14px; }
.ny-res-tab {
  border: 1px solid var(--border-strong, #CBD5E1);
  background: #FFFFFF;
  color: var(--ink-muted, #525B66);
  border-radius: 999px;
  padding: 7px 16px;
  font-family: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.14s ease;
}
.ny-res-tab.active { background: var(--charcoal, #1E2022); border-color: var(--charcoal, #1E2022); color: #FFFFFF; }
.ny-res-leg-pills {
  display: flex;
  align-items: center;
  gap: 6px;
  overflow-x: auto;
  scrollbar-width: none;
  margin-bottom: 12px;
  min-width: 0;
  max-width: 100%;
  padding-bottom: 2px;
}
.ny-res-leg-pills::-webkit-scrollbar { display: none; }
.ny-res-leg-btn {
  border: 1px solid var(--border-strong, #CBD5E1);
  background: #FFFFFF;
  color: var(--ink, #1A1D21);
  border-radius: 999px;
  padding: 5px 12px;
  font-family: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
}
.ny-res-leg-btn.active { background: var(--red, #D70016); border-color: var(--red, #D70016); color: #FFFFFF; }
.ny-res-card {
  background: #FFFFFF;
  border: 1px solid var(--border, #E5E7EB);
  border-radius: 16px;
  overflow: hidden;
  box-shadow: var(--shadow-sm, 0 2px 10px rgba(26, 29, 33, 0.05));
  min-width: 0;
  max-width: 100%;
}
.ny-res-list { display: flex; flex-direction: column; }
.ny-res-row {
  display: grid;
  grid-template-columns: 44px 6px minmax(0, 1.35fr) minmax(0, 1.1fr) 78px 74px;
  align-items: center;
  gap: 8px 10px;
  padding: 10px 14px;
  border-bottom: 1px solid #F1F5F9;
  font-size: 13px;
}
.ny-res-row:last-child { border-bottom: none; }
.ny-res-row.is-champ { background: linear-gradient(90deg, #FFF7ED 0%, #FFFBEB 100%); }
.ny-res-row.is-winner { background: #EFF6FF; }
.ny-res-rank { font-weight: 900; font-size: 14px; text-align: center; font-variant-numeric: tabular-nums; color: var(--ink, #1A1D21); }
.ny-res-bar { width: 5px; height: 22px; border-radius: 999px; }
.ny-res-name { font-weight: 800; color: var(--ink, #1A1D21); display: flex; align-items: center; gap: 6px; flex-wrap: wrap; min-width: 0; }
.ny-res-sub { font-size: 11.5px; color: var(--ink-soft, #64748B); font-variant-numeric: tabular-nums; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ny-res-time { font-weight: 800; font-variant-numeric: tabular-nums; text-align: right; color: var(--ink, #1A1D21); }
.ny-res-gap { font-weight: 700; font-size: 12px; font-variant-numeric: tabular-nums; text-align: right; color: var(--ink-muted, #525B66); }
.ny-res-gap.is-gold { color: #B45309; font-weight: 900; }
.ny-res-gap.is-red { color: var(--red, #D70016); font-weight: 800; }
.ny-res-badge { font-size: 10px; font-weight: 800; padding: 1px 6px; border-radius: 999px; white-space: nowrap; }
.ny-res-badge.seed { background: #FEF3C7; color: #92400E; border: 1px solid #FDE68A; }
.ny-res-badge.win { background: #DBEAFE; color: #1E40AF; border: 1px solid #BFDBFE; }
.ny-res-badge.nsr { background: #FEE2E2; color: #991B1B; border: 1px solid #FECACA; }
.ny-res-more {
  width: 100%;
  border: none;
  border-top: 1px solid var(--border, #E5E7EB);
  background: #F8FAFC;
  color: var(--ink-muted, #475569);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 700;
  padding: 10px;
  cursor: pointer;
}
.ny-res-more:hover { background: #F1F5F9; color: var(--ink, #1A1D21); }
.ny-stars-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.ny-star-card {
  background: #FFFFFF;
  border: 1px solid var(--border, #E5E7EB);
  border-left: 4px solid var(--star-color, #1677FF);
  border-radius: 12px;
  padding: 11px 13px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.ny-star-card.is-win { background: #FFFDF5; border-color: #EBD07C; border-left-color: #D4A843; }
.ny-star-card-top { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; }
.ny-star-card-name { font-size: 14.5px; font-weight: 900; color: var(--ink, #1A1D21); }
.ny-star-card-rank { font-size: 11.5px; font-weight: 800; color: var(--red, #D70016); white-space: nowrap; font-variant-numeric: tabular-nums; }
.ny-star-card-mid { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; font-size: 12px; color: var(--ink-muted, #525B66); }
.ny-star-card-time { font-size: 14px; font-weight: 800; color: var(--ink, #1A1D21); font-variant-numeric: tabular-nums; }
.ny-star-card-tag { font-size: 11px; color: var(--ink-soft, #64748B); }

@media (max-width: 680px) {
  .ny-hero-visual { min-height: 440px; }
  .ny-hero-content { padding: 72px 16px 46px; }
  .ny-page-wrap { padding: 34px 14px 48px; gap: 44px; }
  .ny-band-inner { padding: 0 14px; }
  .ny-tasuki-col { flex: 0 0 80px; }
  .ny-tasuki-ribbon { width: 80px; height: 186px; border-width: 5px; }
  .ny-tasuki-vtext { font-size: 17px; }
  .ny-tasuki-vtext.is-long { font-size: 14px; }
  .ny-map-3d { height: clamp(400px, 55vh, 490px); }
  .ny-cam-bar { padding: 8px 10px; }
  .ny-cam-right-tools { margin-left: 0; }
  .ny-cam-divider { display: none; }
  .ny-3d-status { margin-left: 0; white-space: normal; }
  .ny-3d-legend { left: 8px; bottom: 44px; padding: 3px 7px; gap: 5px; }
  .ny-legend-kicker, .ny-legend-val { font-size: 9px; }
  .ny-legend-bar { width: 46px; height: 4px; }
  .ny-alumni-banner { min-height: 190px; }
  .ny-alumni-banner-copy { padding: 22px 20px; }
  .ny-alumni-grid { grid-template-columns: 1fr; }
  .ny-spot-lineup { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ny-search-input { width: 100%; min-width: 0; }
  .ny-form-grid { grid-template-columns: 1fr; }
  .ny-field.span-2 { grid-column: span 1; }
  .ny-leg-pills { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .ny-stars-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ny-res-row { grid-template-columns: 32px 4px minmax(0, 1fr) 68px 62px; padding: 9px 10px; gap: 6px 8px; font-size: 12.5px; }
  .ny-res-sub { display: none; }
}
`;
  document.head.appendChild(style);
}

function buildFallbackLive(course) {
  const firstTeams = (course.featuredTeams || []).slice(0, 3);
  return {
    edition: course.edition || 71,
    mode: "pre_race",
    leg: 1,
    checkpoint: course.legs?.[0]?.from || "群马县厅起点",
    km: 0.0,
    paceMinPerKm: 2.9,
    timestamp: `${course.date || "2027-01-01"}T${course.startTimeCst || "08:15"}:00+08:00`,
    timeCst: course.startTimeCst || "08:15",
    source: "pre_race",
    sourceLabel: "赛前待机",
    topTeams: firstTeams.map((t, i) => ({
      rank: i + 1,
      teamId: t.id,
      name: t.name,
      gap: i === 0 ? "待起跑" : "",
    })),
    note: "2027 年 1 月 1 日北京时间 08:15（日本时间 09:15）群马县厅鸣枪起跑。",
  };
}

/**
 * 基于真实 WGS-84 经纬度（newyear-route-geojson.json）等角投影生成群马县矢量路线图。
 */
function buildRealProjectedSvg(geo, course) {
  const W = 960;
  const H = 480;
  const lonMin = 138.72;
  const lonMax = 139.46;
  const latMin = 36.19;
  const latMax = 36.60;
  const padX = 56;
  const padY = 44;

  const proj = ([lon, lat]) => {
    const x = padX + ((lon - lonMin) / (lonMax - lonMin)) * (W - padX * 2);
    const y = padY + ((latMax - lat) / (latMax - latMin)) * (H - padY * 2);
    return [x, y];
  };

  const toPathD = (coords) =>
    coords.map((pt, i) => {
      const [x, y] = proj(pt);
      return `${i ? "L" : "M"} ${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(" ");

  const riverD = geo.geography?.toneRiver ? toPathD(geo.geography.toneRiver) : "";
  const mountainsHtml = (geo.geography?.mountains || []).map((m) => {
    const [x, y] = proj(m.coords);
    return `
      <g transform="translate(${x.toFixed(1)},${y.toFixed(1)})" opacity="0.72">
        <path d="M -38,24 Q -10,-22 0,-26 Q 10,-22 38,24 Z" fill="#C4D4CE"></path>
        <path d="M -12,-10 Q 0,-26 12,-10 L 5,-4 L 0,-9 L -5,-4 Z" fill="#FAF8F3" opacity="0.88"></path>
        <text x="0" y="39" text-anchor="middle" font-size="11.5" font-weight="700" fill="#466059">${escapeHtml(m.name)}</text>
        <text x="0" y="52" text-anchor="middle" font-size="9.5" fill="#64748B">${escapeHtml(m.elev || "")}</text>
      </g>`;
  }).join("");

  const pathsHtml = (geo.features || []).map((f) => {
    const legNum = f.properties.leg;
    const d = toPathD(f.geometry.coordinates);
    const legObj = (course.legs || []).find((l) => l.leg === legNum);
    const title = legObj ? `${legObj.name}：${legObj.from} → ${legObj.to}` : `${legNum}区`;
    return `
      <path d="${d}" fill="none" stroke="#FFFFFF" stroke-width="10.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.95"></path>
      <path id="ny-leg-path-${legNum}" class="ny-leg-path" data-ny-leg="${legNum}" d="${d}"><title>${escapeHtml(title)}</title></path>`;
  }).join("");

  const labelOffsets = {
    prefecture: { dx: -14, dy: 4, anchor: "end" },
    takasaki: { dx: -12, dy: 18, anchor: "end" },
    isesaki: { dx: 0, dy: 24, anchor: "middle" },
    mitsubishi: { dx: 0, dy: 24, anchor: "middle" },
    ota: { dx: 14, dy: 4, anchor: "start" },
    kiryu: { dx: 12, dy: -10, anchor: "start" },
    yamahiro: { dx: 0, dy: -16, anchor: "middle" },
  };

  const nodesHtml = (geo.landmarks || []).map((lm) => {
    const [x, y] = proj(lm.coords);
    const off = labelOffsets[lm.key] || { dx: 0, dy: -12, anchor: "middle" };
    const isStart = lm.key === "prefecture";
    return `
      <g>
        <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${isStart ? 7.5 : 5.5}" fill="${isStart ? "#D70016" : "#FFFFFF"}" stroke="${isStart ? "#FFFFFF" : "#0F5C55"}" stroke-width="2.5"></circle>
        <text x="${(x + off.dx).toFixed(1)}" y="${(y + off.dy).toFixed(1)}" text-anchor="${off.anchor}" font-size="${isStart ? 13 : 11.5}" font-weight="${isStart ? 800 : 700}" fill="#1A1D21" paint-order="stroke" stroke="#FAF8F3" stroke-width="3.5">${escapeHtml(lm.name)}</text>
      </g>`;
  }).join("");

  const [sx, sy] = proj(geo.landmarks?.[0]?.coords || [139.0604, 36.3907]);
  return {
    proj,
    svgMarkup: `
    <svg class="ny-map-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="2027年新年驿传 群马县真实经纬度路线矢量图">
      <defs>
        <linearGradient id="ny-geo-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#EAF1EE"></stop>
          <stop offset="55%" stop-color="#F7F5EF"></stop>
          <stop offset="100%" stop-color="#EFEBE0"></stop>
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="${W}" height="${H}" fill="url(#ny-geo-bg)"></rect>
      <g opacity="0.22" stroke="#94A3B8" stroke-width="0.9" stroke-dasharray="4 6">
        <line x1="${padX}" y1="${proj([139.0, 36.3])[1].toFixed(1)}" x2="${W - padX}" y2="${proj([139.0, 36.3])[1].toFixed(1)}"></line>
        <line x1="${padX}" y1="${proj([139.0, 36.4])[1].toFixed(1)}" x2="${W - padX}" y2="${proj([139.0, 36.4])[1].toFixed(1)}"></line>
        <line x1="${proj([139.0, 36.3])[0].toFixed(1)}" y1="${padY}" x2="${proj([139.0, 36.3])[0].toFixed(1)}" y2="${H - padY}"></line>
        <line x1="${proj([139.2, 36.3])[0].toFixed(1)}" y1="${padY}" x2="${proj([139.2, 36.3])[0].toFixed(1)}" y2="${H - padY}"></line>
        <line x1="${proj([139.4, 36.3])[0].toFixed(1)}" y1="${padY}" x2="${proj([139.4, 36.3])[0].toFixed(1)}" y2="${H - padY}"></line>
      </g>
      ${riverD ? `<path d="${riverD}" fill="none" stroke="#8FBAD1" stroke-width="11" stroke-linecap="round" stroke-linejoin="round" opacity="0.48"></path><path d="${riverD}" fill="none" stroke="#5393B5" stroke-width="1.8" stroke-dasharray="6 5" opacity="0.7"></path><text x="${proj([139.09, 36.29])[0].toFixed(1)}" y="${proj([139.09, 36.29])[1].toFixed(1)}" font-size="10.5" font-weight="700" fill="#2F6F94" paint-order="stroke" stroke="#F7F5EF" stroke-width="3">利根川</text>` : ""}
      ${mountainsHtml}
      <g transform="translate(28, 34)">
        <text x="0" y="0" font-size="18" font-weight="800" fill="#1A1D21">群马县 7 区 100.0 km 真实坐标环线</text>
        <text x="0" y="18" font-size="11.5" fill="#525B66">逆时针行进：群马县厅 → 高崎 → 伊势崎 → 太田 → 桐生 → やまひろ → 群马县厅</text>
      </g>
      <g id="ny-paths-layer">${pathsHtml}</g>
      <g id="ny-cities-layer">${nodesHtml}</g>
      <g id="ny-leg-badges"></g>
      <g id="ny-runners-layer">
        <circle id="ny-runner-pulse-1" class="ny-runner-pulse" cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="14" fill="#D70016" opacity="0.45"></circle>
        <circle id="ny-runner-dot-3" cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="5.5" fill="#0F5C55" stroke="#FFFFFF" stroke-width="2" opacity="0"></circle>
        <circle id="ny-runner-dot-2" cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="6.2" fill="#C59B43" stroke="#FFFFFF" stroke-width="2" opacity="0"></circle>
        <circle id="ny-runner-dot-1" cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="7.8" fill="#D70016" stroke="#FFFFFF" stroke-width="2.5"></circle>
        <g id="ny-runner-callout" transform="translate(${sx.toFixed(1)},${(sy - 18).toFixed(1)})">
          <rect x="-62" y="-26" width="124" height="23" rx="11.5" fill="#1E2022" stroke="#FFFFFF" stroke-width="1.5"></rect>
          <path d="M -5,-3 L 0,4 L 5,-3 Z" fill="#1E2022"></path>
          <text id="ny-runner-callout-text" x="0" y="-10.5" text-anchor="middle" font-size="11" font-weight="700" fill="#FFFFFF">待起跑</text>
        </g>
      </g>
      <g transform="translate(${W - 220}, ${H - 22})" font-size="11" fill="#525B66">
        <line x1="0" y1="0" x2="20" y2="0" stroke="#D70016" stroke-width="5" stroke-linecap="round"></line>
        <text x="26" y="4">当前区间</text>
        <line x1="94" y1="0" x2="114" y2="0" stroke="#0F5C55" stroke-width="5" stroke-linecap="round"></line>
        <text x="120" y="4">其余区间</text>
      </g>
    </svg>`,
  };
}

export async function initNewYearTab(containerEl) {
  if (!containerEl || !(containerEl instanceof Element)) return;
  injectStyles();

  if (containerEl.dataset.nyInitialized === "1") {
    if (typeof containerEl.__nyRefresh === "function") containerEl.__nyRefresh();
    return;
  }
  containerEl.dataset.nyInitialized = "loading";
  containerEl.innerHTML = `<div class="ny-page-wrap"><div style="text-align:center;color:var(--ink-muted,#525B66);padding:48px 0;">正在加载「2027 新年驿传」数据…</div></div>`;

  let course;
  let live;
  let geo;
  let results2027 = null;
  try {
    const [courseRes, liveRes, geoRes, resultsRes] = await Promise.all([
      fetch(COURSE_URL, { cache: "no-store" }),
      fetch(`${LIVE_URL}?t=${Date.now()}`, { cache: "no-store" }),
      fetch(GEO_URL, { cache: "no-store" }),
      fetch(RESULTS_URL, { cache: "no-store" }).catch(() => null),
    ]);
    if (!courseRes.ok) throw new Error(`赛道配置读取失败（HTTP ${courseRes.status}）`);
    if (!geoRes.ok) throw new Error(`群马坐标数据读取失败（HTTP ${geoRes.status}）`);
    course = await courseRes.json();
    geo = await geoRes.json();
    live = liveRes.ok ? await liveRes.json() : buildFallbackLive(course);
    results2027 = resultsRes && resultsRes.ok ? await resultsRes.json() : null;
  } catch (err) {
    containerEl.dataset.nyInitialized = "";
    containerEl.innerHTML = `
      <div class="ny-error-card" role="alert">
        <h3>暂时无法读取新年驿传数据</h3>
        <p>${escapeHtml(err?.message || "网络异常或数据文件未就绪。")}</p>
        <button type="button" class="ny-chip-btn is-red" data-ny-retry>重新加载</button>
      </div>`;
    containerEl.querySelector("[data-ny-retry]")?.addEventListener("click", () => initNewYearTab(containerEl));
    return;
  }

  containerEl.dataset.nyInitialized = "1";

  const legs = Array.isArray(course.legs) ? course.legs : [];
  const featuredTeams = Array.isArray(course.featuredTeams) ? course.featuredTeams : [];
  const teamMap = new Map(featuredTeams.map((t) => [t.id, t]));
  const extraCorp = course.extraCorpColors || {};
  const alumni = Array.isArray(course.hakoneAlumni) ? course.hakoneAlumni : [];

  function hexToRgba(hex, alpha) {
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || "").trim());
    if (!m) return `rgba(0, 102, 204, ${alpha})`;
    return `rgba(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}, ${alpha})`;
  }
  function corpStyleOf(corpId) {
    const t = teamMap.get(corpId);
    if (t) {
      return {
        color: t.color || "#0066CC",
        dark: t.colorDark || "#003B7A",
        tint: hexToRgba(t.color || "#0066CC", 0.11),
      };
    }
    const ex = extraCorp[corpId];
    if (ex) {
      return {
        color: ex.color || "#0055A4",
        dark: ex.colorDark || "#003266",
        tint: ex.tint || hexToRgba(ex.color || "#0055A4", 0.11),
      };
    }
    return { color: "#0F5C55", dark: "#093B36", tint: "rgba(15, 92, 85, 0.10)" };
  }
  function renderCorpSingletIcon(team) {
    const accent = team.accent || "#FFFFFF";
    const shortMarks = {
      gmo: "GMO",
      logisteed: "LG",
      toyota: "TY",
      jr_east: "JR",
      honda: "H",
      asahi: "旭",
      fujitsu: "FJ",
      subaru: "SB",
    };
    const mark = shortMarks[team.id] || String(team.shortName || "").slice(0, 2);
    const fs = mark.length >= 3 ? 11.5 : (mark.length === 2 ? 14 : 18);
    return `
      <svg class="ny-corp-singlet" viewBox="0 0 60 64" aria-hidden="true">
        <path d="M10 6 H22 Q30 18 38 6 H50 V23 C45 27 45 39 50 43 V57 H10 V43 C15 39 15 27 10 23 Z"
          fill="rgba(255,255,255,0.20)" stroke="rgba(255,255,255,0.92)" stroke-width="2" stroke-linejoin="round" />
        <path d="M10 38 L50 26 V33 L10 45 Z" fill="${escapeHtml(accent)}" opacity="0.48" />
        <text x="30" y="37" text-anchor="middle" font-size="${fs}" font-weight="900" fill="#FFFFFF" letter-spacing="0.4">${escapeHtml(mark)}</text>
      </svg>`;
  }
  const totalKm = Number(course.totalDistanceKm || 100.0);
  const totalEndMin = legs.length ? Number(legs[legs.length - 1].endTimeMin || 284) : 284;
  const startTimeCst = course.startTimeCst || "08:15";
  const startIso = `${course.date || "2027-01-01"}T${startTimeCst}:00+08:00`;
  const isAdmin = new URLSearchParams(window.location.search).get("admin") === "1";
  const projected = buildRealProjectedSvg(geo, course);

  const state = {
    live,
    previewLive: null,
    activeLeg: Number(live?.leg || legs[0]?.leg || 1),
    userBrowsedLeg: false,
    viewMode: "live",
    liveLbExpanded: false,
    resultsTab: "teams",
    resultsLeg: 5,
    resultsExpanded: false,
    userOverrodeMode: false,
    mapEngine: "3d", // "3d" | "svg"
    simMin: 0,
    simPlaying: false,
    simTimer: null,
    pollTimer: null,
    liveTickTimer: null,
    countdownTimer: null,
    selectedCorpId: "",
    alumniFilter: "all",
    searchQuery: "",
    displayKm: Number(live?.km || 0),
    animFrame: null,
    map3d: null,
    map3dReady: false,
    map3dInitStarted: false,
    basemap: "vector",
    exaggeration: 2.4,
    routeColorMode: "elevation",
    autoFollow: false,
    followFlyingUntil: 0,
    lastFollowUpdateMs: 0,
    smoothedBearing: -12,
    demErrorCount: 0,
    demVerified: false,
    demCheckAttempts: 0,
    demCheckTimer: null,
    lastLeadLngLat: geo.landmarks?.[0]?.coords || [139.0604, 36.3907],
    runnerMarkers: [],
  };

  function effectiveLive() {
    return state.previewLive || state.live;
  }

  function legByKm(km) {
    const clamped = Math.max(0, Math.min(km, totalKm));
    return legs.find((l) => clamped >= l.startKm && clamped <= l.endKm + 0.001) || legs[legs.length - 1];
  }

  function kmFromMin(min) {
    if (!legs.length || min <= 0) return 0;
    const last = legs[legs.length - 1];
    if (min >= last.endTimeMin) return totalKm;
    for (const l of legs) {
      if (min >= l.startTimeMin && min <= l.endTimeMin) {
        const span = Math.max(1, l.endTimeMin - l.startTimeMin);
        return l.startKm + ((min - l.startTimeMin) / span) * l.distanceKm;
      }
    }
    return 0;
  }

  function nearestLandmark(leg, km) {
    if (!leg?.landmarks?.length) return { name: leg?.from || "起点", km: leg?.startKm || 0 };
    return leg.landmarks.reduce(
      (best, lm) => (Math.abs(lm.km - km) < Math.abs(best.km - km) ? lm : best),
      leg.landmarks[0]
    );
  }

  function lngLatForKm(km) {
    const clamped = Math.max(0, Math.min(km, totalKm));
    const feat = (geo.features || []).find(
      (ft) => clamped >= ft.properties.startKm && clamped <= ft.properties.endKm + 0.001
    ) || geo.features?.[geo.features.length - 1];
    if (!feat) return [139.0604, 36.3907];
    const span = Math.max(0.001, feat.properties.endKm - feat.properties.startKm);
    return sampleLineByRatio(feat.geometry.coordinates, (clamped - feat.properties.startKm) / span);
  }

  function pointForKm(km) {
    const [x, y] = projected.proj(lngLatForKm(km));
    return { x, y };
  }

  function currentTrackState() {
    const lv = effectiveLive();
    const defaultTop = featuredTeams.slice(0, 3).map((t, i) => ({
      rank: i + 1,
      teamId: t.id,
      name: t.name,
      gap: i === 0 ? "待起跑" : "",
    }));
    const topTeams = lv?.topTeams?.length ? lv.topTeams : defaultTop;
    const standings = lv?.standings?.length ? lv.standings : topTeams;

    if (state.previewLive) {
      return {
        km: Number(lv.km || 0),
        timeCst: lv.timeCst || startTimeCst,
        calibratedTimeCst: lv.timeCst || startTimeCst,
        checkpoint: lv.checkpoint || "",
        diffMin: 0,
        paceMinPerKm: Math.max(2.2, Number(lv.paceMinPerKm || 2.9)),
        raceMode: lv.mode || "live",
        modeLabel: "本地预览",
        isPreview: true,
        topTeams,
        standings,
        note: lv.note || "",
      };
    }

    if (state.viewMode === "live" && lv && lv.mode !== "pre_race") {
      const paceMinPerKm = Math.max(2.2, Number(lv.paceMinPerKm || 2.9));
      let km = lv.mode === "finished" ? totalKm : Number(lv.km || 0);
      let diffMin = 0;
      let displayTimeCst = lv.timeCst || startTimeCst;
      if (lv.mode === "live" && lv.timestamp) {
        const rawDiff = (Date.now() - Date.parse(lv.timestamp)) / 60000;
        if (rawDiff > 0 && rawDiff < 360) {
          diffMin = Math.min(rawDiff, 80);
          km = Math.min(totalKm, km + diffMin / paceMinPerKm);
          const m = String(displayTimeCst).match(/^(\d{1,2}):(\d{2})$/);
          if (m) {
            const totalMin = Number(m[1]) * 60 + Number(m[2]) + Math.floor(diffMin);
            displayTimeCst = `${String(Math.floor(totalMin / 60) % 24).padStart(2, "0")}:${String(totalMin % 60).padStart(2, "0")}`;
          }
        }
      }
      return {
        km,
        timeCst: displayTimeCst,
        calibratedTimeCst: lv.timeCst || displayTimeCst,
        checkpoint: lv.checkpoint || "",
        diffMin: Math.round(diffMin),
        paceMinPerKm,
        raceMode: lv.mode,
        modeLabel: lv.mode === "finished" ? "已完赛" : "实时追踪",
        isAutoGun: lv.source === "gun_auto_start",
        isPreview: false,
        topTeams,
        standings,
        note: lv.note || "",
      };
    }

    // 鸣枪到点客户端自动开跑兜底（不依赖后端定时任务）
    const startMs = Date.parse(startIso);
    const nowMs = Date.now();
    if (state.viewMode === "live" && (!lv || lv.mode === "pre_race") && Number.isFinite(startMs) && nowMs >= startMs && nowMs <= startMs + 6 * 3600_000) {
      const elapsedMin = (nowMs - startMs) / 60000;
      const paceMinPerKm = 2.9;
      const km = Math.min(totalKm, elapsedMin / paceMinPerKm);
      const autoStandings = featuredTeams.map((t, i) => ({
        rank: i + 1,
        teamId: t.id,
        name: t.name,
        gap: i === 0 ? "领跑" : "",
      }));
      return {
        km,
        timeCst: fmtCstFromStart(startTimeCst, elapsedMin),
        calibratedTimeCst: startTimeCst,
        checkpoint: "群马县厅起点（已鸣枪）",
        diffMin: Math.round(elapsedMin),
        paceMinPerKm,
        raceMode: "live",
        modeLabel: "实时追踪",
        isAutoGun: true,
        isPreview: false,
        topTeams: autoStandings.slice(0, 3),
        standings: autoStandings,
        note: "已按北京时间 08:15 鸣枪起跑，正按配速实时推演；第 1 中继所通过后自动同步 JAIC 官方全 37 队排名。",
      };
    }

    return {
      km: kmFromMin(state.simMin),
      timeCst: fmtCstFromStart(startTimeCst, state.simMin),
      calibratedTimeCst: fmtCstFromStart(startTimeCst, state.simMin),
      checkpoint: "",
      diffMin: 0,
      paceMinPerKm: 2.9,
      raceMode: lv?.mode || "pre_race",
      modeLabel: state.viewMode === "live" ? "赛前待机" : "演练模拟",
      isPreview: false,
      topTeams,
      standings,
      note: lv?.note || "",
    };
  }

  const root = document.createElement("div");
  root.className = "ny-shell";
  root.innerHTML = `
    <!-- 1. 全幅群马日出 Hero -->
    <section class="ny-hero-visual">
      <img class="ny-hero-bg" src="./assets/ny-hero-gunma.jpg?v=20270101l" decoding="async" alt="日本群马县前桥市元旦清晨新年驿传起跑氛围" />
      <div class="ny-hero-scrim" aria-hidden="true"></div>
      <div class="ny-festive-layer" aria-hidden="true">
        <span class="ny-mote" style="left:10%;width:8px;height:8px;--ny-dur:8.5s;--ny-delay:0s;--ny-drift:28px;"></span>
        <span class="ny-mote" style="left:22%;width:6px;height:6px;--ny-dur:10.5s;--ny-delay:1.8s;--ny-drift:-20px;"></span>
        <span class="ny-mote" style="left:36%;width:9px;height:9px;--ny-dur:9.2s;--ny-delay:3.2s;--ny-drift:18px;"></span>
        <span class="ny-mote" style="left:51%;width:6px;height:6px;--ny-dur:11s;--ny-delay:0.9s;--ny-drift:-24px;"></span>
        <span class="ny-mote" style="left:65%;width:8px;height:8px;--ny-dur:8.8s;--ny-delay:2.5s;--ny-drift:26px;"></span>
        <span class="ny-mote" style="left:78%;width:7px;height:7px;--ny-dur:9.8s;--ny-delay:4.1s;--ny-drift:-16px;"></span>
        <span class="ny-mote" style="left:89%;width:9px;height:9px;--ny-dur:10.2s;--ny-delay:1.2s;--ny-drift:-22px;"></span>
        <span class="ny-mote" style="left:44%;width:5px;height:5px;--ny-dur:7.8s;--ny-delay:4.8s;--ny-drift:14px;"></span>
      </div>
      <div class="ny-hero-content">
        <div class="ny-seal-badge"><span class="ny-seal-dot" aria-hidden="true"></span><span>謹賀新年 · 2027 元旦特别篇</span></div>
        <div class="ny-hero-kicker">第 <strong>71</strong> 回 · 2027 年 1 月 1 日</div>
        <h1 class="ny-hero-title">全日本实业团对抗驿传（新年驿传）</h1>
        <div class="ny-cd-label" data-ny-cd-label>距 2027-01-01 鸣枪起跑还有</div>
        <div class="ny-cd-boxes" aria-live="polite">
          <div class="ny-cd-box"><span class="ny-cd-num" data-ny-cd-d>00</span><span class="ny-cd-unit">日</span></div>
          <div class="ny-cd-box"><span class="ny-cd-num" data-ny-cd-h>00</span><span class="ny-cd-unit">时</span></div>
          <div class="ny-cd-box"><span class="ny-cd-num" data-ny-cd-m>00</span><span class="ny-cd-unit">分</span></div>
          <div class="ny-cd-box"><span class="ny-cd-num" data-ny-cd-s>00</span><span class="ny-cd-unit">秒</span></div>
        </div>
        <p class="ny-hero-sub">北京时间 <strong>${escapeHtml(startTimeCst)}</strong> 起跑（日本时间 ${escapeHtml(course.startTimeJst || "09:15")}）｜群马县厅起终点 · 7 区 100.0 km<br />${escapeHtml(course.purposeNote || "")}</p>
        <div class="ny-hero-ctas">
          <button type="button" class="ny-cta-outline" data-ny-scroll="#ny-alumni-section">查看箱根毕业明星 ↓</button>
          <button type="button" class="ny-cta-red" data-ny-scroll="#ny-map-section">进入群马真实赛道地图 →</button>
        </div>
      </div>
    </section>

    <!-- 2. 10 强实业团竖排彩色绶带横廊（对标箱根 21 校绶带墙） -->
    <section class="ny-teams-band" aria-label="重点争冠实业团队伍">
      <div class="ny-band-inner">
        <div class="ny-band-head">
          <div>
            <h2>第 71 回重点关注实业团（点击绶带看亮点）</h2>
            <p>按各队专属配色打造竖排绶带，覆盖全部 12 位箱根毕业明星所在企业</p>
          </div>
          <span class="ny-band-watermark" aria-hidden="true">Corporate</span>
        </div>
        <div class="ny-tasuki-track" data-ny-corp-track>
          ${featuredTeams.map((t) => {
            const label = t.tasukiLabel || t.shortName || t.name;
            const isLong = label.length >= 5;
            return `
            <div class="ny-tasuki-col">
              <button type="button" class="ny-tasuki-ribbon"
                style="--corp-color:${escapeHtml(t.color || "#0066CC")};--corp-dark:${escapeHtml(t.colorDark || "#003B7A")};--tasuki-border:${escapeHtml(t.tasukiBorder || "#FFFFFF")}"
                data-ny-corp="${escapeHtml(t.id)}"
                aria-label="查看${escapeHtml(t.name)}看点">
                <span class="ny-tasuki-vtext ${isLong ? "is-long" : ""}">${escapeHtml(label)}</span>
              </button>
              <div class="ny-tasuki-caption">
                <span class="ny-tasuki-sname">${escapeHtml(t.shortName || t.name)}</span>
                <span class="ny-tasuki-stag">${escapeHtml(t.shortTag || t.rankBadge || "")}</span>
              </div>
            </div>`;
          }).join("")}
        </div>
        <div class="ny-corp-spotlight" data-ny-corp-spotlight hidden></div>
      </div>
    </section>

    <!-- 3. 宽松留白正文 -->
    <div class="ny-page-wrap">
      <!-- A. 三大核心看点 -->
      <section class="ny-topics">
        <div class="ny-topics-left">
          <span class="ny-dot-label"><span class="dot"></span>Topics &amp; Stories</span>
          <h2 class="ny-h2">本届三大<br />核心看点</h2>
          <p>元旦 37 支地区突围强队齐聚群马。新赛道改制、国际区间变阵与新设前 10 种子权，让今年看点密度拉满。</p>
        </div>
        <div class="ny-topics-list">
          ${TOPIC_ITEMS.map((item, idx) => `
            <article class="ny-pickup-row ${item.badge ? "is-pickup" : ""}" data-ny-topic="${idx}">
              <div class="ny-pickup-meta">
                ${item.badge ? `<span class="ny-pickup-badge">${escapeHtml(item.badge)}</span>` : ""}
                <span>${escapeHtml(item.meta)}</span>
              </div>
              <h3>${escapeHtml(item.title)}</h3>
              <p>${escapeHtml(item.desc)}</p>
              <span class="ny-row-arrow" aria-hidden="true">→</span>
            </article>
          `).join("")}
        </div>
      </section>

      <!-- B. 群马 100 km 双引擎真实赛道伴看台 -->
      <section id="ny-map-section">
        <div class="ny-sec-head">
          <div>
            <span class="ny-dot-label"><span class="dot"></span>Gunma Course</span>
            <h2 class="ny-h2">群马 100 km 真实赛道伴看台</h2>
          </div>
          <div class="ny-seg-control" role="tablist" aria-label="群马地图引擎切换">
            <button type="button" class="ny-seg-btn active" data-ny-engine="3d">3D 真实地形</button>
            <button type="button" class="ny-seg-btn" data-ny-engine="svg">群马矢量路线图</button>
          </div>
        </div>

        <section class="ny-ticker" aria-live="polite">
          <div class="ny-ticker-left">
            <span class="ny-pulse"></span>
            <span class="ny-ticker-mode" data-ny-tk-mode>演练模拟</span>
            <strong data-ny-tk-leg>1区 · 近起点</strong>
            <span class="ny-ticker-pill" data-ny-tk-km>0.0 km</span>
            <span class="ny-ticker-pill" data-ny-tk-time>${escapeHtml(startTimeCst)} CST</span>
          </div>
          <div class="ny-ticker-top3" data-ny-tk-top3></div>
        </section>

        <div class="ny-map-workbench">
          <div class="ny-map-frame">
            <div class="ny-cam-bar" data-ny-cam-bar>
              <div class="ny-cam-row">
                <div class="ny-cam-group">
                  <span class="ny-cam-label">视角</span>
                  <button type="button" class="ny-cam-btn active" data-ny-cam="topdown">高空俯瞰</button>
                  <button type="button" class="ny-cam-btn" data-ny-cam="overview">群马全景</button>
                  <button type="button" class="ny-cam-btn" data-ny-cam="start">县厅起终点</button>
                  <button type="button" class="ny-cam-btn" data-ny-cam="kiryu">桐生赤城山麓</button>
                  <button type="button" class="ny-cam-btn" data-ny-cam="follow" data-ny-follow-btn aria-pressed="false">低空跟拍</button>
                </div>
                <div class="ny-cam-right-tools">
                  <span class="ny-3d-status" data-ny-3d-status>等待加载地图…</span>
                  <button type="button" class="ny-cam-sub-toggle" data-ny-style-toggle aria-expanded="false">样式设置 ▾</button>
                </div>
              </div>
              <div class="ny-cam-row ny-cam-row-sub" data-ny-cam-sub hidden>
                <div class="ny-cam-group">
                  <span class="ny-cam-sub-label">底图</span>
                  <button type="button" class="ny-cam-sub-btn" data-ny-basemap="satellite">实景航拍</button>
                  <button type="button" class="ny-cam-sub-btn" data-ny-basemap="relief">高程地形</button>
                  <button type="button" class="ny-cam-sub-btn active" data-ny-basemap="vector">清雅地图</button>
                </div>
                <span class="ny-cam-divider" aria-hidden="true"></span>
                <div class="ny-cam-group">
                  <span class="ny-cam-sub-label">山势</span>
                  <button type="button" class="ny-cam-sub-btn" data-ny-exag="1.5">1.5×</button>
                  <button type="button" class="ny-cam-sub-btn active" data-ny-exag="2.4">2.4×</button>
                  <button type="button" class="ny-cam-sub-btn" data-ny-exag="3.6">3.6×</button>
                </div>
                <span class="ny-cam-divider" aria-hidden="true"></span>
                <div class="ny-cam-group">
                  <span class="ny-cam-sub-label">路线</span>
                  <button type="button" class="ny-cam-sub-btn active" data-ny-route-color="elevation">地势热力</button>
                  <button type="button" class="ny-cam-sub-btn" data-ny-route-color="leg">区间高亮</button>
                </div>
              </div>
            </div>
            <div class="ny-preview-bar" data-ny-preview-bar hidden>
              <span>当前显示本地预览数据（未改动线上文件）</span>
              <button type="button" class="ny-chip-btn" data-ny-exit-preview>退出预览</button>
            </div>
            <div class="ny-3d-wrap" data-ny-3d-wrap>
              <div id="ny-map-3d" class="ny-map-3d" aria-label="2027新年驿传群马3D真实地形地图"></div>
              <div class="ny-3d-legend" data-ny-legend aria-label="群马路线地势热力色标">
                <span class="ny-legend-kicker">地势</span>
                <span class="ny-legend-val">42m</span>
                <span class="ny-legend-bar" aria-hidden="true"></span>
                <span class="ny-legend-val">152m</span>
              </div>
            </div>
            <div class="ny-svg-wrap" data-ny-svg-wrap hidden>${projected.svgMarkup}</div>
            <div class="ny-controls">
              <div class="ny-controls-top">
                <div class="ny-btn-group">
                  <button type="button" class="ny-chip-btn is-live-primary active" data-ny-mode="live"><span class="ny-live-dot" aria-hidden="true"></span>实时赛况</button>
                  <span class="ny-sim-clock" data-ny-clock>${escapeHtml(startTimeCst)}</span>
                  <button type="button" class="ny-chip-btn is-xs" data-ny-live-refresh>↻ 刷新</button>
                </div>
                <button type="button" class="ny-chip-btn is-quiet" data-ny-sim-toggle aria-expanded="false">模拟演练 ▾</button>
              </div>
              <div class="ny-live-strip" data-ny-live-strip>
                <span data-ny-live-text>赛前待机 · 2027-01-01 ${escapeHtml(startTimeCst)} CST 起跑后自动切换实时追踪</span>
              </div>
              <div class="ny-live-lb" data-ny-live-lb aria-label="新年驿传实时排名">
                <div class="ny-live-lb-head">
                  <div class="ny-live-lb-title">
                    <strong>实时排名</strong>
                    <span class="ny-live-lb-meta" data-ny-lb-meta>赛前待机</span>
                  </div>
                  <button type="button" class="ny-chip-btn is-xs is-quiet ny-lb-expand-btn" data-ny-lb-expand hidden aria-expanded="false">展开全部 ▾</button>
                </div>
                <div class="ny-live-lb-body" data-ny-lb-body></div>
                <div class="ny-live-lb-pinned" data-ny-live-lb-pinned hidden></div>
                <div class="ny-live-lb-stars" data-ny-live-lb-stars hidden></div>
                <div class="ny-live-lb-legend" data-ny-live-lb-legend hidden></div>
              </div>
              <div class="ny-sim-drawer" data-ny-sim-drawer hidden>
                <div class="ny-sim-drawer-bar">
                  <button type="button" class="ny-chip-btn is-xs" data-ny-mode="sim">演练模式</button>
                  <button type="button" class="ny-chip-btn is-xs is-play" data-ny-play>▶ 播放演练</button>
                </div>
                <div class="ny-slider-row" data-ny-slider-row>
                  <span class="ny-slider-bound">${escapeHtml(startTimeCst)} 起跑</span>
                  <input type="range" min="0" max="${totalEndMin}" step="1" value="0" aria-label="新年驿传演练时间进度" data-ny-slider>
                  <span class="ny-slider-bound">${escapeHtml(fmtCstFromStart(startTimeCst, totalEndMin))} 完赛</span>
                </div>
              </div>
            </div>
          </div>

          <aside class="ny-sidebar">
            <div class="ny-leg-pills" data-ny-leg-pills></div>
            <article class="ny-leg-detail-card" data-ny-leg-detail></article>
          </aside>
        </div>
      </section>

      <!-- B2. 官方完赛成绩总览（各队 / 区间 / 明星选手） -->
      <section id="ny-results-section" ${results2027 ? "" : "hidden"}></section>

      <!-- C. 10 强 7 区官方出赛总表（12/30 公布） -->
      <section id="ny-lineup-section">
        <div class="ny-lineup-head">
          <div>
            <span class="ny-dot-label"><span class="dot"></span>Official 7-Leg Order</span>
            <h2 class="ny-h2">重点 10 强官方 1–7 区出赛名单</h2>
          </div>
          <span class="ny-entries-badge">✓ ${escapeHtml(course.entriesLabel || "12/30 官方区间名单已公布")}</span>
        </div>
        <div class="ny-matrix-wrap">
          <table class="ny-matrix-table">
            <thead>
              <tr>
                <th>实业团</th>
                ${legs.map((l) => `<th>${escapeHtml(l.name)}<small>${Number(l.distanceKm).toFixed(1)}km</small></th>`).join("")}
                <th>替补（5人）</th>
              </tr>
            </thead>
            <tbody>
              ${featuredTeams.map((t) => {
                const lu = t.lineup || {};
                const alumniNames = new Set(alumni.map((a) => a.runner));
                const cells = [1, 2, 3, 4, 5, 6, 7].map((n) => {
                  const name = lu[String(n)] || "—";
                  const isStar = alumniNames.has(name);
                  const isIntl = Number(t.intlLeg) === n;
                  return `<td><span class="ny-mx-runner ${isStar ? "is-star" : ""}">${escapeHtml(name)}</span>${isIntl ? `<span class="ny-intl-tag">外援</span>` : ""}</td>`;
                }).join("");
                const resText = (t.reserves || []).join(" · ");
                return `
                  <tr>
                    <td>
                      <div class="ny-mx-team">
                        <span class="ny-mx-bar" style="background:${escapeHtml(t.color || "#0F5C55")}"></span>
                        <div>${escapeHtml(t.shortName || t.name)}${t.bib ? `<span class="ny-mx-bib">#${t.bib}</span>` : ""}</div>
                      </div>
                    </td>
                    ${cells}
                    <td class="ny-mx-res">${escapeHtml(resText)}</td>
                  </tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>
      </section>

      <!-- D. 箱根毕业明星横幅 + 筛选画廊 -->
      <section id="ny-alumni-section">
        <div class="ny-alumni-banner">
          <img src="./assets/ny-banner-alumni.jpg?v=20270101l" loading="lazy" decoding="async" alt="群马冬日山岭与驿传接力绶带主题日系插画" />
          <div class="ny-alumni-scrim" aria-hidden="true"></div>
          <div class="ny-alumni-banner-copy">
            <span class="ny-dot-label light"><span class="dot"></span>Hakone → Corporate</span>
            <h2>箱根毕业明星 · 元旦实业团首秀</h2>
            <p>去年在箱根赛场闪耀的黑田朝日、盐出翔太、青木瑠郁、山川拓马等毕业生，元旦将在实业团舞台再次同场交锋。</p>
          </div>
        </div>

        <div class="ny-filter-bar">
          <div class="ny-filter-pills" data-ny-alumni-filters>
            ${ALUMNI_FILTERS.map((f) => `<button type="button" class="ny-chip-btn ${f.key === "all" ? "active" : ""}" data-ny-af="${f.key}">${escapeHtml(f.label)}</button>`).join("")}
            <button type="button" class="ny-chip-btn is-red" data-ny-clear-corp hidden>清除企业队筛选 ✕</button>
          </div>
          <input type="search" class="ny-search-input" placeholder="搜索姓名 / 母校 / 企业队…" aria-label="搜索箱根毕业明星" data-ny-search>
        </div>

        <div class="ny-alumni-grid" data-ny-alumni-grid></div>
      </section>

      <!-- D. 隐藏式站长校准（仅 ?admin=1 可见，默认折叠） -->
      <details class="ny-calib-details" data-ny-calib-details ${isAdmin ? "" : "hidden"}>
        <summary>
          <span>🛠️ 站长快捷校准面板</span>
          <span class="ny-calib-hint">默认折叠 · 支持本地预览 / 复制或下载 newyear-live.json</span>
        </summary>
        <div class="ny-calib-body">
          <div class="ny-form-grid">
            <label class="ny-field">
              <span>赛事模式 (mode)</span>
              <select data-ny-f="mode">
                <option value="live">live（进行中）</option>
                <option value="pre_race">pre_race（赛前待机）</option>
                <option value="finished">finished（已完赛）</option>
              </select>
            </label>
            <label class="ny-field">
              <span>区间 (leg)</span>
              <select data-ny-f="leg">${legs.map((l) => `<option value="${l.leg}">${escapeHtml(l.name)}（${l.startKm}–${l.endKm} km）</option>`).join("")}</select>
            </label>
            <label class="ny-field">
              <span>累计公里数 (0–${totalKm})</span>
              <input type="number" step="0.1" min="0" max="${totalKm}" data-ny-f="km">
            </label>
            <label class="ny-field">
              <span>北京时间 (HH:MM)</span>
              <input type="text" placeholder="08:51" maxlength="5" data-ny-f="timeCst">
            </label>
            <label class="ny-field span-2">
              <span>地标名称 (checkpoint)</span>
              <input type="text" list="ny-landmark-datalist" data-ny-f="checkpoint">
              <datalist id="ny-landmark-datalist" data-ny-lm-datalist></datalist>
            </label>
            <label class="ny-field span-2">
              <span>战况备注 (note)</span>
              <input type="text" data-ny-f="note">
            </label>
            <label class="ny-field">
              <span>第 1 名</span>
              <select data-ny-f="top1">${featuredTeams.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`).join("")}</select>
            </label>
            <label class="ny-field">
              <span>第 2 名</span>
              <select data-ny-f="top2">${featuredTeams.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`).join("")}</select>
            </label>
            <label class="ny-field">
              <span>第 2 名差距</span>
              <input type="text" placeholder="+0:12" data-ny-f="gap2">
            </label>
            <label class="ny-field">
              <span>第 3 名</span>
              <select data-ny-f="top3">${featuredTeams.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`).join("")}</select>
            </label>
            <label class="ny-field">
              <span>第 3 名差距</span>
              <input type="text" placeholder="+0:28" data-ny-f="gap3">
            </label>
          </div>
          <div class="ny-calib-actions">
            <button type="button" class="ny-chip-btn is-red" data-ny-apply-preview>本地预览到地图</button>
            <button type="button" class="ny-chip-btn" data-ny-copy-json>复制 JSON</button>
            <button type="button" class="ny-chip-btn" data-ny-download-json>下载 newyear-live.json</button>
            <button type="button" class="ny-chip-btn" data-ny-reset-preview>重置为文件数据</button>
            <span class="ny-calib-msg" data-ny-calib-msg></span>
          </div>
          <pre class="ny-json-preview" data-ny-json-preview></pre>
        </div>
      </details>

      <!-- E. 资料来源折叠说明 -->
      ${course.sourceNote ? `
      <details class="ny-source-details">
        <summary>数据核实与官方来源说明（TBS / JITA / 月陆 Online / 群马县交通管制）</summary>
        <p>${escapeHtml(course.sourceNote)}</p>
      </details>` : ""}
    </div>
  `;

  containerEl.innerHTML = "";
  containerEl.appendChild(root);

  const q = (sel) => root.querySelector(sel);

  /* ========== 企业队横廊聚光卡 ========== */
  function renderCorpSpotlight() {
    const spot = q("[data-ny-corp-spotlight]");
    root.querySelectorAll("[data-ny-corp]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.nyCorp === state.selectedCorpId);
    });
    const team = teamMap.get(state.selectedCorpId);
    if (!team) {
      spot.hidden = true;
      return;
    }
    const relatedCount = alumni.filter((a) => a.corpId === team.id).length;
    const lineupHtml = team.lineup
      ? `<div class="ny-spot-lineup">${[1, 2, 3, 4, 5, 6, 7].map((n) => {
          const rName = team.lineup[String(n)] || "—";
          const intl = Number(team.intlLeg) === n ? " · 外援" : "";
          return `<div class="ny-spot-leg-cell"><span>${n}区${intl}</span><strong>${escapeHtml(rName)}</strong></div>`;
        }).join("")}</div>`
      : "";
    const reservesHtml = Array.isArray(team.reserves) && team.reserves.length
      ? `<div class="ny-spot-reserves"><strong>替补 5 人：</strong>${escapeHtml(team.reserves.join(" · "))}</div>`
      : "";
    spot.hidden = false;
    spot.style.setProperty("--corp-color", team.color || "#0066CC");
    spot.style.setProperty("--corp-dark", team.colorDark || "#161A20");
    spot.innerHTML = `
      <div class="ny-spot-main">
        <h3>${escapeHtml(team.name)}<small>${escapeHtml(team.jpName || "")}</small></h3>
        <p>${escapeHtml(team.headline || "")}</p>
      </div>
      <div class="ny-spot-actions">
        ${relatedCount ? `<button type="button" class="ny-spot-btn primary" data-ny-filter-corp="${escapeHtml(team.id)}">查看本队 ${relatedCount} 位箱根明星</button>` : ""}
        <button type="button" class="ny-spot-btn" data-ny-close-spot>收起</button>
      </div>
      ${lineupHtml}
      ${reservesHtml}`;
    spot.querySelector("[data-ny-close-spot]")?.addEventListener("click", () => {
      state.selectedCorpId = "";
      renderCorpSpotlight();
    });
    spot.querySelector("[data-ny-filter-corp]")?.addEventListener("click", () => {
      state.alumniFilter = "all";
      state.searchQuery = "";
      q("[data-ny-search]").value = "";
      renderAlumniFilters();
      renderAlumni();
      q("#ny-alumni-section")?.scrollIntoView({ behavior: "smooth" });
    });
  }

  root.querySelectorAll("[data-ny-corp]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.nyCorp;
      state.selectedCorpId = state.selectedCorpId === id ? "" : id;
      renderCorpSpotlight();
      renderAlumniFilters();
      renderAlumni();
    });
  });

  /* ========== 三大看点跳转 ========== */
  root.querySelectorAll("[data-ny-topic]").forEach((row) => {
    row.addEventListener("click", () => {
      const item = TOPIC_ITEMS[Number(row.dataset.nyTopic)];
      if (!item) return;
      if (item.leg) {
        selectLeg(item.leg);
        q("#ny-map-section")?.scrollIntoView({ behavior: "smooth" });
      } else if (item.teamId) {
        state.selectedCorpId = item.teamId;
        renderCorpSpotlight();
        renderAlumniFilters();
        renderAlumni();
        root.querySelector(".ny-teams-band")?.scrollIntoView({ behavior: "smooth" });
      }
    });
  });

  root.querySelectorAll("[data-ny-scroll]").forEach((btn) => {
    btn.addEventListener("click", () => {
      q(btn.dataset.nyScroll)?.scrollIntoView({ behavior: "smooth" });
    });
  });

  /* ========== 双引擎地图：MapLibre 3D + GeoJSON 真实矢量 SVG ========== */
  function setMapEngine(engine, statusText = "") {
    state.mapEngine = engine;
    const is3d = engine === "3d";
    q("[data-ny-3d-wrap]").hidden = !is3d;
    q("[data-ny-cam-bar]").hidden = !is3d;
    q("[data-ny-svg-wrap]").hidden = is3d;
    root.querySelectorAll("[data-ny-engine]").forEach((b) => {
      b.classList.toggle("active", b.dataset.nyEngine === engine);
    });
    if (is3d) {
      if (!state.map3dInitStarted) initMap3d();
      else if (state.map3dReady) state.map3d.resize();
    } else if (statusText) {
      q("[data-ny-3d-status]").textContent = statusText;
    }
    renderLegBadges();
    renderTickerAndMap(true);
  }

  function setNyStatus(msg, isWarn = false) {
    const el = q("[data-ny-3d-status]");
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle("is-warn", Boolean(isWarn));
  }

  function setNyBasemap(mode) {
    if (!["satellite", "relief", "vector"].includes(mode)) return;
    state.basemap = mode;
    if (!state.map3dReady || !state.map3d) return;
    if (state.map3d.getLayer("ny-satellite-basemap")) {
      state.map3d.setLayoutProperty("ny-satellite-basemap", "visibility", mode === "satellite" ? "visible" : "none");
    }
    if (state.map3d.getLayer("ny-relief-basemap")) {
      state.map3d.setLayoutProperty("ny-relief-basemap", "visibility", mode === "relief" ? "visible" : "none");
    }
    if (state.map3d.getLayer("ny-hillshade")) {
      const hsExag = mode === "relief" ? 0.72 : (mode === "vector" ? 0.68 : 0.85);
      state.map3d.setPaintProperty("ny-hillshade", "hillshade-exaggeration", hsExag);
    }
  }

  function parseNyGapSeconds(gapStr) {
    const s = String(gapStr ?? "").trim();
    if (!s) return null;
    if (/领跑|领先|并列/.test(s)) return 0;
    const mmss = s.match(/^\+?\s*(\d{1,2})\s*[:：分]\s*(\d{1,2})/);
    if (mmss) return Number(mmss[1]) * 60 + Number(mmss[2]);
    const secOnly = s.match(/^\+?\s*(\d{1,3})\s*秒/);
    if (secOnly) return Number(secOnly[1]);
    return null;
  }

  function getNyRouteBounds() {
    let minLng = Infinity;
    let maxLng = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (const feat of geo.features || []) {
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

  function fitNyTopdown(duration = 0) {
    if (!state.map3dReady || !state.map3d) return;
    const bounds = getNyRouteBounds();
    if (!bounds) return;
    const isMobile = window.innerWidth <= 680;
    const padding = isMobile
      ? { top: 60, bottom: 60, left: 52, right: 54 }
      : { top: 60, bottom: 56, left: 76, right: 76 };
    state.map3d.fitBounds(bounds, {
      padding,
      pitch: 18,
      bearing: 0,
      maxZoom: 11.4,
      duration,
      essential: true,
    });
  }

  function setNyExaggeration(val) {
    const num = Number(val);
    if (!Number.isFinite(num) || num <= 0) return;
    state.exaggeration = num;
    if (!state.map3dReady || !state.map3d) return;
    state.map3d.setTerrain({ source: "ny-dem", exaggeration: state.exaggeration });
  }

  function setNyRouteColorMode(mode) {
    if (!["elevation", "leg"].includes(mode)) return;
    state.routeColorMode = mode;
    const legEl = q("[data-ny-legend]");
    if (legEl) legEl.hidden = mode !== "elevation";
    update3dActiveLeg();
  }

  function setNyAutoFollow(enabled) {
    const next = Boolean(enabled);
    if (state.autoFollow === next) return;
    state.autoFollow = next;
    const btn = q("[data-ny-follow-btn]");
    if (btn) {
      btn.classList.toggle("is-follow-active", next);
      btn.classList.toggle("active", next);
      btn.setAttribute("aria-pressed", String(next));
      btn.textContent = next ? "跟拍中 · 点取消" : "低空跟拍";
    }
    if (next && state.map3dReady && state.map3d) {
      const curKm = state.displayKm;
      const back = lngLatForKm(Math.max(0, curKm - 0.35));
      const ahead = lngLatForKm(Math.min(totalKm, curKm + 0.65));
      const targetBearing = haversineKm(back, ahead) > 0.05 ? bearingBetween(back, ahead) : state.smoothedBearing;
      state.smoothedBearing = targetBearing;
      state.followFlyingUntil = Date.now() + 950;
      state.map3d.flyTo({
        center: state.lastLeadLngLat,
        zoom: geo.cameras?.follow?.zoom || 12.8,
        pitch: geo.cameras?.follow?.pitch || 66,
        bearing: targetBearing,
        duration: 900,
        essential: true,
      });
    }
  }

  function update3dActiveLeg() {
    if (!state.map3dReady || !state.map3d.getLayer("ny-route-line")) return;
    if (state.map3d.getLayer("ny-route-active-glow")) {
      state.map3d.setFilter("ny-route-active-glow", ["==", ["get", "leg"], state.activeLeg]);
    }
    if (state.routeColorMode === "elevation") {
      state.map3d.setPaintProperty("ny-route-line", "line-color", [
        "interpolate",
        ["linear"],
        ["get", "elevM"],
        40, "#0EA5A4",
        75, "#22C55E",
        115, "#F59E0B",
        155, "#EA580C",
      ]);
      state.map3d.setPaintProperty("ny-route-line", "line-width", [
        "case",
        ["==", ["get", "leg"], state.activeLeg],
        7.5,
        4.8,
      ]);
      state.map3d.setPaintProperty("ny-route-line", "line-opacity", [
        "case",
        ["==", ["get", "leg"], state.activeLeg],
        0.98,
        0.82,
      ]);
    } else {
      state.map3d.setPaintProperty("ny-route-line", "line-color", [
        "case",
        ["==", ["get", "leg"], state.activeLeg],
        "#D70016",
        "#0F5C55",
      ]);
      state.map3d.setPaintProperty("ny-route-line", "line-width", [
        "case",
        ["==", ["get", "leg"], state.activeLeg],
        7.5,
        4.6,
      ]);
      state.map3d.setPaintProperty("ny-route-line", "line-opacity", 0.95);
    }
  }

  function fly3dPreset(preset) {
    if (!state.map3dReady) return;
    if (preset === "follow") {
      setNyAutoFollow(!state.autoFollow);
      return;
    }
    if (preset === "topdown") {
      setNyAutoFollow(false);
      fitNyTopdown(900);
      return;
    }
    setNyAutoFollow(false);
    const cam = geo.cameras?.[preset] || geo.cameras?.overview;
    if (cam) state.map3d.flyTo({ ...cam, duration: 1000 });
  }

  async function initMap3d() {
    if (state.map3dInitStarted) return;
    state.map3dInitStarted = true;
    setNyStatus("正在加载群马 3D 地形…", false);
    try {
      const container = q("#ny-map-3d");
      if (!container) throw new Error("缺少 3D 地图容器");
      const testCanvas = document.createElement("canvas");
      const gl = testCanvas.getContext("webgl") || testCanvas.getContext("experimental-webgl");
      if (!gl) throw new Error("浏览器不支持 WebGL");

      await Promise.all([loadStylesheet(MAPLIBRE_CSS), loadScript(MAPLIBRE_JS)]);
      const ml = window.maplibregl;
      const ov = geo.cameras?.topdown || geo.cameras?.overview || { center: [139.189, 36.333], zoom: 10.2, pitch: 18, bearing: 0 };

      const map = new ml.Map({
        container,
        style: OPENFREEMAP_STYLE,
        center: ov.center,
        zoom: ov.zoom,
        pitch: ov.pitch,
        bearing: ov.bearing,
        maxPitch: 82,
        attributionControl: false,
      });
      const collapseMobileAttrib = () => {
        if (window.innerWidth > 680) return;
        const attribEl = container.querySelector(".maplibregl-ctrl-attrib");
        attribEl?.classList.remove("maplibregl-compact-show");
        attribEl?.removeAttribute("open");
      };
      map.addControl(new ml.AttributionControl({ compact: true }), "bottom-right");
      map.addControl(new ml.NavigationControl({ visualizePitch: true }), "top-right");
      collapseMobileAttrib();
      map.once("load", collapseMobileAttrib);
      setTimeout(collapseMobileAttrib, 400);

      map.on("error", (ev) => {
        const srcId = ev?.sourceId || "";
        const msg = String(ev?.error?.message || ev?.error || "");
        if (srcId === "ny-dem" || srcId === "ny-hillshade-dem" || msg.includes("terrarium") || msg.includes("elevation-tiles")) {
          state.demErrorCount += 1;
        }
      });

      const loadTimeout = new Promise((_, reject) => {
        const t = setTimeout(() => reject(new Error("3D 瓦片加载超时")), 18000);
        map.once("style.load", () => clearTimeout(t));
      });
      await Promise.race([new Promise((r) => map.once("style.load", r)), loadTimeout]);

      const layers = map.getStyle()?.layers || [];
      const waterAnchor = findAnchorId(layers, ["waterway_tunnel", "water"]);
      const waterFillAnchor = findAnchorId(layers, ["water"]);
      const labelAnchor = findAnchorId(layers, ["boundary_3", "waterway_line_label"], true);

      // 双 DEM 源：ny-dem 负责 3D 起伏，ny-hillshade-dem 负责锐利山体阴影
      if (!map.getSource("ny-dem")) {
        map.addSource("ny-dem", {
          type: "raster-dem",
          tiles: [TERRARIUM_DEM],
          tileSize: 256,
          encoding: "terrarium",
          maxzoom: 14,
        });
      }
      if (!map.getSource("ny-hillshade-dem")) {
        map.addSource("ny-hillshade-dem", {
          type: "raster-dem",
          tiles: [TERRARIUM_DEM],
          tileSize: 256,
          encoding: "terrarium",
          maxzoom: 14,
        });
      }
      map.setTerrain({ source: "ny-dem", exaggeration: state.exaggeration });

      if (typeof map.setSky === "function") {
        try {
          map.setSky({
            "sky-color": "#74B3E8",
            "sky-horizon-blend": 0.52,
            "horizon-color": "#E6F0F8",
            "horizon-fog-blend": 0.48,
            "fog-color": "#D9E6F2",
            "fog-ground-blend": 0.22,
          });
        } catch {
          // ignore
        }
      }

      map.addSource("ny-gsi-relief", {
        type: "raster",
        tiles: [GSI_RELIEF],
        tileSize: 256,
        maxzoom: 15,
        attribution: "国土地理院",
      });
      map.addLayer(
        {
          id: "ny-relief-basemap",
          type: "raster",
          source: "ny-gsi-relief",
          layout: { visibility: state.basemap === "relief" ? "visible" : "none" },
          paint: { "raster-opacity": 0.96, "raster-contrast": 0.08 },
        },
        waterAnchor
      );

      map.addLayer(
        {
          id: "ny-hillshade",
          type: "hillshade",
          source: "ny-hillshade-dem",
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

      map.addSource("ny-gsi-satellite", {
        type: "raster",
        tiles: [GSI_SATELLITE],
        tileSize: 256,
        maxzoom: 18,
        attribution: "国土地理院",
      });
      map.addLayer(
        {
          id: "ny-satellite-basemap",
          type: "raster",
          source: "ny-gsi-satellite",
          layout: { visibility: state.basemap === "satellite" ? "visible" : "none" },
          paint: { "raster-opacity": 0.97, "raster-contrast": 0.06, "raster-saturation": 0.05 },
        },
        labelAnchor
      );

      // 细分地势渐变赛道
      map.addSource("ny-route-segments", { type: "geojson", data: buildNyRouteSegmentsGeoJson(geo) });
      map.addLayer({
        id: "ny-route-active-glow",
        type: "line",
        source: "ny-route-segments",
        layout: { "line-join": "round", "line-cap": "round" },
        filter: ["==", ["get", "leg"], state.activeLeg],
        paint: { "line-color": "#FDE047", "line-width": 13, "line-blur": 5, "line-opacity": 0.55 },
      });
      map.addLayer({
        id: "ny-route-casing",
        type: "line",
        source: "ny-route-segments",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": "#FFFFFF", "line-width": 8.5, "line-opacity": 0.92 },
      });
      map.addLayer({
        id: "ny-route-line",
        type: "line",
        source: "ny-route-segments",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": "#0F5C55", "line-width": 4.8, "line-opacity": 0.95 },
      });
      map.on("click", "ny-route-line", (e) => {
        const legNum = Number(e.features?.[0]?.properties?.leg);
        if (legNum) selectLeg(legNum);
      });
      map.on("mouseenter", "ny-route-line", () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", "ny-route-line", () => { map.getCanvas().style.cursor = ""; });

      const releaseFollow = (e) => {
        if (state.autoFollow && e?.originalEvent) setNyAutoFollow(false);
      };
      map.on("dragstart", releaseFollow);
      map.on("pitchstart", releaseFollow);
      map.on("rotatestart", releaseFollow);
      map.on("wheel", releaseFollow);

      // 3D 上毛三山标高牌（赤城山 / 榛名山 / 妙义山）
      for (const mt of geo.geography?.mountains || []) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `ml-peak-pin${mt.name === "赤城山" ? " is-featured" : ""}`;
        btn.innerHTML = `<span class="peak-tri">▲</span><span class="peak-name">${escapeHtml(mt.name)}</span><span class="peak-elev">${escapeHtml(mt.elev || "")}</span>`;
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          setNyAutoFollow(false);
          map.flyTo({
            center: mt.coords,
            zoom: 11.4,
            pitch: 72,
            bearing: mt.name === "赤城山" ? -18 : (mt.name === "榛名山" ? 28 : 42),
            duration: 1100,
          });
        });
        new ml.Marker({ element: btn, anchor: "bottom" }).setLngLat(mt.coords).addTo(map);
      }

      for (const lm of geo.landmarks || []) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ny-ml-pin";
        btn.innerHTML = `<span class="dot ${lm.key === "prefecture" ? "is-start" : ""}"></span><span class="txt">${escapeHtml(lm.name)}</span>`;
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const targetLeg = (geo.features || []).find((ft) => Math.abs(ft.properties.startKm - lm.km) < 0.2)?.properties.leg || 1;
          selectLeg(targetLeg);
        });
        new ml.Marker({ element: btn, anchor: "bottom" }).setLngLat(lm.coords).addTo(map);
      }

      state.runnerMarkers = [];
      for (let i = 0; i < 6; i++) {
        const markerEl = document.createElement("div");
        markerEl.className = i === 0 ? "ml-runner-lead" : "ml-runner-chase";
        if (i === 0) {
          markerEl.innerHTML = `<span class="ml-runner-tip"></span><span class="ml-runner-label">领跑</span><span class="ml-runner-core"></span>`;
        } else {
          markerEl.innerHTML = `<span class="ml-runner-tip"></span><span class="ml-runner-pill"></span><span class="ml-runner-chase-dot"></span>`;
        }
        markerEl.addEventListener("click", (e) => {
          e.stopPropagation();
          const wasOpen = markerEl.classList.contains("is-tip-open");
          state.runnerMarkers.forEach((rm) => rm.el.classList.remove("is-tip-open"));
          if (!wasOpen) markerEl.classList.add("is-tip-open");
        });
        const marker = new ml.Marker({ element: markerEl, anchor: "center", opacityWhenCovered: "1" })
          .setLngLat(state.lastLeadLngLat)
          .addTo(map);
        state.runnerMarkers.push({ marker, el: markerEl });
      }
      map.on("click", () => {
        state.runnerMarkers.forEach((rm) => rm.el.classList.remove("is-tip-open"));
      });
      map.on("zoom", () => layoutNySpotlightPills());
      map.on("moveend", () => layoutNySpotlightPills());

      state.map3d = map;
      state.map3dReady = true;
      setNyBasemap(state.basemap);
      update3dActiveLeg();
      fitNyTopdown(0);
      setNyStatus("高空俯瞰实时地图就绪 · 可切 3D 视角", false);
      renderTickerAndMap(true);

      const checkNyDem = () => {
        if (!state.map3dReady || state.demVerified) return;
        state.demCheckAttempts += 1;
        let elev = null;
        if (typeof map.queryTerrainElevation === "function") {
          try {
            elev = map.queryTerrainElevation([139.193, 36.560]);
          } catch {
            elev = null;
          }
        }
        if (elev !== null && Number.isFinite(elev) && elev > 400) {
          state.demVerified = true;
          if (state.demCheckTimer) { clearTimeout(state.demCheckTimer); state.demCheckTimer = null; }
          setNyStatus("高空俯瞰实时地图就绪 · 3D 地形已激活（赤城山 1828m）", false);
          return;
        }
        if (state.demCheckAttempts >= 3 || (state.demErrorCount >= 3 && state.demCheckAttempts >= 2)) {
          if (elev === null || elev <= 10) {
            setNyStatus("高程瓦片加载受限（可切矢量路线图）", true);
          }
        }
      };
      map.on("idle", checkNyDem);
      state.demCheckTimer = setTimeout(checkNyDem, 4500);
      setTimeout(checkNyDem, 9000);
    } catch (err) {
      setNyStatus(`已自动切换矢量图（${err?.message || "离线"}）`, true);
      setMapEngine("svg");
    }
  }

  function renderLegBadges() {
    const layer = q("#ny-leg-badges");
    if (!layer) return;
    layer.innerHTML = "";
    for (const f of geo.features || []) {
      const legNum = f.properties.leg;
      const pathEl = q(`#ny-leg-path-${legNum}`);
      if (!pathEl) continue;
      const isActive = legNum === state.activeLeg;
      pathEl.classList.toggle("is-active", isActive);
      const midPt = sampleLineByRatio(f.geometry.coordinates, 0.5);
      const [mx, my] = projected.proj(midPt);
      const g = svgEl("g", {
        class: "ny-leg-badge",
        transform: `translate(${mx.toFixed(1)},${my.toFixed(1)})`,
        role: "button",
        tabindex: "0",
        "aria-label": `切换至${legNum}区`,
      });
      g.appendChild(svgEl("rect", {
        x: -20, y: -11, width: 40, height: 22, rx: 11,
        fill: isActive ? "#D70016" : "#1E2022",
        stroke: "#FFFFFF", "stroke-width": 1.6,
      }));
      g.appendChild(svgEl("text", {
        x: 0, y: 4, "text-anchor": "middle", "font-size": 11, "font-weight": 800, fill: "#FFFFFF",
      }, `${legNum}区`));
      g.addEventListener("click", () => selectLeg(legNum));
      layer.appendChild(g);
    }
  }

  function buildNyMapRunners(standings, legNum) {
    const fullStandings = (standings || []).map((item, idx) => {
      const team = teamMap.get(item.teamId);
      const runnerName = item.runner || (legNum ? (team?.lineup?.[String(legNum)] || "") : "");
      return {
        ...item,
        rank: Number(item.rank) || (idx + 1),
        shortName: team?.shortName || item.name,
        color: team?.color || "#475569",
        runnerName,
      };
    });
    const top3 = fullStandings.slice(0, 3).map((item, idx) => ({
      ...item,
      kind: idx === 0 ? "lead" : "chase",
    }));
    const used = new Set(top3.map((x) => x.teamId));
    const spotlightIds = new Set();
    const extras = [];
    for (const tid of NY_SPOTLIGHT_POOL) {
      if (extras.length >= 2) break;
      if (used.has(tid)) continue;
      const hit = fullStandings.find((s) => s.teamId === tid);
      if (!hit) continue;
      used.add(tid);
      spotlightIds.add(tid);
      extras.push({
        ...hit,
        kind: "spotlight",
        badgeText: `${hit.shortName} ${hit.rank}位`,
      });
    }
    return {
      mapRunners: [...top3, ...extras],
      spotlightIds,
      fullStandings,
    };
  }

  function renderNyLiveLbRow(item, spotlightIds) {
    const isLeader = item.rank === 1;
    const isSpot = spotlightIds.has(item.teamId);
    const cls = ["ny-live-lb-row", isLeader ? "is-leader" : "", isSpot ? "is-spotlight" : ""].filter(Boolean).join(" ");
    const tagHtml = isSpot ? `<span class="ny-live-lb-tag">关注</span>` : "";
    const runnerHtml = item.runnerName ? escapeHtml(item.runnerName) : "—";
    return `<div class="${cls}">
      <span class="ny-live-lb-rank" style="background:${escapeHtml(item.color)}">${item.rank}</span>
      <span class="ny-live-lb-team">${escapeHtml(item.shortName)}</span>${tagHtml}
      <span class="ny-live-lb-runner">${runnerHtml}</span>
      <span class="ny-live-lb-gap">${escapeHtml(item.gap || "")}</span>
    </div>`;
  }

  function renderNyLegStarsHtml(legNum, fullStandings, showRank) {
    const safeLeg = Number(legNum) || 1;
    const pool = NY_LEG_STARS[safeLeg] || NY_LEG_STARS[1];
    const rankMap = new Map((fullStandings || []).map((s) => [s.teamId, s.rank]));
    const chips = [];
    for (const tid of pool) {
      const team = teamMap.get(tid);
      if (!team) continue;
      const runner = team.lineup?.[String(safeLeg)] || "";
      if (!runner) continue;
      const rank = showRank ? rankMap.get(tid) : null;
      const sub = rank ? `${team.shortName} ${rank}位` : team.shortName;
      chips.push(`<span class="ny-star-chip"><span class="ny-star-dot" style="background:${escapeHtml(team.color || "#475569")}"></span>${escapeHtml(runner)}<span class="ny-star-sub">${escapeHtml(sub)}</span></span>`);
    }
    if (!chips.length) return "";
    const label = showRank ? `${safeLeg}区看点` : `${safeLeg}区焦点（非排名）`;
    return `<span class="ny-live-lb-stars-label">${escapeHtml(label)}</span>${chips.join("")}`;
  }

  function renderNyLiveLeaderboard(cur, leg, fullStandings, spotlightIds, mapRunners) {
    const wrap = q("[data-ny-live-lb]");
    if (!wrap) return;
    const show = state.viewMode === "live" || cur.isPreview;
    wrap.hidden = !show;
    if (!show) return;
    const metaEl = q("[data-ny-lb-meta]");
    const expandBtn = q("[data-ny-lb-expand]");
    const bodyEl = q("[data-ny-lb-body]");
    const pinnedEl = q("[data-ny-live-lb-pinned]");
    const starsEl = q("[data-ny-live-lb-stars]");
    const legendEl = q("[data-ny-live-lb-legend]");
    const starLegNum = (leg && leg.leg) || cur.leg || 1;

    if (cur.raceMode === "pre_race" && !cur.isPreview) {
      if (metaEl) metaEl.textContent = "赛前待机";
      if (expandBtn) expandBtn.hidden = true;
      if (pinnedEl) { pinnedEl.hidden = true; pinnedEl.innerHTML = ""; }
      if (legendEl) { legendEl.hidden = true; legendEl.innerHTML = ""; }
      if (starsEl) {
        const html = renderNyLegStarsHtml(starLegNum, [], false);
        starsEl.hidden = !html;
        starsEl.innerHTML = html;
      }
      if (bodyEl) {
        bodyEl.innerHTML = `<div class="ny-live-lb-prerace"><strong>2027-01-01 ${escapeHtml(startTimeCst)} CST 开跑后自动展示实时排名</strong><br />第 1 中继所通过后同步 JAIC 官方全 37 队顺位（默认显示前 10 名，可展开全部）；地图同步标注「实时前 3 名 + 2 支热门企业队（GMO / 丰田 / 旭化成等）」，掉出前 10 自动置底钉住。</div>`;
      }
      return;
    }

    if (cur.isAutoGun && !cur.isPreview) {
      if (metaEl) metaEl.textContent = `1区进行中 · ${cur.timeCst} CST`;
      if (expandBtn) expandBtn.hidden = true;
      if (pinnedEl) { pinnedEl.hidden = true; pinnedEl.innerHTML = ""; }
      if (legendEl) { legendEl.hidden = true; legendEl.innerHTML = ""; }
      if (starsEl) {
        const html = renderNyLegStarsHtml(starLegNum, [], false);
        starsEl.hidden = !html;
        starsEl.innerHTML = html;
      }
      if (bodyEl) {
        bodyEl.innerHTML = `<div class="ny-live-lb-prerace"><strong>第 1 区大集团行进中 · 预计 08:49 通过高崎市役所（第 1 中继所）</strong><br />官方放出第 1 中继所计时后，此处将自动同步 JAIC 全 37 队实时排名与精确秒差，并在地图上展开前 3 名与热门企业队点位。</div>`;
      }
      return;
    }

    const totalCount = fullStandings.length;
    const isFin = cur.raceMode === "finished" && !cur.isPreview;
    const cpLabel = cur.checkpoint ? `${cur.checkpoint} · ` : "";
    if (metaEl) {
      metaEl.textContent = isFin
        ? `终局完赛 · 共 ${totalCount} 队 · 冠军 ${fullStandings[0]?.time || "4:47:24"}`
        : `${cpLabel}${cur.calibratedTimeCst || cur.timeCst} CST · 共 ${totalCount} 队${leg ? ` · ${leg.name}` : ""}`;
    }
    const canExpand = totalCount > 10;
    if (expandBtn) {
      expandBtn.hidden = !canExpand;
      expandBtn.setAttribute("aria-expanded", String(state.liveLbExpanded));
      expandBtn.textContent = state.liveLbExpanded ? "收起至前 10 ▴" : `展开全部 ${totalCount} 队 ▾`;
    }
    const visible = state.liveLbExpanded ? fullStandings : fullStandings.slice(0, 10);
    if (bodyEl) {
      bodyEl.innerHTML = `<div class="ny-live-lb-grid">${visible.map((it) => renderNyLiveLbRow(it, spotlightIds)).join("")}</div>`;
    }
    const pinnedItems = !state.liveLbExpanded
      ? fullStandings.filter((it) => it.rank > 10 && spotlightIds.has(it.teamId))
      : [];
    if (pinnedEl) {
      if (pinnedItems.length) {
        pinnedEl.hidden = false;
        pinnedEl.innerHTML = `<div class="ny-live-lb-pinned-label">掉出前 10 · 热门队当前位置</div><div class="ny-live-lb-grid">${pinnedItems.map((it) => renderNyLiveLbRow(it, spotlightIds)).join("")}</div>`;
      } else {
        pinnedEl.hidden = true;
        pinnedEl.innerHTML = "";
      }
    }
    if (starsEl) {
      const html = renderNyLegStarsHtml(starLegNum, fullStandings, true);
      starsEl.hidden = !html;
      starsEl.innerHTML = html;
    }
    const extras = (mapRunners || []).slice(3);
    if (legendEl) {
      if (extras.length) {
        const desc = extras.map((e) => `${e.shortName}（${e.rank}位）`).join("、");
        legendEl.hidden = false;
        legendEl.textContent = `地图已标：实时前 3 名 + ${desc}（点击圆点可查看选手与秒差）`;
      } else {
        legendEl.hidden = true;
        legendEl.innerHTML = "";
      }
    }
  }

  function layoutNySpotlightPills() {
    if (!state.map3dReady || !state.map3d || !state.runnerMarkers.length) return;
    const occupied = [];
    const lead = state.runnerMarkers[0];
    if (lead && lead.el.style.display !== "none") {
      const lp = state.map3d.project(lead.marker.getLngLat());
      const leadText = lead.el.querySelector(".ml-runner-label")?.textContent || "领跑";
      const lw = Math.max(76, Math.min(200, leadText.length * 10.5 + 22));
      occupied.push({ x1: lp.x - lw / 2 - 4, x2: lp.x + lw / 2 + 4, y1: lp.y - 40, y2: lp.y - 10 });
      occupied.push({ x1: lp.x - 10, x2: lp.x + 10, y1: lp.y - 10, y2: lp.y + 10 });
    }
    const intersects = (a, b) => !(a.x2 < b.x1 || a.x1 > b.x2 || a.y2 < b.y1 || a.y1 > b.y2);
    for (let idx = 1; idx < state.runnerMarkers.length; idx++) {
      const m = state.runnerMarkers[idx];
      if (!m || m.el.style.display === "none" || !m.el.classList.contains("is-spotlight")) continue;
      const pill = m.el.querySelector(".ml-runner-pill");
      if (!pill || !pill.textContent) continue;
      const p = state.map3d.project(m.marker.getLngLat());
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
      occupied.push({ x1: p.x - w / 2 - 3, x2: p.x + w / 2 + 3, y1: chosen.y1, y2: chosen.y2 });
      m.el.classList.toggle("is-pill-below", chosen.mode === "below");
      m.el.classList.toggle("is-pill-above-far", chosen.mode === "above-far");
      if (chosen.mode === "below") {
        m.el.style.setProperty("--pill-top", `${chosen.val}px`);
      } else if (chosen.mode === "above-far") {
        m.el.style.setProperty("--pill-bottom", `${chosen.val}px`);
      }
    }
  }

  function drawRunnersAtKm(km, mapRunners, paceMinPerKm = 2.9, runOpts = {}) {
    const safePace = Math.max(2.2, Number(paceMinPerKm) || 2.9);
    const isLive = Boolean(runOpts.isLive);
    const isAutoGun = Boolean(runOpts.isAutoGun);
    const isFinished = Boolean(runOpts.isFinished);
    const list = Array.isArray(mapRunners) ? mapRunners : [];
    const computeChase = (idx, fallbackOff) => {
      const item = list[idx];
      const isExtra = item?.kind === "spotlight";
      const gapSec = parseNyGapSeconds(item?.gap);
      if (gapSec !== null) {
        const rankOrder = Number(item?.rank) || (idx + 1);
        const kmGap = gapSec === 0 ? 0.04 * Math.min(rankOrder, 4) : (gapSec / 60) / safePace;
        return { km: Math.max(0, km - kmGap), show: km > 0.02 };
      }
      if (isExtra || isLive) return { km: 0, show: false };
      return {
        km: Math.max(0, km - (km > Math.abs(fallbackOff) ? Math.abs(fallbackOff) : 0)),
        show: km > (idx === 1 ? 0.2 : 0.4),
      };
    };
    const c2Info = computeChase(1, -0.35);
    const c3Info = computeChase(2, -0.75);
    const leadLngLat = lngLatForKm(km);
    const chase2LngLat = lngLatForKm(c2Info.km);
    const chase3LngLat = lngLatForKm(c3Info.km);
    state.lastLeadLngLat = leadLngLat;

    const c1 = isAutoGun ? "#D70016" : (list[0]?.color || teamMap.get(list[0]?.teamId)?.color || "#D70016");
    const c2 = list[1]?.color || teamMap.get(list[1]?.teamId)?.color || "#C59B43";
    const c3 = list[2]?.color || teamMap.get(list[2]?.teamId)?.color || "#0F5C55";
    const leadTeamObj = teamMap.get(list[0]?.teamId);
    const leadShort = list[0]?.shortName || leadTeamObj?.shortName || list[0]?.name || "领跑";
    const curLegNum = legByKm(km)?.leg || 1;
    const leadRunner = list[0]?.runnerName || leadTeamObj?.lineup?.[String(curLegNum)] || "";
    const txt = isFinished
      ? `夺冠：${leadShort}${list[0]?.time ? ` · ${list[0].time}` : ""}`
      : (isAutoGun
          ? `领先集团 · ${curLegNum}区 ${km.toFixed(1)}km`
          : (km <= 0.1
              ? (leadRunner ? `${leadShort} · ${leadRunner}（待起跑）` : `${leadShort} · 待起跑`)
              : (leadRunner ? `领跑：${leadShort} · ${leadRunner}` : `领跑：${leadShort} · ${km.toFixed(1)}km`)));

    // 同步 3D 标记（最多 6 个槽位：领跑 + 2 追击 + 最多 2 热门焦点队）
    if (state.map3dReady && state.runnerMarkers.length >= 3) {
      for (let idx = 0; idx < state.runnerMarkers.length; idx++) {
        const rm = state.runnerMarkers[idx];
        const tInfo = list[idx];
        if (!tInfo || (isAutoGun && idx > 0)) {
          rm.el.style.display = "none";
          rm.el.classList.remove("is-spotlight");
          continue;
        }
        const info = idx === 0 ? { km, show: true } : computeChase(idx, idx === 1 ? -0.35 : -0.75);
        const isExtra = tInfo.kind === "spotlight";
        if ((isExtra || isLive) && idx > 0 && !info.show) {
          rm.el.style.display = "none";
          rm.el.classList.remove("is-spotlight");
          continue;
        }
        rm.el.style.display = "";
        rm.marker.setLngLat(idx === 0 ? leadLngLat : lngLatForKm(info.km));
        const tObj = teamMap.get(tInfo.teamId);
        const col = tInfo.color || tObj?.color || "#475569";
        const rName = tInfo.runnerName || tObj?.lineup?.[String(curLegNum)] || "";
        const displayRank = Number(tInfo.rank) || (idx + 1);
        const tip = isFinished && displayRank === 1
          ? `冠军 · ${tInfo.shortName || tObj?.shortName || tInfo.name}${tInfo.time ? ` · ${tInfo.time}` : ""} · 夺冠`
          : `第${displayRank}名 · ${tInfo.shortName || tObj?.shortName || tInfo.name || "集团"}${rName ? ` · ${rName}` : ""}${tInfo.gap ? ` · ${tInfo.gap}` : ""}`;
        const tipNode = rm.el.querySelector(".ml-runner-tip");
        if (tipNode && tipNode.textContent !== tip) tipNode.textContent = tip;
        rm.el.setAttribute("title", tip);

        if (idx === 0) {
          const labelNode = rm.el.querySelector(".ml-runner-label");
          const coreNode = rm.el.querySelector(".ml-runner-core");
          if (labelNode) labelNode.textContent = txt;
          if (coreNode) coreNode.style.background = col;
          rm.el.style.zIndex = "10";
        } else {
          const dotNode = rm.el.querySelector(".ml-runner-chase-dot");
          if (dotNode) dotNode.style.background = col;
          const badgeText = String(tInfo.badgeText || "").trim();
          const showPill = Boolean(badgeText);
          rm.el.classList.toggle("is-spotlight", showPill);
          const pillNode = rm.el.querySelector(".ml-runner-pill");
          if (pillNode) {
            if (showPill) {
              if (pillNode.textContent !== badgeText) pillNode.textContent = badgeText;
              pillNode.style.setProperty("--pill-color", col);
            } else if (pillNode.textContent) {
              pillNode.textContent = "";
            }
          }
          rm.el.style.zIndex = showPill ? "11" : "6";
          rm.el.style.opacity = info.show ? "0.96" : "0";
        }
      }
      layoutNySpotlightPills();

      const now = Date.now();
      if (state.autoFollow && now > state.followFlyingUntil && now - state.lastFollowUpdateMs >= 140) {
        state.lastFollowUpdateMs = now;
        const back = lngLatForKm(Math.max(0, km - 0.35));
        const ahead = lngLatForKm(Math.min(totalKm, km + 0.65));
        const targetBearing = haversineKm(back, ahead) > 0.05 ? bearingBetween(back, ahead) : state.smoothedBearing;
        state.smoothedBearing = lerpBearing(state.smoothedBearing, targetBearing, 0.25);
        state.map3d.easeTo({
          center: leadLngLat,
          zoom: geo.cameras?.follow?.zoom || 12.8,
          pitch: geo.cameras?.follow?.pitch || 66,
          bearing: state.smoothedBearing,
          duration: 220,
          easing: (t) => t,
          essential: true,
        });
      }
    }

    // 同步真实投影 SVG 标记
    const [x1, y1] = projected.proj(leadLngLat);
    const [x2, y2] = projected.proj(chase2LngLat);
    const [x3, y3] = projected.proj(chase3LngLat);
    const d1 = q("#ny-runner-dot-1");
    const d2 = q("#ny-runner-dot-2");
    const d3 = q("#ny-runner-dot-3");
    const pulse = q("#ny-runner-pulse-1");
    const callout = q("#ny-runner-callout");
    const calloutText = q("#ny-runner-callout-text");
    if (!d1 || !callout || !calloutText) return;

    d1.setAttribute("cx", x1.toFixed(1)); d1.setAttribute("cy", y1.toFixed(1)); d1.setAttribute("fill", c1);
    pulse.setAttribute("cx", x1.toFixed(1)); pulse.setAttribute("cy", y1.toFixed(1)); pulse.setAttribute("fill", c1);
    d2.setAttribute("cx", x2.toFixed(1)); d2.setAttribute("cy", y2.toFixed(1)); d2.setAttribute("fill", c2); d2.style.opacity = c2Info.show ? "0.95" : "0";
    d3.setAttribute("cx", x3.toFixed(1)); d3.setAttribute("cy", y3.toFixed(1)); d3.setAttribute("fill", c3); d3.style.opacity = c3Info.show ? "0.9" : "0";

    calloutText.textContent = txt;
    const width = Math.max(108, Math.min(220, txt.length * 10.5 + 26));
    const rect = callout.querySelector("rect");
    if (rect) { rect.setAttribute("x", (-width / 2).toFixed(1)); rect.setAttribute("width", width.toFixed(1)); }
    const cx = Math.max(width / 2 + 10, Math.min(960 - width / 2 - 10, x1));
    const cy = y1 < 86 ? y1 + 42 : y1 - 24;
    callout.setAttribute("transform", `translate(${cx.toFixed(1)},${cy.toFixed(1)})`);
  }

  function animateRunnersTo(targetKm, topTeams, instant = false, paceMinPerKm = 2.9, runOpts = {}) {
    if (state.animFrame) { cancelAnimationFrame(state.animFrame); state.animFrame = null; }
    if (instant || Math.abs(targetKm - state.displayKm) < 0.08) {
      state.displayKm = targetKm;
      drawRunnersAtKm(targetKm, topTeams, paceMinPerKm, runOpts);
      return;
    }
    const startKm = state.displayKm;
    const startTs = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - startTs) / 260);
      const eased = 1 - Math.pow(1 - t, 3);
      state.displayKm = startKm + (targetKm - startKm) * eased;
      drawRunnersAtKm(state.displayKm, topTeams, paceMinPerKm, runOpts);
      if (t < 1) state.animFrame = requestAnimationFrame(step);
      else state.animFrame = null;
    };
    state.animFrame = requestAnimationFrame(step);
  }

  function renderTickerAndMap(instant = false) {
    const cur = currentTrackState();
    const leg = legByKm(cur.km) || legs[0];
    const lm = nearestLandmark(leg, cur.km);
    const { mapRunners, spotlightIds, fullStandings } = buildNyMapRunners(cur.standings, leg?.leg);
    q("[data-ny-preview-bar]").hidden = !state.previewLive;

    const tkMode = q("[data-ny-tk-mode]");
    tkMode.textContent = cur.modeLabel;
    tkMode.classList.toggle("is-preview", cur.isPreview);
    q("[data-ny-tk-leg]").textContent = leg ? `${leg.name} · 近${lm.name}` : `近${lm.name}`;
    q("[data-ny-tk-km]").textContent = `${cur.km.toFixed(1)} km`;
    q("[data-ny-tk-time]").textContent = `${cur.timeCst} CST`;
    q("[data-ny-tk-top3]").innerHTML = mapRunners.slice(0, 3).map((item, idx) => {
      const label = item.runnerName ? `${item.shortName} · ${item.runnerName}` : item.shortName;
      return `<span class="ny-top3-chip"><span class="ny-top3-rank" style="background:${escapeHtml(item.color || "#475569")}">${idx + 1}</span><span>${escapeHtml(label)}</span>${item.gap ? `<span class="ny-top3-gap">${escapeHtml(item.gap)}</span>` : ""}</span>`;
    }).join("");

    renderNyLiveLeaderboard(cur, leg, fullStandings, spotlightIds, mapRunners);

    const isLiveMode = state.viewMode === "live" && !cur.isPreview;
    const simDrawer = q("[data-ny-sim-drawer]");
    const simToggle = q("[data-ny-sim-toggle]");
    const liveStrip = q("[data-ny-live-strip]");
    const liveText = q("[data-ny-live-text]");
    if (simDrawer && simToggle && !cur.isPreview) {
      if (isLiveMode && state.simPlaying === false) {
        // 仅在处于实时模式时收起抽屉
      }
    }
    if (liveStrip && liveText) {
      liveStrip.hidden = !isLiveMode;
      if (isLiveMode) {
        if (cur.raceMode === "live") {
          if (cur.isAutoGun) {
            liveText.textContent = `实时追踪中 · ${startTimeCst} 鸣枪起跑，正按实时配速推进（约 08:49 第 1 中继所出官方排名）`;
          } else {
            liveText.textContent = `实时追踪中 · 经${cur.checkpoint ? ` ${cur.checkpoint}` : "官方定点"}校准（${cur.calibratedTimeCst} CST），正按配速实时推进`;
          }
        } else if (cur.raceMode === "finished") {
          liveText.textContent = "新年驿传已完赛 · 最终成绩已定格";
        } else {
          liveText.textContent = `赛前待机 · 2027-01-01 ${startTimeCst} CST 起跑后自动切换实时追踪`;
        }
      }
    }

    if (!state.userBrowsedLeg && state.viewMode === "live" && cur.raceMode === "live" && !cur.isPreview && leg && leg.leg !== state.activeLeg) {
      state.activeLeg = leg.leg;
      update3dActiveLeg();
      renderLegBadges();
      renderLegSidebar();
    }

    q("[data-ny-clock]").textContent = cur.timeCst;
    root.querySelectorAll("[data-ny-mode]").forEach((btn) => {
      btn.classList.toggle("active", !cur.isPreview && btn.dataset.nyMode === state.viewMode);
    });
    animateRunnersTo(cur.km, mapRunners, instant, cur.paceMinPerKm, {
      isLive: isLiveMode,
      isAutoGun: Boolean(cur.isAutoGun && !cur.isPreview),
      isFinished: cur.raceMode === "finished" && !cur.isPreview,
    });
  }

  function renderLegSidebar() {
    q("[data-ny-leg-pills]").innerHTML = legs.map((l) => `
      <button type="button" class="ny-leg-pill ${l.leg === state.activeLeg ? "active" : ""}" data-ny-leg-pill="${l.leg}">
        <strong>${escapeHtml(l.name)}</strong>
        <span>${Number(l.distanceKm).toFixed(1)}km</span>
      </button>
    `).join("");
    q("[data-ny-leg-pills]").querySelectorAll("[data-ny-leg-pill]").forEach((btn) => {
      btn.addEventListener("click", () => selectLeg(Number(btn.dataset.nyLegPill)));
    });

    const active = legs.find((l) => l.leg === state.activeLeg) || legs[0];
    if (!active) return;
    const lms = Array.isArray(active.landmarks) ? active.landmarks : [];
    const legRunnersHtml = featuredTeams.filter((t) => t.lineup?.[String(active.leg)]).length
      ? `<div class="ny-leg-runners-box">
          <div class="ny-leg-runners-title"><span>本区 10 强官方出赛选手</span><span>1/1 最终名单</span></div>
          <div class="ny-leg-runners-grid">
            ${featuredTeams.map((t) => {
              const r = t.lineup?.[String(active.leg)];
              if (!r) return "";
              const intl = Number(t.intlLeg) === active.leg ? "·外" : "";
              return `<div class="ny-leg-runner-chip"><span class="ny-leg-runner-dot" style="background:${escapeHtml(t.color || "#0F5C55")}"></span><span class="ny-leg-runner-team">${escapeHtml(t.shortName || t.name)}</span><span class="ny-leg-runner-name">${escapeHtml(r)}${intl}</span></div>`;
            }).join("")}
          </div>
        </div>`
      : "";
    q("[data-ny-leg-detail]").innerHTML = `
      <div class="ny-ld-kicker">
        <span class="ny-ld-num">${escapeHtml(active.name)}</span>
        ${active.nickname ? `<span class="ny-ld-nick">${escapeHtml(active.nickname)}</span>` : ""}
      </div>
      <h3 class="ny-ld-route">${escapeHtml(active.from)} → ${escapeHtml(active.to)}</h3>
      <div class="ny-ld-stats">
        <div class="ny-stat-box"><span>区间距离</span><strong>${Number(active.distanceKm).toFixed(1)} km</strong></div>
        <div class="ny-stat-box"><span>累计里程</span><strong>${Number(active.startKm).toFixed(1)}–${Number(active.endKm).toFixed(1)}</strong></div>
        <div class="ny-stat-box"><span>预计（北京）</span><strong>${escapeHtml(active.startTimeCst)}–${escapeHtml(active.endTimeCst)}</strong></div>
      </div>
      <p class="ny-ld-summary">${escapeHtml(active.summary || "")}</p>
      ${legRunnersHtml}
      <ul class="ny-lm-list">
        ${lms.map((lm) => `
          <li class="ny-lm-item">
            <span class="ny-lm-time">${escapeHtml(lm.timeCst)}</span>
            <span class="ny-lm-name">${escapeHtml(lm.name)}</span>
            <span class="ny-lm-km">${Number(lm.km).toFixed(1)} km</span>
          </li>
        `).join("")}
      </ul>
    `;
  }

  function selectLeg(legNum) {
    const leg = legs.find((l) => l.leg === legNum);
    if (!leg) return;
    state.activeLeg = legNum;
    state.userBrowsedLeg = true;
    if (!state.previewLive && state.viewMode === "sim") {
      state.simMin = Number(leg.startTimeMin || 0);
      q("[data-ny-slider]").value = String(state.simMin);
    }
    update3dActiveLeg();
    renderLegBadges();
    renderLegSidebar();
    renderTickerAndMap();
  }

  function stopSim() {
    state.simPlaying = false;
    if (state.simTimer) { clearInterval(state.simTimer); state.simTimer = null; }
    q("[data-ny-play]").textContent = "▶ 播放演练";
  }

  function toggleSim() {
    if (state.simPlaying) return stopSim();
    state.previewLive = null;
    state.viewMode = "sim";
    if (state.simMin >= totalEndMin - 2) state.simMin = 0;
    state.simPlaying = true;
    q("[data-ny-play]").textContent = "⏸ 暂停演练";
    state.simTimer = setInterval(() => {
      state.simMin = Math.min(totalEndMin, state.simMin + 2);
      q("[data-ny-slider]").value = String(state.simMin);
      const l = legByKm(kmFromMin(state.simMin));
      if (l && l.leg !== state.activeLeg) {
        state.activeLeg = l.leg;
        update3dActiveLeg();
        renderLegBadges();
        renderLegSidebar();
      }
      renderTickerAndMap(true);
      if (state.simMin >= totalEndMin) stopSim();
    }, 160);
  }

  /* ========== 倒计时 ========== */
  function updateCountdown() {
    const labelEl = q("[data-ny-cd-label]");
    const lv = effectiveLive();
    const diff = Date.parse(startIso) - Date.now();
    if (lv.mode === "finished") labelEl.textContent = "2027 新年驿传已完赛";
    else if (diff > 0) labelEl.textContent = "距 2027-01-01 鸣枪起跑还有";
    else if (lv.mode === "live") labelEl.textContent = "2027 新年驿传正在进行";
    else labelEl.textContent = "已过计划起跑时间 · 等待最新战况";
    const safe = Math.max(0, diff);
    setSplitFlap(q("[data-ny-cd-d]"), String(Math.floor(safe / 86400000)).padStart(2, "0"));
    setSplitFlap(q("[data-ny-cd-h]"), String(Math.floor((safe % 86400000) / 3600000)).padStart(2, "0"));
    setSplitFlap(q("[data-ny-cd-m]"), String(Math.floor((safe % 3600000) / 60000)).padStart(2, "0"));
    setSplitFlap(q("[data-ny-cd-s]"), String(Math.floor((safe % 60000) / 1000)).padStart(2, "0"));
  }

  /* ========== 箱根毕业明星筛选画廊 ========== */
  function matchesAlumniFilter(a) {
    if (state.selectedCorpId && a.corpId !== state.selectedCorpId) return false;
    const am = String(a.almaMater || "");
    if (state.alumniFilter === "2026" && !am.includes("2026届")) return false;
    if (state.alumniFilter === "aoyama" && !am.includes("青山学院")) return false;
    if (state.alumniFilter === "komazawa" && !am.includes("驹泽")) return false;
    if (state.alumniFilter === "others" && (am.includes("青山学院") || am.includes("驹泽"))) return false;
    const query = state.searchQuery.trim().toLowerCase();
    if (query) {
      return [a.runner, a.almaMater, a.corpTeam, a.note, a.entryStatus]
        .some((v) => String(v || "").toLowerCase().includes(query));
    }
    return true;
  }

  function renderAlumniFilters() {
    root.querySelectorAll("[data-ny-af]").forEach((b) => {
      b.classList.toggle("active", b.dataset.nyAf === state.alumniFilter);
    });
    const clearBtn = q("[data-ny-clear-corp]");
    const corp = teamMap.get(state.selectedCorpId);
    if (corp) {
      clearBtn.hidden = false;
      clearBtn.textContent = `只看 ${corp.shortName || corp.name} ✕`;
    } else {
      clearBtn.hidden = true;
    }
  }

  function renderAlumni() {
    const filtered = alumni.filter(matchesAlumniFilter);
    const grid = q("[data-ny-alumni-grid]");
    if (!filtered.length) {
      grid.innerHTML = `<div class="ny-empty">当前筛选条件下暂无对应毕业明星，点上方「清除企业队筛选」或切换分类试试。</div>`;
      return;
    }
    grid.innerHTML = filtered.map((a) => {
      const cs = corpStyleOf(a.corpId);
      const almaColor = a.almaColor || "#00995D";
      const isRookie = String(a.almaMater || "").includes("2026届");
      const initials = String(a.runner || "").slice(0, 1);
      const avatarHtml = a.photo
        ? `<img class="ny-avatar-img" src="${escapeHtml(a.photo)}" alt="${escapeHtml(a.runner)}官方头像" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" /><span class="ny-avatar-fallback" style="display:none">${escapeHtml(initials)}</span>`
        : `<span class="ny-avatar-fallback">${escapeHtml(initials)}</span>`;
      return `
        <article class="ny-alumni-card" style="--ny-team-color:${escapeHtml(cs.color)};--ny-team-dark:${escapeHtml(cs.dark)};--ny-corp-tint:${escapeHtml(cs.tint)};--alma-color:${escapeHtml(almaColor)}">
          <div class="ny-alumni-head">
            <div class="ny-avatar-wrap">${avatarHtml}</div>
            <div class="ny-alumni-info">
              <div class="ny-alumni-top">
                <span class="ny-runner-name">${escapeHtml(a.runner)}</span>
                <span class="ny-grad-badge ${isRookie ? "is-rookie" : ""}">${isRookie ? "应届首秀" : "往届名将"}</span>
              </div>
              <div class="ny-alumni-meta">
                <span class="ny-meta-tag is-corp">${escapeHtml(a.corpTeam)}</span>
                <span class="ny-meta-tag"><span class="ny-alma-dot" aria-hidden="true"></span>${escapeHtml(a.almaMater)}</span>
              </div>
            </div>
          </div>
          <p class="ny-alumni-note">${escapeHtml(a.note || "")}</p>
          ${renderShoeInlineChip(a.runner, { block: true })}
          <div class="ny-alumni-status">${escapeHtml(a.entryStatus || "待官方区间名单公布")}</div>
        </article>`;
    }).join("");
  }

  /* ========== 站长校准面板（仅 ?admin=1） ========== */
  const f = (name) => q(`[data-ny-f="${name}"]`);
  function updateLandmarkDatalist(legNum) {
    const leg = legs.find((l) => l.leg === legNum);
    const dl = q("[data-ny-lm-datalist]");
    if (!dl || !leg) return;
    dl.innerHTML = (leg.landmarks || [])
      .map((lm) => `<option value="${escapeHtml(lm.name)}">${Number(lm.km).toFixed(1)} km · ${escapeHtml(lm.timeCst)}</option>`)
      .join("");
  }
  function seedCalibForm(srcLive) {
    const src = srcLive || state.live;
    f("mode").value = src.mode || "live";
    f("leg").value = String(src.leg || 1);
    f("km").value = String(Number(src.km || 0).toFixed(1));
    f("timeCst").value = src.timeCst || startTimeCst;
    f("checkpoint").value = src.checkpoint || "";
    f("note").value = src.note || "";
    const top = src.topTeams || [];
    if (featuredTeams[0]) f("top1").value = teamMap.has(top[0]?.teamId) ? top[0].teamId : featuredTeams[0].id;
    if (featuredTeams[1]) f("top2").value = teamMap.has(top[1]?.teamId) ? top[1].teamId : featuredTeams[1].id;
    if (featuredTeams[2]) f("top3").value = teamMap.has(top[2]?.teamId) ? top[2].teamId : featuredTeams[2].id;
    f("gap2").value = top[1]?.gap || "+0:12";
    f("gap3").value = top[2]?.gap || "+0:28";
    updateLandmarkDatalist(Number(f("leg").value));
    refreshCalibPreviewJson();
  }
  function readCalibPayload() {
    const mode = f("mode").value;
    const legNum = Number(f("leg").value);
    const kmVal = Number(f("km").value);
    const timeVal = f("timeCst").value.trim();
    if (!Number.isFinite(kmVal) || kmVal < 0 || kmVal > totalKm) return { error: `累计公里数需在 0–${totalKm} 之间` };
    if (!isValidTimeCst(timeVal)) return { error: "北京时间请填写 HH:MM（如 08:51）" };
    const legObj = legs.find((l) => l.leg === legNum) || legs[0];
    const checkpoint = f("checkpoint").value.trim() || `${legObj?.name || `${legNum}区`}路段`;
    const topTeams = [];
    const seen = new Set();
    [f("top1").value, f("top2").value, f("top3").value].forEach((id, idx) => {
      if (!id || seen.has(id) || !teamMap.has(id)) return;
      seen.add(id);
      const rank = topTeams.length + 1;
      topTeams.push({
        rank,
        teamId: id,
        name: teamMap.get(id).name,
        gap: rank === 1 ? (mode === "pre_race" ? "待起跑" : "领跑") : (idx === 1 ? f("gap2").value.trim() : f("gap3").value.trim()),
      });
    });
    const note = f("note").value.trim() || `${topTeams[0]?.name || "领跑集团"} 正经过${checkpoint}附近。`;
    return {
      payload: {
        edition: Number(course.edition || 71),
        mode, leg: legNum, checkpoint,
        km: Number(kmVal.toFixed(1)),
        paceMinPerKm: 2.9,
        timestamp: `${course.date || "2027-01-01"}T${timeVal}:00+08:00`,
        timeCst: timeVal,
        source: "manual_override",
        sourceLabel: mode === "pre_race" ? "赛前待机" : (mode === "finished" ? "已完赛" : "手动校准"),
        topTeams, note,
      },
    };
  }
  function refreshCalibPreviewJson() {
    const res = readCalibPayload();
    const msgEl = q("[data-ny-calib-msg]");
    if (res.error) { msgEl.textContent = res.error; msgEl.classList.add("is-err"); return null; }
    msgEl.classList.remove("is-err");
    q("[data-ny-json-preview]").textContent = JSON.stringify(res.payload, null, 2);
    return res.payload;
  }
  function showCalibMsg(text, isErr = false) {
    const msgEl = q("[data-ny-calib-msg]");
    msgEl.textContent = text;
    msgEl.classList.toggle("is-err", isErr);
  }

  /* ========== 事件绑定 ========== */
  root.querySelectorAll("[data-ny-engine]").forEach((b) => {
    b.addEventListener("click", () => setMapEngine(b.dataset.nyEngine));
  });
  root.querySelectorAll("[data-ny-cam]").forEach((b) => {
    b.addEventListener("click", () => {
      const camKey = b.dataset.nyCam;
      if (camKey === "follow") {
        fly3dPreset("follow");
        return;
      }
      root.querySelectorAll("[data-ny-cam]").forEach((x) => {
        x.classList.remove("active");
        x.classList.remove("is-follow-active");
      });
      b.classList.add("active");
      fly3dPreset(camKey);
    });
  });
  q("[data-ny-style-toggle]")?.addEventListener("click", () => {
    const sub = q("[data-ny-cam-sub]");
    const btn = q("[data-ny-style-toggle]");
    if (!sub || !btn) return;
    const willOpen = sub.hidden;
    sub.hidden = !willOpen;
    btn.setAttribute("aria-expanded", String(willOpen));
    btn.textContent = willOpen ? "收起样式 ▴" : "样式设置 ▾";
  });
  q("[data-ny-live-refresh]")?.addEventListener("click", () => {
    state.userBrowsedLeg = false;
    pollLive(true);
  });
  root.querySelectorAll("[data-ny-basemap]").forEach((b) => {
    b.addEventListener("click", () => {
      root.querySelectorAll("[data-ny-basemap]").forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      setNyBasemap(b.dataset.nyBasemap);
    });
  });
  root.querySelectorAll("[data-ny-exag]").forEach((b) => {
    b.addEventListener("click", () => {
      root.querySelectorAll("[data-ny-exag]").forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      setNyExaggeration(Number(b.dataset.nyExag));
    });
  });
  root.querySelectorAll("[data-ny-route-color]").forEach((b) => {
    b.addEventListener("click", () => {
      root.querySelectorAll("[data-ny-route-color]").forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      setNyRouteColorMode(b.dataset.nyRouteColor);
    });
  });
  root.querySelectorAll("[data-ny-leg]").forEach((p) => {
    p.addEventListener("click", () => selectLeg(Number(p.dataset.nyLeg)));
  });
  q("[data-ny-sim-toggle]")?.addEventListener("click", () => {
    const drawer = q("[data-ny-sim-drawer]");
    const btn = q("[data-ny-sim-toggle]");
    if (!drawer || !btn) return;
    const willOpen = drawer.hidden;
    drawer.hidden = !willOpen;
    btn.setAttribute("aria-expanded", String(willOpen));
    btn.textContent = willOpen ? "收起演练 ▴" : "模拟演练 ▾";
  });
  q("[data-ny-lb-expand]")?.addEventListener("click", () => {
    state.liveLbExpanded = !state.liveLbExpanded;
    renderTickerAndMap(true);
  });
  root.querySelectorAll("[data-ny-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.previewLive = null;
      state.viewMode = btn.dataset.nyMode;
      state.userOverrodeMode = state.viewMode !== "live";
      const drawer = q("[data-ny-sim-drawer]");
      const toggleBtn = q("[data-ny-sim-toggle]");
      if (state.viewMode === "live") {
        stopSim();
        state.userBrowsedLeg = false;
        if (drawer) drawer.hidden = true;
        if (toggleBtn) { toggleBtn.setAttribute("aria-expanded", "false"); toggleBtn.textContent = "模拟演练 ▾"; }
      } else {
        if (drawer) drawer.hidden = false;
        if (toggleBtn) { toggleBtn.setAttribute("aria-expanded", "true"); toggleBtn.textContent = "收起演练 ▴"; }
      }
      renderTickerAndMap();
    });
  });
  q("[data-ny-play]").addEventListener("click", toggleSim);
  q("[data-ny-slider]").addEventListener("input", (e) => {
    stopSim();
    state.previewLive = null;
    state.viewMode = "sim";
    state.userOverrodeMode = true;
    state.simMin = Number(e.target.value);
    const l = legByKm(kmFromMin(state.simMin));
    if (l && l.leg !== state.activeLeg) {
      state.activeLeg = l.leg;
      update3dActiveLeg();
      renderLegBadges();
      renderLegSidebar();
    }
    renderTickerAndMap(true);
  });
  q("[data-ny-exit-preview]").addEventListener("click", () => {
    state.previewLive = null;
    renderTickerAndMap();
    updateCountdown();
  });

  root.querySelectorAll("[data-ny-af]").forEach((b) => {
    b.addEventListener("click", () => {
      state.alumniFilter = b.dataset.nyAf;
      renderAlumniFilters();
      renderAlumni();
    });
  });
  q("[data-ny-clear-corp]").addEventListener("click", () => {
    state.selectedCorpId = "";
    renderCorpSpotlight();
    renderAlumniFilters();
    renderAlumni();
  });
  q("[data-ny-search]").addEventListener("input", (e) => {
    state.searchQuery = e.target.value || "";
    renderAlumni();
  });

  root.querySelectorAll("[data-ny-f]").forEach((input) => {
    input.addEventListener("input", () => {
      if (input.dataset.nyF === "leg") {
        const legNum = Number(input.value);
        updateLandmarkDatalist(legNum);
        const legObj = legs.find((l) => l.leg === legNum);
        if (legObj) {
          f("km").value = Number(legObj.startKm).toFixed(1);
          f("timeCst").value = legObj.startTimeCst;
          f("checkpoint").value = legObj.from;
        }
      }
      refreshCalibPreviewJson();
    });
    input.addEventListener("change", refreshCalibPreviewJson);
  });
  q("[data-ny-apply-preview]").addEventListener("click", () => {
    const payload = refreshCalibPreviewJson();
    if (!payload) return;
    stopSim();
    state.previewLive = payload;
    state.activeLeg = payload.leg;
    update3dActiveLeg();
    renderLegBadges();
    renderLegSidebar();
    renderTickerAndMap();
    updateCountdown();
    showCalibMsg("已应用到本地地图预览（未改动线上文件）");
  });
  q("[data-ny-copy-json]").addEventListener("click", async () => {
    const payload = refreshCalibPreviewJson();
    if (!payload) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      showCalibMsg("已复制 JSON 到剪贴板");
    } catch {
      showCalibMsg("请手动复制下方 JSON");
    }
  });
  q("[data-ny-download-json]").addEventListener("click", () => {
    const payload = refreshCalibPreviewJson();
    if (!payload) return;
    const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "newyear-live.json";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showCalibMsg("已触发下载 newyear-live.json");
  });
  q("[data-ny-reset-preview]").addEventListener("click", () => {
    state.previewLive = null;
    seedCalibForm(state.live);
    state.activeLeg = Number(state.live.leg || 1);
    update3dActiveLeg();
    renderLegBadges();
    renderLegSidebar();
    renderTickerAndMap();
    updateCountdown();
    showCalibMsg("已重置为当前文件数据");
  });

  async function pollLive(force = false) {
    if (!force && state.live?.mode !== "live" && !isContainerVisible(containerEl)) return;
    try {
      const res = await fetch(`${LIVE_URL}?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) return;
      state.live = await res.json();
      if (!state.previewLive) {
        if (state.live.mode === "live" && !state.userOverrodeMode && state.viewMode !== "live") {
          state.viewMode = "live";
        }
        if (state.live.mode === "live" && state.viewMode === "live" && (force || !state.userBrowsedLeg)) {
          state.activeLeg = Number(state.live.leg || state.activeLeg);
          update3dActiveLeg();
          renderLegBadges();
          renderLegSidebar();
        }
        renderTickerAndMap();
        updateCountdown();
      }
    } catch { /* ignore */ }
  }

  function renderResultsSection() {
    const sec = q("#ny-results-section");
    if (!sec || !results2027) return;
    sec.hidden = false;
    const ch = results2027.champion || {};
    const teams = results2027.teams || [];
    const sections = results2027.sections || [];
    const stars = results2027.stars || [];

    let bodyHtml = "";
    if (state.resultsTab === "teams") {
      const visible = state.resultsExpanded ? teams : teams.slice(0, 10);
      const rows = visible.map((t) => {
        const isChamp = t.rank === 1;
        const relayStr = Array.isArray(t.relayRanks) && t.relayRanks.length ? `顺位 ${t.relayRanks.join("→")}` : "";
        const badge = isChamp
          ? `<span class="ny-res-badge seed">冠军</span>`
          : (t.isSeed ? `<span class="ny-res-badge seed">种子权</span>` : "");
        return `<div class="ny-res-row ${isChamp ? "is-champ" : ""}">
          <span class="ny-res-rank">${t.rank}</span>
          <span class="ny-res-bar" style="background:${escapeHtml(t.color || "#64748B")}"></span>
          <span class="ny-res-name">${escapeHtml(t.shortName || t.name)}${badge}</span>
          <span class="ny-res-sub">${escapeHtml(relayStr)}</span>
          <span class="ny-res-time">${escapeHtml(t.time)}</span>
          <span class="ny-res-gap ${isChamp ? "is-gold" : ""}">${escapeHtml(t.gap)}</span>
        </div>`;
      }).join("");
      const moreBtn = teams.length > 10
        ? `<button type="button" class="ny-res-more" data-ny-res-more>${state.resultsExpanded ? "收起至前 10 名 ▴" : `展开全部 ${teams.length} 队完赛成绩 ▾`}</button>`
        : "";
      bodyHtml = `<div class="ny-res-card"><div class="ny-res-list">${rows}</div>${moreBtn}</div>`;
    } else if (state.resultsTab === "sections") {
      const curSec = sections.find((s) => Number(s.leg) === Number(state.resultsLeg)) || sections[0];
      const allRows = curSec?.results || [];
      const visible = state.resultsExpanded ? allRows : allRows.slice(0, 12);
      const pills = sections.map((s) => `
        <button type="button" class="ny-res-leg-btn ${Number(s.leg) === Number(curSec?.leg) ? "active" : ""}" data-ny-res-leg="${s.leg}">
          ${escapeHtml(s.name)} ${Number(s.distanceKm).toFixed(1)}km
        </button>`).join("");
      const rows = visible.map((r) => {
        const badge = r.isRecord
          ? `<span class="ny-res-badge nsr">新纪录</span>`
          : (r.isWinner ? `<span class="ny-res-badge win">区间赏</span>` : (r.isIntl ? `<span class="ny-res-badge seed">外援</span>` : ""));
        return `<div class="ny-res-row ${r.isWinner ? "is-winner" : ""}">
          <span class="ny-res-rank">${r.rank}</span>
          <span class="ny-res-bar" style="background:${escapeHtml(r.color || "#64748B")}"></span>
          <span class="ny-res-name">${escapeHtml(r.name)}${badge}${renderShoeInlineChip(r.name)}</span>
          <span class="ny-res-sub">${escapeHtml(r.team)}</span>
          <span class="ny-res-time">${escapeHtml(r.time)}</span>
          <span class="ny-res-gap ${r.isWinner ? "is-red" : ""}">${escapeHtml(r.gap)}</span>
        </div>`;
      }).join("");
      const moreBtn = allRows.length > 12
        ? `<button type="button" class="ny-res-more" data-ny-res-more>${state.resultsExpanded ? "收起至前 12 名 ▴" : `展开本区全部 ${allRows.length} 人 ▾`}</button>`
        : "";
      bodyHtml = `<div class="ny-res-leg-pills">${pills}</div><div class="ny-res-card"><div class="ny-res-list">${rows}</div>${moreBtn}</div>`;
    } else if (state.resultsTab === "shoes") {
      bodyHtml = `<div id="ny-shoes-embedded" class="ny-res-card" style="padding:16px;"></div>`;
    } else {
      const cards = stars.map((st) => `
        <div class="ny-star-card ${st.isWinner ? "is-win" : ""}" style="--star-color:${escapeHtml(st.color || "#1677FF")}">
          <div class="ny-star-card-top">
            <span class="ny-star-card-name">${escapeHtml(st.name)}</span>
            <span class="ny-star-card-rank">${st.isRecord ? "新纪录" : (st.isWinner ? "区间赏" : `第${st.rank}名`)}</span>
          </div>
          <div class="ny-star-card-mid">
            <span>${escapeHtml(st.team)} · ${st.leg}区</span>
            <span class="ny-star-card-time">${escapeHtml(st.time)}</span>
          </div>
          <div class="ny-star-card-tag">${escapeHtml(st.tag)}</div>
          ${renderShoeInlineChip(st.name, { block: true })}
        </div>`).join("");
      bodyHtml = `<div class="ny-stars-grid">${cards}</div>`;
    }

    sec.innerHTML = `
      <div class="ny-lineup-head">
        <div>
          <span class="ny-dot-label"><span class="dot"></span>Official Final Results · 2027</span>
          <h2 class="ny-h2">第 71 回新年驿传 · 官方完赛成绩总览</h2>
        </div>
        <span class="ny-entries-badge">✓ JAIC 官方终局 37 队 / 7 区间全收录</span>
      </div>
      <div class="ny-champ-strip">
        <div>
          <div class="ny-champ-kicker">BACK-TO-BACK CHAMPION · 两连冠</div>
          <div class="ny-champ-title">冠军：${escapeHtml(ch.name || "GMO互联网集团")}</div>
          <div class="ny-champ-sub">${escapeHtml(ch.note || "")}</div>
        </div>
        <div class="ny-champ-stats">
          <div class="ny-champ-stat"><small>100km 总成绩</small><strong>${escapeHtml(ch.time || "4:47:24")}</strong></div>
          <div class="ny-champ-stat"><small>领先亚军</small><strong>${escapeHtml(ch.marginToSecond || "+3:34")}</strong></div>
          <div class="ny-champ-stat"><small>5区 黑田朝日</small><strong>46:13</strong></div>
        </div>
      </div>
      <div class="ny-res-tabs" role="tablist" aria-label="完赛成绩分类">
        <button type="button" class="ny-res-tab ${state.resultsTab === "teams" ? "active" : ""}" data-ny-res-tab="teams">各队成绩（${teams.length}队）</button>
        <button type="button" class="ny-res-tab ${state.resultsTab === "sections" ? "active" : ""}" data-ny-res-tab="sections">各区间成绩（1–7区）</button>
        <button type="button" class="ny-res-tab ${state.resultsTab === "stars" ? "active" : ""}" data-ny-res-tab="stars">明星选手战绩（${stars.length}人）</button>
        <button type="button" class="ny-res-tab ${state.resultsTab === "shoes" ? "active" : ""}" data-ny-res-tab="shoes">👟 选手战靴（9款）</button>
      </div>
      ${bodyHtml}
      <div class="tip-inline-bar is-ny-results" role="note">
        <span class="tip-inline-copy">整理完 37 队与 7 区间官方成绩 · 明早 05:45 接着盯箱根</span>
        <button class="tip-inline-btn" type="button" data-open-tip="ny-results" aria-haspopup="dialog" aria-controls="tip-modal">☕ 请喝热咖啡</button>
      </div>
    `;

    sec.querySelectorAll("[data-ny-res-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.resultsTab = btn.dataset.nyResTab;
        state.resultsExpanded = false;
        renderResultsSection();
      });
    });
    sec.querySelectorAll("[data-ny-res-leg]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.resultsLeg = Number(btn.dataset.nyResLeg);
        state.resultsExpanded = false;
        renderResultsSection();
      });
    });
    sec.querySelector("[data-ny-res-more]")?.addEventListener("click", () => {
      state.resultsExpanded = !state.resultsExpanded;
      renderResultsSection();
    });
    if (state.resultsTab === "shoes") {
      mountShoesShowcase(sec.querySelector("#ny-shoes-embedded"), { compact: true });
    }
  }

  /* ========== 首次渲染 ========== */
  renderLegBadges();
  renderLegSidebar();
  renderResultsSection();
  renderAlumniFilters();
  renderAlumni();
  ensureShoesCatalog().then((cat) => {
    if (cat) {
      renderResultsSection();
      renderAlumni();
    }
  });
  seedCalibForm(state.live);
  renderTickerAndMap(true);
  updateCountdown();
  initMap3d();

  state.countdownTimer = setInterval(updateCountdown, 1000);
  state.pollTimer = setInterval(() => pollLive(false), POLL_INTERVAL_MS);
  state.liveTickTimer = setInterval(() => {
    if (!state.previewLive && state.viewMode === "live" && isContainerVisible(containerEl) && currentTrackState().raceMode === "live") {
      renderTickerAndMap(false);
    }
  }, 5000);

  containerEl.__nyRefresh = () => {
    if (state.map3dReady) state.map3d.resize();
    else if (!state.map3dInitStarted) initMap3d();
    renderLegBadges();
    renderTickerAndMap(true);
    updateCountdown();
  };
}
