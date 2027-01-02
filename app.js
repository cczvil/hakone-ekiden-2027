import { renderUniformSvg, renderVerticalTasukiCard, renderRunningIconSvg } from "./js/uniforms.js?v=20270103c";
import { setSplitFlap } from "./js/flipclock.js?v=20270101l";
import { ensureShoesCatalog, mountShoesShowcase, mountHomeShoesPreview, renderShoeInlineChip, renderTeamGearBlock, renderAthleteShoeBlock, bindShoeGlobalEvents } from "./js/shoes.js?v=20270103c";

const HAKONE_SPOTLIGHT_POOL = ["waseda", "aoyama", "kokugakuin", "chuo", "komazawa"];

const SVG_NS = "http://www.w3.org/2000/svg";
const MY_TEAM_KEY = "hakone2027_my_team";
const A2HS_DISMISSED_KEY = "hakone2027_a2hs_dismissed";
const NY_GREET_DISMISSED_KEY = "hakone2027_ny_greet_2027_dismissed";
const NY_CONFETTI_SEEN_KEY = "hakone2027_ny_confetti_2027_seen";
let deferredInstallPrompt = null;

const NODE_INFO = {
  otemachi: { name: "大手町（读卖新闻社前）", outboundLeg: 1, inboundLeg: 10, elevation: "5 m", timeOut: "07:00（起跑）", timeIn: "约 12:24（终点）", tip: "箱根驿传圣地起终点。1 月 2 日清晨 21 校齐发，次日在此迎接最后一棒归来。" },
  tsurumi: { name: "鹤见中继所", outboundLeg: 1, inboundLeg: 9, elevation: "4 m", timeOut: "约 08:01", timeIn: "约 11:11", tip: "往路首次交接站；复路是最揪心的提前起跑高发地。" },
  totsuka: { name: "户冢中继所", outboundLeg: 2, inboundLeg: 8, elevation: "68 m", timeOut: "约 09:07", timeIn: "约 10:03", tip: "紧接往路「花之 2 区」权太坂与户冢之壁，复路「游行寺坂」终局。" },
  hiratsuka: { name: "平冢中继所（湘南海岸公园）", outboundLeg: 3, inboundLeg: 7, elevation: "6 m", timeOut: "约 10:08", timeIn: "约 08:59", tip: "毗邻相模湾与国道 134 号，晴日可远眺富士山，冬季海风凛冽。" },
  odawara: { name: "小田原中继所（铃广前）", outboundLeg: 4, inboundLeg: 6, elevation: "28 m", timeOut: "约 11:09", timeIn: "约 07:57", tip: "箱根登山战起跑线与下山战终点门户。" },
  peak: { name: "国道 1 号最高点（874 m）", outboundLeg: 5, inboundLeg: 6, elevation: "874 m", timeOut: "约 12:05", timeIn: "约 07:14", tip: "全线最高海拔点！气温常接近 0°C，5 区翻越于此，6 区从此俯冲直下。" },
  ashinoko: { name: "箱根·芦之湖", outboundLeg: 5, inboundLeg: 6, elevation: "725 m", timeOut: "约 12:20（终点）", timeIn: "07:00（起点）", tip: "湖畔红鸟居与富士山构成箱根最经典画面，往路冠军在此诞生。" },
};

const QUIZ_QUESTIONS = [
  { id: "vibe", title: "1. 你看箱根驿传最想看哪种剧情？", options: [
    { key: "dynasty", label: "王朝连霸与名帅谢幕" },
    { key: "triple", label: "青春风暴冲刺三冠王" },
    { key: "underdog", label: "三连亚后队史首冠逆袭" },
    { key: "comeback", label: "跌入预选赛后王者归来" },
  ]},
  { id: "moment", title: "2. 最戳中你的燃点是什么？", options: [
    { key: "mountain", label: "5区爬山绝地翻盘" },
    { key: "speed", label: "平路万米极速碾压" },
    { key: "bond", label: "全员均衡稳守团队羁绊" },
    { key: "story", label: "经典传统与热血情怀" },
  ]},
  { id: "color", title: "3. 第一眼最喜欢的绶带色系？", options: [
    { key: "green", label: "清爽鲜绿 / 松叶绿" },
    { key: "red", label: "古典酒红 / 真红" },
    { key: "purple", label: "雅致古代紫 / 藤色" },
    { key: "blue", label: "深邃铁绀 / 东海蓝" },
  ]},
];

const state = {
  course: null, teams: [], teamMap: new Map(), liveStatus: null, rankings: null, entries: null, routeGeo: null, routeGeoPromise: null,
  athletes: null, athleteIndex: new Map(), activeAthlete: null, athletesPromise: null,
  replay2026: null, replaySpeed: 1, replayElapsedSec: 0, replayPromise: null,
  openDrawerTeamId: "",
  activeTab: "overview",
  mapEngine: "3d", // "3d" | "svg"
  map3d: null,
  myTeamId: localStorage.getItem(MY_TEAM_KEY) || "",
  quizAnswers: { vibe: "triple", moment: "mountain", color: "red" },
  day: "outbound", activeLegNum: 1, userBrowsedLeg: false, focusedNodeKey: null,
  viewMode: "live", liveLbExpanded: false, simMinutes: 0, simPlaying: false, simTimer: null,
  pollTimer: null, liveTickTimer: null, countdownTimer: null, userOverrodeMode: false,
  rankEdition: "103", rankFocusTeamId: null, rankRevealCount: 10, rankReplayTimer: null,
  teamsView: "wall", matrixDay: "outbound", filterGroup: "all", searchQuery: "",
  posterMode: false,
  newYearInitialized: false,
  _renderedTabs: new Set(),
  _lastLiveLbSig: "",
  _lastElevKey: "",
  _lastLivePollSig: "",
  _lastPollMs: 0,
};

const $ = (id) => document.getElementById(id);
function el(tag, attrs = {}, text = null) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  if (text !== null) n.textContent = text;
  return n;
}
function escapeHtml(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function tasukiBg(t) {
  if (!t) return "#64748B";
  if (t.style === "split" && t.secondary) return `linear-gradient(135deg,${t.primary} 50%,${t.secondary} 50%)`;
  if (t.style === "stripe" && t.secondary) return `repeating-linear-gradient(90deg,${t.primary} 0 12px,${t.secondary} 12px 22px)`;
  if (t.style === "border" && t.secondary) return `linear-gradient(180deg,${t.secondary} 0 22%,${t.primary} 22% 78%,${t.secondary} 78% 100%)`;
  return t.primary;
}
function fmtCst(min) {
  const base = 7 * 60 + Math.round(min);
  return `${String(Math.floor(base / 60) % 24).padStart(2, "0")}:${String(base % 60).padStart(2, "0")}`;
}
const dayLegs = (d) => state.course.legs.filter((l) => l.day === d);
const dayMeta = (d) => state.course.dates[d];
function legByKm(d, km) {
  const legs = dayLegs(d);
  const c = Math.max(0, Math.min(km, dayMeta(d).totalDistanceKm));
  return legs.find((l) => c >= l.startKm && c <= l.endKm + 0.001) || legs[legs.length - 1];
}
function kmFromMin(d, min) {
  const legs = dayLegs(d);
  if (min <= 0) return 0;
  const last = legs[legs.length - 1];
  if (min >= last.endTimeMin) return dayMeta(d).totalDistanceKm;
  for (const l of legs) {
    if (min >= l.startTimeMin && min <= l.endTimeMin) return l.startKm + ((min - l.startTimeMin) / Math.max(1, l.endTimeMin - l.startTimeMin)) * l.distanceKm;
  }
  return 0;
}
function minFromKm(d, km) {
  const c = Math.max(0, Math.min(km, dayMeta(d).totalDistanceKm));
  for (const l of dayLegs(d)) {
    if (c >= l.startKm && c <= l.endKm + 0.001) return l.startTimeMin + ((c - l.startKm) / Math.max(0.1, l.distanceKm)) * (l.endTimeMin - l.startTimeMin);
  }
  return 320;
}
function interpElev(d, km) {
  const pts = [];
  for (const l of dayLegs(d)) for (const p of l.elevationProfile) if (!pts.length || p[0] > pts[pts.length - 1][0]) pts.push(p);
  if (km <= pts[0][0]) return pts[0][1];
  if (km >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
    if (km >= x1 && km <= x2) return Math.round(y1 + ((km - x1) / Math.max(0.001, x2 - x1)) * (y2 - y1));
  }
  return 0;
}
function nearestLandmark(leg, km) {
  return leg.landmarks.reduce((best, lm) => (Math.abs(lm.km - km) < Math.abs(best.km - km) ? lm : best), leg.landmarks[0]);
}
function svgPointForKm(d, km) {
  const seg = state.course.routePaths[d].find((s) => km >= s.startKm && km <= s.endKm + 0.001) || state.course.routePaths[d].slice(-1)[0];
  const p = document.getElementById(seg.pathId);
  if (!p) return { x: 792, y: 116 };
  const local = (km - seg.startKm) / Math.max(0.001, seg.endKm - seg.startKm);
  const pt = p.getPointAtLength(Math.max(0, Math.min(1, seg.reverse ? 1 - local : local)) * p.getTotalLength());
  return { x: pt.x, y: pt.y };
}

/* ========== 懒加载与频道切换 ========== */
function ensureTabRendered(tab) {
  if (!state.course || state._renderedTabs.has(tab)) return;
  if (tab === "rankings") {
    state._renderedTabs.add("rankings");
    renderRankingsTeamChips();
    renderRankingsChart();
    renderPastChampions();
    renderTop10Table();
  } else if (tab === "teams") {
    state._renderedTabs.add("teams");
    renderTeams();
    renderMatrix();
  } else if (tab === "guide") {
    state._renderedTabs.add("guide");
    renderGuide();
  }
}

function ensureRouteGeoLoaded() {
  if (state.routeGeo) return Promise.resolve(state.routeGeo);
  if (state.routeGeoPromise) return state.routeGeoPromise;
  state.routeGeoPromise = fetch("./data/route-geojson.json?v=20270101l")
    .then((r) => {
      if (!r.ok) throw new Error("路线地理数据加载失败");
      return r.json();
    })
    .then((data) => {
      state.routeGeo = data;
      return data;
    })
    .catch((err) => {
      state.routeGeoPromise = null;
      throw err;
    });
  return state.routeGeoPromise;
}

function switchTab(tab, updateHash = true) {
  if (!["overview", "map", "rankings", "teams", "guide", "newyear", "shoes"].includes(tab)) tab = "overview";
  state.activeTab = tab;
  document.querySelectorAll(".tab-panel").forEach((p) => { const a = p.id === `tab-${tab}`; p.hidden = !a; p.classList.toggle("active", a); });
  document.querySelectorAll(".nav-tab, .mb-tab, .ny-header-pill").forEach((b) => { const a = b.dataset.tab === tab; b.classList.toggle("active", a); b.setAttribute("aria-selected", String(a)); });
  if (updateHash) history.replaceState(null, "", `#${tab}`);
  window.scrollTo({ top: 0, behavior: "smooth" });
  ensureTabRendered(tab);
  if (tab === "overview") updateCountdown(true);
  if (tab === "map") {
    requestAnimationFrame(() => {
      renderMapSvgBadges();
      updateRunnersAndTicker();
      if (state.mapEngine === "3d") ensure3DMap();
    });
  }
  if (tab === "rankings") renderRankingsChart();
  if (tab === "teams") {
    ensureAthletesLoaded().then(() => {
      if (state.activeTab === "teams" && state.teamsView === "matrix") renderMatrix();
    });
  }
  if (tab === "newyear" && !state.newYearInitialized) {
    state.newYearInitialized = true;
    import("./js/newyear.js?v=20270103c")
      .then((mod) => mod.initNewYearTab($("newyear-root")))
      .catch((err) => {
        state.newYearInitialized = false;
        console.warn("新年驿传模块加载失败:", err);
      });
  }
  if (tab === "shoes") {
    mountShoesShowcase($("shoes-showcase-root"));
  }
}

/* ========== 3D / 和风双引擎切换 ========== */
function setMapEngine(engine, statusMsg = "") {
  state.mapEngine = engine;
  const is3d = engine === "3d";
  $("engine-3d-btn").classList.toggle("active", is3d);
  $("engine-svg-btn").classList.toggle("active", !is3d);
  $("map3d-wrapper").hidden = !is3d;
  $("cam-presets-bar").hidden = !is3d;
  $("mapsvg-wrapper").hidden = is3d;
  if (statusMsg) $("map3d-status").textContent = statusMsg;
  if (is3d) {
    ensure3DMap();
  } else {
    requestAnimationFrame(() => {
      renderMapSvgBadges();
      updateRunnersAndTicker();
    });
  }
}

async function ensure3DMap() {
  if (!state.map3d) {
    const statusEl = $("map3d-status");
    if (statusEl) statusEl.textContent = "正在加载 3D 地形…";
    let routeGeo;
    let mapMod;
    try {
      [routeGeo, mapMod] = await Promise.all([
        ensureRouteGeoLoaded(),
        import("./js/map3d.js?v=20270102o"),
      ]);
    } catch (err) {
      console.warn("3D 地图模块加载失败，降级至和风 SVG 视图:", err?.message || err);
      setMapEngine("svg");
      const hint = document.querySelector(".elev-hint");
      if (hint) hint.textContent = "当前网络未连入 3D 瓦片服务，已自动切换为高清和风手绘路线图";
      return;
    }
    state.map3d = new mapMod.Hakone3DMap("hakone-map-3d", routeGeo, {
      onSelectLeg: (leg) => selectLeg(leg),
      onSelectNode: (key) => focusLandmarkNode(key),
      getElevation: (d, km) => interpElev(d, km),
      onFollowChange: (active) => {
        const followBtn = $("cam-follow-btn");
        if (!followBtn) return;
        followBtn.classList.toggle("is-follow-active", active);
        followBtn.classList.toggle("active", active);
        followBtn.setAttribute("aria-pressed", String(active));
        followBtn.textContent = active ? "跟拍中 · 点取消" : "低空跟拍";
      },
      onStatusChange: (msg, isWarn) => {
        const elStatus = $("map3d-status");
        if (!elStatus) return;
        elStatus.textContent = msg;
        elStatus.classList.toggle("is-warn", Boolean(isWarn));
      },
      onReady: () => {
        const cur = currentRunnerState();
        state.map3d.updateActiveLegStyle(state.day, state.activeLegNum);
        state.map3d.updateRunners(cur.day, cur.km, state.course.routePaths, cur.topTeams, state.teamMap);
      },
      onError: (err) => {
        console.warn("3D 地图降级至和风 SVG 视图:", err?.message || err);
        setMapEngine("svg");
        const hint = document.querySelector(".elev-hint");
        if (hint) hint.textContent = "当前网络未连入 3D 瓦片服务，已自动切换为高清和风手绘路线图";
      },
    });
  }
  if (!state.map3d.ready) {
    $("map3d-status").textContent = "正在加载 3D 地形…";
    await state.map3d.init();
  } else {
    state.map3d.resize();
  }
}

/* ========== 我的主队 ========== */
function setMyTeam(id) {
  if (!state.teamMap.has(id)) return;
  state.myTeamId = id;
  localStorage.setItem(MY_TEAM_KEY, id);
  syncMyTeamUI();
  renderNtvBand();
  if (state._renderedTabs.has("teams")) {
    renderTeams();
    renderMatrix();
  }
  if (state._renderedTabs.has("rankings")) {
    renderRankingsTeamChips();
    renderRankingsChart();
    renderTop10Table();
  }
  if (state._renderedTabs.has("guide")) {
    renderInboundHub();
  }
  renderQuizResult();
  state._lastLiveLbSig = "";
  if (state.course) updateRunnersAndTicker({ fast: false });
  const tm = state.teamMap.get(id);
  if (tm && typeof submitCheer === "function") {
    submitCheer("team", id, tm.shortName, id, { silent: true });
  }
}
function syncMyTeamUI() {
  const t = state.teamMap.get(state.myTeamId);
  $("my-team-label").textContent = t ? t.shortName : "选主队";
  $("my-team-dot").style.background = t ? (t.uniform?.tasukiBg || t.tasuki.primary) : "#C59B43";
}

/* ========== 频道1：倒计时、NTV 横向绶带条、强风、御守 ========== */
function updateCountdown(force = false) {
  if (!force && (document.hidden || state.activeTab !== "overview")) return;
  const now = Date.now();
  const target = Date.parse("2027-01-02T07:00:00+08:00");
  const inbound = Date.parse("2027-01-03T07:00:00+08:00");
  let diff = target - now;
  if (diff > 0) {
    $("hero-cd-label").textContent = "距往路正式起跑还有";
  } else if (now < inbound) {
    diff = inbound - now;
    $("hero-cd-label").textContent = state.liveStatus?.champion?.phase === "outbound"
      ? "往路已决出 · 距复路正式起跑还有"
      : "距复路正式起跑还有";
  } else {
    diff = 0;
    $("hero-cd-label").textContent = "第 103 回箱根驿传正在进行 / 已圆满落幕";
  }
  const d = Math.floor(diff / 86400000);
  const h = Math.floor((diff % 86400000) / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  const s = Math.floor((diff % 60000) / 1000);
  setSplitFlap($("cd-days"), String(d).padStart(2, "0"));
  setSplitFlap($("cd-hours"), String(h).padStart(2, "0"));
  setSplitFlap($("cd-mins"), String(m).padStart(2, "0"));
  setSplitFlap($("cd-secs"), String(s).padStart(2, "0"));
}

function renderNtvBand() {
  const track = $("ntv-tasuki-track");
  track.innerHTML = state.teams.map((t) => renderVerticalTasukiCard(t, t.id === state.myTeamId)).join("");
  track.querySelectorAll("[data-open-team]").forEach((btn) => {
    btn.addEventListener("click", () => openTeamDrawer(btn.dataset.openTeam));
  });
}

function renderStrongWindLinks() {
  $("strong-wind-grid").innerHTML = (state.course.strongWindLinks || []).map((item) => `
    <article class="kaze-card">
      <span class="kaze-tag">${escapeHtml(item.tag)}</span>
      <h3>${escapeHtml(item.title)}</h3>
      <p class="kaze-anime"><strong>动漫：</strong>${escapeHtml(item.anime)}</p>
      <p class="kaze-real"><strong>现实：</strong>${escapeHtml(item.reality)}</p>
      <button class="kaze-jump" data-jump-day="${escapeHtml(item.targetDay)}" data-jump-leg="${item.targetLeg}" type="button">去地图看 ${item.targetLeg}区 →</button>
    </article>
  `).join("");
  $("strong-wind-grid").querySelectorAll(".kaze-jump").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.day = btn.dataset.jumpDay;
      state.activeLegNum = Number(btn.dataset.jumpLeg);
      syncDayTabs();
      switchTab("map");
      selectLeg(state.activeLegNum);
    });
  });
}

function computeQuizRec() {
  const { vibe, moment, color } = state.quizAnswers;
  const sc = { aoyama: 0, waseda: 0, kokugakuin: 0, toyo: 0, chuo: 0, komazawa: 0, tokai: 0, soka: 0 };
  if (vibe === "dynasty") sc.aoyama += 4;
  if (vibe === "triple") sc.waseda += 4;
  if (vibe === "underdog") sc.kokugakuin += 4;
  if (vibe === "comeback") { sc.toyo += 3; sc.tokai += 2; }
  if (moment === "mountain") { sc.waseda += 2; sc.aoyama += 2; sc.soka += 2; }
  if (moment === "speed") { sc.chuo += 3; sc.waseda += 2; }
  if (moment === "bond") { sc.kokugakuin += 3; sc.komazawa += 2; }
  if (moment === "story") { sc.toyo += 2; sc.komazawa += 2; }
  if (color === "green") sc.aoyama += 3;
  if (color === "red") { sc.waseda += 2; sc.chuo += 2; }
  if (color === "purple") { sc.kokugakuin += 2; sc.komazawa += 2; }
  if (color === "blue") { sc.toyo += 2; sc.tokai += 2; }
  const id = Object.entries(sc).sort((a, b) => b[1] - a[1])[0][0];
  const reasons = {
    aoyama: "你喜欢王者气质与谢幕传奇，原晋监督最后一战冲击四连霸。",
    waseda: "你钟爱热血青春风暴，早稻田超级一年级剑指三冠王。",
    kokugakuin: "你偏爱坚持与厚度，连续三亚的国学院喊出「只要第一」。",
    toyo: "你欣赏逆境回归，东洋「铁绀」21 年首战预选赛强势头名归来。",
    chuo: "你爱看纯粹速度，中央大学均速 28:02.00 傲视群雄。",
    komazawa: "你懂传统底蕴，藤色驹泽年轻军团蓄势待发。",
    tokai: "你喜欢黑马复苏，东海蓝三大主力重返正赛。",
    soka: "你关注稳步上升的力量，创价全日本季军下山犀利。",
  };
  return { team: state.teamMap.get(id), reason: reasons[id] };
}

function renderQuizQuestions() {
  $("quiz-questions").innerHTML = QUIZ_QUESTIONS.map((q) => `
    <div class="quiz-q">
      <div class="quiz-q-title">${escapeHtml(q.title)}</div>
      <div class="quiz-options">
        ${q.options.map((o) => `<button class="quiz-opt ${state.quizAnswers[q.id] === o.key ? "selected" : ""}" data-qid="${q.id}" data-key="${o.key}" type="button">${escapeHtml(o.label)}</button>`).join("")}
      </div>
    </div>
  `).join("");
  $("quiz-questions").querySelectorAll(".quiz-opt").forEach((btn) => {
    btn.addEventListener("click", () => { state.quizAnswers[btn.dataset.qid] = btn.dataset.key; renderQuizQuestions(); renderQuizResult(); });
  });
}

function renderQuizResult() {
  const { team, reason } = computeQuizRec();
  if (!team) return;
  const isMine = state.myTeamId === team.id;
  $("quiz-result").innerHTML = `
    <div class="omamori-ribbon" style="background:${escapeHtml(tasukiBg(team.tasuki))}"></div>
    <div class="omamori-body">
      <span class="omamori-kicker">2027 推荐本命主队 · 御守卡</span>
      <div class="omamori-uniform-row">
        ${renderUniformSvg(team, { size: "md" })}
        <div>
          <h3 class="omamori-school">${escapeHtml(team.name)}</h3>
          <div class="omamori-jp">${escapeHtml(team.jpName)}</div>
          ${team.avg10k ? `<span class="avg-pill tnum">10000m 均速 ${escapeHtml(team.avg10k)}</span>` : ""}
        </div>
      </div>
      <p class="omamori-reason">${escapeHtml(reason)}</p>
      <div class="omamori-actions">
        <button id="set-quiz-my-team-btn" class="btn btn-red btn-sm" type="button">${isMine ? "✓ 已设为我的主队" : "设为我的主队"}</button>
        <button id="open-quiz-drawer-btn" class="btn btn-outline btn-sm" type="button">查看完整档案</button>
      </div>
    </div>
  `;
  $("set-quiz-my-team-btn").addEventListener("click", () => setMyTeam(team.id));
  $("open-quiz-drawer-btn").addEventListener("click", () => openTeamDrawer(team.id));
}

/* ========== 频道2：地图联动 ========== */
function focusLandmarkNode(key) {
  const info = NODE_INFO[key];
  if (!info) return;
  state.focusedNodeKey = key;
  state.activeLegNum = state.day === "outbound" ? info.outboundLeg : info.inboundLeg;
  renderMapSvgBadges();
  renderLegPillsAndDetail();
  if (state.map3d?.ready) state.map3d.updateActiveLegStyle(state.day, state.activeLegNum);
  renderElevationChart(currentRunnerState().km);
}

function renderFocusedLandmark() {
  const box = $("focused-landmark-box");
  if (!state.focusedNodeKey || !NODE_INFO[state.focusedNodeKey]) { box.hidden = true; return; }
  const info = NODE_INFO[state.focusedNodeKey];
  box.hidden = false;
  box.innerHTML = `<div class="landmark-focus-head"><span>📍 ${escapeHtml(info.name)}</span><span class="tnum">${escapeHtml(info.elevation)} · ${escapeHtml(state.day === "outbound" ? info.timeOut : info.timeIn)}</span></div><div>${escapeHtml(info.tip)}</div>`;
}

function renderMapSvgBadges() {
  const meta = dayMeta(state.day);
  if (state.day === "outbound") {
    $("map-day-title").textContent = "往路路线图（1区 → 5区）";
    $("map-day-sub").textContent = `${meta.from} → 鹤见 → 户冢 → 平冢 → 小田原 → ${meta.to} · ${meta.totalDistanceKm} km`;
    $("label-otemachi-sub").textContent = "往路起点（07:00 CST）";
    $("label-ashinoko-sub").textContent = "往路终点（约12:20）";
    $("sim-end-bound").textContent = "12:20 预计完赛";
  } else {
    $("map-day-title").textContent = "复路路线图（6区 → 10区）";
    $("map-day-sub").textContent = `${meta.from} → 小田原 → 平冢 → 户冢 → 鹤见 → ${meta.to} · ${meta.totalDistanceKm} km`;
    $("label-otemachi-sub").textContent = "复路终点（约12:24）";
    $("label-ashinoko-sub").textContent = "复路起点（07:00）";
    $("sim-end-bound").textContent = "12:24 预计完赛";
  }
  const container = $("map-leg-badges");
  container.innerHTML = "";
  const offs = { "leg-path-1": [24, -4], "leg-path-2": [22, -10], "leg-path-3": [0, -18], "leg-path-4": [0, -18], "leg-path-5": [26, 24] };
  for (const seg of state.course.routePaths[state.day]) {
    const p = document.getElementById(seg.pathId);
    if (!p || p.getTotalLength() === 0) continue;
    const mid = p.getPointAtLength(p.getTotalLength() * 0.5);
    const [dx, dy] = offs[seg.pathId] || [0, -14];
    const legObj = state.course.legs.find((l) => l.leg === seg.leg);
    const isAct = seg.leg === state.activeLegNum;
    const g = el("g", { class: "leg-badge", transform: `translate(${(mid.x + dx).toFixed(1)},${(mid.y + dy).toFixed(1)})` });
    g.appendChild(el("rect", { x: -22, y: -11, width: 44, height: 22, rx: 11, fill: isAct ? "#D70016" : "#1A1D21", stroke: "#FFFFFF", "stroke-width": 1.8 }));
    g.appendChild(el("text", { x: 0, y: 4, "text-anchor": "middle", "font-size": 11.5, "font-weight": 700, fill: "#FFFFFF" }, legObj.name));
    g.addEventListener("click", () => { state.focusedNodeKey = null; selectLeg(seg.leg); });
    container.appendChild(g);
    p.classList.toggle("is-active", isAct);
    p.onclick = () => { state.focusedNodeKey = null; selectLeg(seg.leg); };
  }
  document.querySelectorAll(".station-node.clickable").forEach((n) => n.classList.toggle("is-focused", n.dataset.nodeKey === state.focusedNodeKey));
  renderFocusedLandmark();
}

function renderElevationChart(curKm) {
  const svg = $("elevation-svg");
  if (!svg) return;
  const elevKey = `${state.day}:${Math.round(curKm * 5) / 5}:${state.activeLegNum}`;
  if (svg.childNodes.length && state._lastElevKey === elevKey) return;
  state._lastElevKey = elevKey;
  svg.innerHTML = "";
  const W = 960, H = 185, padL = 46, padR = 24, padT = 22, padB = 34;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const maxKm = dayMeta(state.day).totalDistanceKm, maxElev = 940;
  const xOf = (km) => padL + (km / maxKm) * plotW;
  const yOf = (ev) => padT + plotH - (ev / maxElev) * plotH;

  for (const t of [0, 300, 600, 874]) {
    const y = yOf(t);
    svg.appendChild(el("line", { x1: padL, y1: y, x2: W - padR, y2: y, stroke: t === 874 ? "#D70016" : "#E5E7EB", "stroke-width": 1, "stroke-dasharray": t === 0 ? "" : "4 4", opacity: t === 874 ? 0.6 : 1 }));
    svg.appendChild(el("text", { x: padL - 6, y: y + 4, "text-anchor": "end", "font-size": 12, "font-weight": t === 874 ? 700 : 500, fill: t === 874 ? "#D70016" : "#64748B" }, `${t}m`));
  }
  for (const l of dayLegs(state.day)) {
    const x1 = xOf(l.startKm), x2 = xOf(l.endKm), act = l.leg === state.activeLegNum;
    svg.appendChild(el("rect", { x: x1, y: padT, width: x2 - x1, height: plotH, fill: act ? "#D70016" : "#0F5C55", opacity: act ? 0.08 : 0.015, class: "elev-segment-hit" })).addEventListener("click", () => selectLeg(l.leg));
    if (l.startKm > 0) svg.appendChild(el("line", { x1, y1: padT, x2: x1, y2: padT + plotH, stroke: "#CBD5E1", "stroke-width": 1, "stroke-dasharray": "3 3" }));
    svg.appendChild(el("text", { x: (x1 + x2) / 2, y: H - 9, "text-anchor": "middle", "font-size": 12.8, "font-weight": act ? 700 : 600, fill: act ? "#D70016" : "#475569", class: "elev-segment-hit" }, `${l.name} · ${l.distanceKm}km`)).addEventListener("click", () => selectLeg(l.leg));
    const pts = l.elevationProfile.map(([km, ev]) => `${xOf(km).toFixed(1)},${yOf(ev).toFixed(1)}`);
    const base = (padT + plotH).toFixed(1);
    svg.appendChild(el("polygon", { points: `${xOf(l.elevationProfile[0][0]).toFixed(1)},${base} ${pts.join(" ")} ${xOf(l.elevationProfile[l.elevationProfile.length - 1][0]).toFixed(1)},${base}`, fill: act ? "#D70016" : "#0F5C55", opacity: act ? 0.22 : 0.12 }));
    svg.appendChild(el("polyline", { points: pts.join(" "), fill: "none", stroke: act ? "#D70016" : "#0F5C55", "stroke-width": act ? 2.8 : 2 }));
  }
  const peakKm = state.day === "outbound" ? 103.0 : 4.5;
  svg.appendChild(el("text", { x: state.day === "outbound" ? xOf(peakKm) - 6 : xOf(peakKm) + 8, y: yOf(874) - 7, "text-anchor": state.day === "outbound" ? "end" : "start", "font-size": 12, "font-weight": 700, fill: "#D70016" }, "最高点 874m"));
  const cKm = Math.max(0, Math.min(curKm, maxKm));
  const leadId = currentRunnerState().topTeams?.[0]?.teamId;
  const col = state.teamMap.get(leadId)?.uniform?.tasukiBg || state.teamMap.get(leadId)?.tasuki?.primary || "#6E1423";
  svg.appendChild(el("line", { x1: xOf(cKm), y1: padT, x2: xOf(cKm), y2: padT + plotH, stroke: col, "stroke-width": 1.8, "stroke-dasharray": "3 2" }));
  svg.appendChild(el("circle", { cx: xOf(cKm), cy: yOf(interpElev(state.day, cKm)), r: 6.5, fill: col, stroke: "#FFF", "stroke-width": 2.2 }));
}

function detectHakoneAutoGunWindow(nowMs = Date.now()) {
  const windows = [
    { day: "outbound", startIso: "2027-01-02T07:00:00+08:00", startTimeCst: "07:00" },
    { day: "inbound", startIso: "2027-01-03T07:00:00+08:00", startTimeCst: "07:00" },
  ];
  for (const w of windows) {
    const startMs = Date.parse(w.startIso);
    if (nowMs >= startMs && nowMs <= startMs + 6 * 3600_000) {
      return { ...w, startMs, elapsedMin: (nowMs - startMs) / 60000 };
    }
  }
  return null;
}

function currentRunnerState() {
  const topDef = state.liveStatus?.topTeams?.length ? state.liveStatus.topTeams : [
    { rank: 1, teamId: "waseda", name: "早稻田大学", gap: "演练" },
    { rank: 2, teamId: "kokugakuin", name: "国学院大学", gap: "+0:18" },
    { rank: 3, teamId: "aoyama", name: "青山学院大学", gap: "+0:42" },
  ];
  const standingsDef = state.liveStatus?.standings?.length ? state.liveStatus.standings : topDef;
  const autoWin = state.viewMode === "live" ? detectHakoneAutoGunWindow() : null;
  const needAutoGun = Boolean(
    autoWin && (
      !state.liveStatus
      || state.liveStatus.mode === "pre_race"
      || (autoWin.day === "inbound" && state.liveStatus.day === "outbound" && state.liveStatus.mode === "finished")
    )
  );
  if (needAutoGun) {
    const maxD = dayMeta(autoWin.day).totalDistanceKm;
    const paceMinPerKm = 2.95;
    const km = Math.min(maxD, autoWin.elapsedMin / paceMinPerKm);
    return {
      day: autoWin.day, km, timeCst: fmtCst(autoWin.elapsedMin),
      calibratedTimeCst: autoWin.startTimeCst,
      checkpoint: autoWin.day === "outbound" ? "大手町起点（已鸣枪）" : "芦之湖起点（已鸣枪）",
      diffMin: Math.round(autoWin.elapsedMin),
      paceMinPerKm,
      raceMode: "live",
      modeLabel: "实时追踪",
      isAutoGun: true,
      topTeams: topDef,
      standings: standingsDef,
    };
  }
  if (state.viewMode === "live" && state.liveStatus && state.liveStatus.mode !== "pre_race") {
    const ld = state.liveStatus.day || "outbound";
    const maxD = dayMeta(ld).totalDistanceKm;
    const paceMinPerKm = Math.max(2.2, Number(state.liveStatus.paceMinPerKm || 2.95));
    let km = state.liveStatus.mode === "finished" ? maxD : Number(state.liveStatus.km || 0);
    let diffMin = 0;
    let displayTimeCst = state.liveStatus.timeCst || fmtCst(minFromKm(ld, km));
    if (state.liveStatus.mode === "live" && state.liveStatus.timestamp) {
      const rawDiff = (Date.now() - Date.parse(state.liveStatus.timestamp)) / 60000;
      if (rawDiff > 0 && rawDiff < 360) {
        diffMin = Math.min(rawDiff, 80);
        km = Math.min(maxD, km + diffMin / paceMinPerKm);
        const baseParts = String(displayTimeCst).match(/^(\d{1,2}):(\d{2})$/);
        if (baseParts) {
          const totalMin = Number(baseParts[1]) * 60 + Number(baseParts[2]) + Math.floor(diffMin);
          displayTimeCst = `${String(Math.floor(totalMin / 60) % 24).padStart(2, "0")}:${String(totalMin % 60).padStart(2, "0")}`;
        }
      }
    }
    return {
      day: ld, km, timeCst: displayTimeCst,
      calibratedTimeCst: state.liveStatus.timeCst || displayTimeCst,
      checkpoint: state.liveStatus.checkpoint || "",
      source: state.liveStatus.source || "",
      diffMin: Math.round(diffMin),
      paceMinPerKm,
      raceMode: state.liveStatus.mode,
      modeLabel: state.liveStatus.mode === "finished" ? (ld === "inbound" ? "综合完赛" : "往路完赛") : "实时追踪",
      isAutoGun: state.liveStatus.source === "gun_auto_start",
      isPackOnly: state.liveStatus.source === "gun_auto_start" || Boolean(state.liveStatus.packOnly),
      snapshot: state.liveStatus.snapshot || null,
      topTeams: topDef,
      standings: standingsDef,
    };
  }
  return {
    day: state.day, km: kmFromMin(state.day, state.simMinutes), timeCst: fmtCst(state.simMinutes),
    calibratedTimeCst: fmtCst(state.simMinutes), checkpoint: "", diffMin: 0, paceMinPerKm: 2.95,
    raceMode: state.liveStatus?.mode || "pre_race",
    modeLabel: state.viewMode === "live" ? "赛前待机" : "演练预览",
    isAutoGun: false,
    topTeams: topDef,
    standings: standingsDef,
  };
}

function buildHakoneMapRunners(standings, legNum) {
  const fullStandings = (standings || []).map((item, idx) => {
    const t = state.teamMap.get(item.teamId);
    const entry = getRunnerForTeamLeg(item.teamId, legNum);
    return {
      ...item,
      rank: Number(item.rank) || (idx + 1),
      shortName: t?.shortName || item.name,
      color: t?.tasuki?.primary || "#64748B",
      textOnColor: t?.tasuki?.textOnColor || "#FFFFFF",
      runnerName: item.runner || entry?.runner || "",
      time: item.time || "",
      runnerGrade: entry?.grade || "",
      isChange: Boolean(entry?.isChange),
    };
  });
  const top3 = fullStandings.slice(0, 3).map((item, idx) => ({
    ...item,
    kind: idx === 0 ? "lead" : "chase",
  }));
  const used = new Set(top3.map((x) => x.teamId));
  const spotlightIds = new Set();
  const extras = [];
  for (const tid of HAKONE_SPOTLIGHT_POOL) {
    if (extras.length >= 2) break;
    if (used.has(tid)) continue;
    const hit = fullStandings.find((s) => s.teamId === tid);
    if (!hit) continue;
    used.add(tid);
    spotlightIds.add(tid);
    extras.push({
      ...hit,
      kind: state.myTeamId === tid ? "myteam" : "spotlight",
      badgeText: `${state.myTeamId === tid ? "★ " : ""}${hit.shortName} ${hit.rank}位`,
    });
  }
  if (state.myTeamId && !used.has(state.myTeamId)) {
    const mine = fullStandings.find((s) => s.teamId === state.myTeamId);
    if (mine) {
      used.add(state.myTeamId);
      extras.push({
        ...mine,
        kind: "myteam",
        badgeText: `★ ${mine.shortName} ${mine.rank}位`,
      });
    }
  }
  return {
    mapRunners: [...top3, ...extras],
    spotlightIds,
    fullStandings,
  };
}

function renderLiveLbRowHtml(item, spotlightIds) {
  const isRetired = Boolean(item.retired || item.gap === "弃权");
  const isLeader = !isRetired && item.rank === 1;
  const isMyTeam = Boolean(state.myTeamId && item.teamId === state.myTeamId);
  const isSpot = spotlightIds.has(item.teamId);
  const cls = ["live-lb-row", isLeader ? "is-leader" : "", isSpot ? "is-spotlight" : "", isMyTeam ? "is-myteam" : "", isRetired ? "is-retired" : ""].filter(Boolean).join(" ");
  const hasTeam = state.teamMap.has(item.teamId);
  const teamHtml = hasTeam
    ? `<button class="live-lb-team" data-open-team="${escapeHtml(item.teamId)}" type="button">${escapeHtml(item.shortName)}</button>`
    : `<span class="live-lb-team">${escapeHtml(item.shortName)}</span>`;
  const tagHtml = isMyTeam
    ? `<span class="live-lb-tag">★主队</span>`
    : (isSpot ? `<span class="live-lb-tag">关注</span>` : "");
  const ath = item.runnerName ? findAthlete(item.teamId, item.runnerName) : null;
  const runnerHtml = item.runnerName
    ? (ath
        ? `<button class="athlete-link" data-open-athlete-team="${escapeHtml(item.teamId)}" data-open-athlete-name="${escapeHtml(ath.name)}" type="button">${escapeHtml(item.runnerName)}</button>`
        : escapeHtml(item.runnerName))
    : "—";
  const gapText = isRetired
    ? "弃权"
    : ((item.rank === 1 && item.time && (!item.gap || item.gap === "领跑")) ? item.time : (item.gap || ""));
  const legSplitHtml = item.lastLegTime
    ? `<span class="live-lb-split tnum ${item.lastLegRank === 1 ? "is-best" : ""}">${item.lastLegNum ? `${item.lastLegNum}区` : "上区"}${item.lastLegRank === 1 ? "赏" : ""} ${escapeHtml(item.lastLegTime)}</span>`
    : "";
  const rankBg = isRetired ? "#94A3B8" : item.color;
  const rankColor = isRetired ? "#FFFFFF" : item.textOnColor;
  const rankLabel = isRetired ? "弃" : item.rank;
  return `<div class="${cls}">
    <span class="live-lb-rank tnum" style="background:${escapeHtml(rankBg)};color:${escapeHtml(rankColor)}">${rankLabel}</span>
    ${teamHtml}${tagHtml}
    <span class="live-lb-runner">${runnerHtml}</span>
    <span class="live-lb-right">
      <span class="live-lb-gap tnum">${escapeHtml(gapText)}</span>
      ${legSplitHtml}
    </span>
  </div>`;
}

function renderHakoneLegStars(el, legNum, fullStandings, showRank) {
  if (!el) return;
  const safeLeg = Number(legNum) || 1;
  const basePool = [...HAKONE_SPOTLIGHT_POOL];
  const pool = state.myTeamId && !basePool.includes(state.myTeamId)
    ? [state.myTeamId, ...basePool].slice(0, 5)
    : basePool;
  const rankMap = new Map((fullStandings || []).map((s) => [s.teamId, s.rank]));
  const chips = [];
  for (const tid of pool) {
    const t = state.teamMap.get(tid);
    const entry = getRunnerForTeamLeg(tid, safeLeg);
    if (!t || !entry?.runner) continue;
    const rank = showRank ? rankMap.get(tid) : null;
    const sub = rank ? `${t.shortName} ${rank}位` : t.shortName;
    const color = t.uniform?.tasukiBg || t.tasuki?.primary || "#475569";
    const ath = findAthlete(tid, entry.runner);
    const inner = `<span class="live-star-dot" style="background:${escapeHtml(color)}"></span>${escapeHtml(entry.runner)}<span class="live-star-sub">${escapeHtml(sub)}</span>`;
    if (ath) {
      chips.push(`<button class="live-star-chip" data-open-athlete-team="${escapeHtml(tid)}" data-open-athlete-name="${escapeHtml(ath.name)}" type="button">${inner}</button>`);
    } else {
      chips.push(`<span class="live-star-chip">${inner}</span>`);
    }
  }
  if (!chips.length) {
    el.hidden = true;
    el.innerHTML = "";
    return;
  }
  const label = showRank ? `${safeLeg}区看点` : `${safeLeg}区焦点（非排名）`;
  el.hidden = false;
  el.innerHTML = `<span class="live-lb-stars-label">${escapeHtml(label)}</span>${chips.join("")}`;
  wireAthleteLinks(el);
}

function openSnapModal(snap) {
  if (!snap?.image) return;
  const img = $("snap-modal-img");
  const cap = $("snap-modal-caption");
  if (img) { img.src = snap.image; img.alt = snap.alt || snap.title || "直播实拍校准图"; }
  if (cap) cap.textContent = [snap.title, snap.caption].filter(Boolean).join(" · ");
  $("snap-modal-backdrop").hidden = false;
  $("snap-modal").hidden = false;
}
function closeSnapModal() {
  if ($("snap-modal-backdrop")) $("snap-modal-backdrop").hidden = true;
  if ($("snap-modal")) $("snap-modal").hidden = true;
}
function renderLiveSnapCard(cur) {
  const card = $("live-snap-card");
  if (!card) return;
  const snap = state.viewMode === "live" && cur.raceMode === "live" ? cur.snapshot : null;
  if (!snap?.image) {
    card.hidden = true;
    card.innerHTML = "";
    card.dataset.snapSrc = "";
    return;
  }
  card.hidden = false;
  if (card.dataset.snapSrc === snap.image) return;
  card.dataset.snapSrc = snap.image;
  card.innerHTML = `
    <div class="live-snap-thumb-wrap">
      <img src="${escapeHtml(snap.image)}" alt="${escapeHtml(snap.alt || snap.title || "直播实拍校准图")}" loading="lazy" decoding="async" />
      <span class="live-snap-zoom-pill">点击放大</span>
    </div>
    <div class="live-snap-meta">
      <div class="live-snap-title">${escapeHtml(snap.title || "直播实拍校准")}</div>
      <div class="live-snap-caption">${escapeHtml(snap.caption || "")}</div>
    </div>
  `;
  card.onclick = () => openSnapModal(snap);
}

function formatCleanLiveCheckpoint(rawCheckpoint, legName) {
  const cleaned = String(rawCheckpoint || "")
    .replace(/（21校实时GPS）/g, "")
    .replace(/（全21校完赛）/g, "")
    .replace(/（榜单：([^）]+)）/g, " · $1")
    .replace(/（(\d+(?:\.\d+)?km)）/g, " $1")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return legName || "";
  if (legName && !cleaned.startsWith(legName) && !/^\d+区/.test(cleaned)) {
    return `${legName} · ${cleaned}`;
  }
  return cleaned;
}

function renderLiveLeaderboard(cur, leg, fullStandings, spotlightIds, mapRunners) {
  const wrap = $("live-leaderboard");
  if (!wrap) return;
  const show = state.viewMode === "live";
  wrap.hidden = !show;
  if (!show) {
    state._lastLiveLbSig = "";
    return;
  }
  const metaEl = $("live-lb-meta");
  const expandBtn = $("live-lb-expand-btn");
  const awardsEl = $("live-lb-awards");
  const legPanelEl = $("live-lb-leg-panel");
  const bodyEl = $("live-lb-body");
  const pinnedEl = $("live-lb-pinned");
  const starsEl = $("live-lb-stars");
  const legendEl = $("live-lb-legend");
  const starLegNum = (leg && leg.leg) || cur.leg || 1;
  const awards = state.liveStatus?.legAwards || [];
  const legResults = state.liveStatus?.legResults || {};
  const lbBaseSig = [
    cur.raceMode,
    cur.day,
    starLegNum,
    cur.checkpoint || "",
    cur.calibratedTimeCst || "",
    cur.isAutoGun ? 1 : 0,
    cur.isPackOnly ? 1 : 0,
    cur.raceMode === "pre_race" || cur.isAutoGun || cur.isPackOnly ? cur.timeCst : "",
    state.liveLbExpanded ? 1 : 0,
    state.myTeamId || "",
    state.liveStatus?.timestamp || "",
    awards.map((a) => `${a.leg}:${a.time}`).join(","),
    Object.entries(legResults).map(([k, v]) => `${k}:${v.length}`).join(","),
    fullStandings.map((it) => `${it.retired ? "R" : it.rank}:${it.teamId}:${it.gap}:${it.time || ""}:${it.lastLegTime || ""}`).join("|"),
    (mapRunners || []).slice(3).map((e) => `${e.teamId}:${e.rank}`).join(","),
  ].join("~");
  const lbSig = `${lbBaseSig}~sel:${state.selectedResultLeg || 0}`;
  if (state._lastLiveLbSig === lbSig) return;
  state._lastLiveLbBaseSig = lbBaseSig;
  state._lastLiveLbSig = lbSig;

  if (cur.raceMode === "pre_race") {
    if (metaEl) metaEl.textContent = "赛前待机";
    if (expandBtn) expandBtn.hidden = true;
    if (awardsEl) { awardsEl.hidden = true; awardsEl.innerHTML = ""; }
    if (legPanelEl) { legPanelEl.hidden = true; legPanelEl.innerHTML = ""; }
    if (pinnedEl) { pinnedEl.hidden = true; pinnedEl.innerHTML = ""; }
    if (legendEl) { legendEl.hidden = true; legendEl.innerHTML = ""; }
    renderHakoneLegStars(starsEl, starLegNum, [], false);
    if (bodyEl) {
      bodyEl.innerHTML = `<div class="live-lb-prerace"><strong>2027-01-02 07:00 CST 开跑后自动展示实时排名</strong><br />默认显示前 10 名（可展开全部 21 校），地图同步标注「实时前 3 名 + 2 所热门校（如早稻田、青学、国学院）+ 你的主队」；若热门校或主队掉出前 10，会自动置底钉住。</div>`;
    }
    return;
  }

  if (cur.isAutoGun || cur.isPackOnly) {
    if (metaEl) metaEl.textContent = `${leg ? leg.name : "1区"}进行中 · ${cur.timeCst} CST`;
    if (expandBtn) expandBtn.hidden = true;
    if (awardsEl) { awardsEl.hidden = true; awardsEl.innerHTML = ""; }
    if (pinnedEl) { pinnedEl.hidden = true; pinnedEl.innerHTML = ""; }
    if (legendEl) { legendEl.hidden = true; legendEl.innerHTML = ""; }
    renderHakoneLegStars(starsEl, starLegNum, [], false);
    if (bodyEl) {
      bodyEl.innerHTML = `<div class="live-lb-prerace"><strong>第 1 区集团行进中 · 通过首个中继所后自动刷新官方排名</strong><br />官方放出定点计时与秒差后，此处将同步展示前 10 名（可展开全部 21 校），并在地图上精准标出前 3 名、热门校与你的主队位置。</div>`;
    }
    return;
  }

  const totalCount = fullStandings.length;
  const legName = leg ? leg.name : "";
  const cpShort = formatCleanLiveCheckpoint(cur.checkpoint, legName);
  if (metaEl) {
    if (cur.raceMode === "finished") {
      metaEl.textContent = `${cur.day === "inbound" ? "综合终局" : "往路终局"} · ${cur.calibratedTimeCst} · ${totalCount}校`;
    } else {
      metaEl.textContent = `${cpShort}${cur.calibratedTimeCst ? ` · ${cur.calibratedTimeCst}` : ""}`;
    }
  }
  const canExpand = totalCount > 10;
  if (expandBtn) {
    expandBtn.hidden = !canExpand;
    expandBtn.setAttribute("aria-expanded", String(state.liveLbExpanded));
    expandBtn.textContent = state.liveLbExpanded ? "收起至前 10 ▴" : `展开全部 ${totalCount} 校 ▾`;
  }
  const renderSelectedLegPanel = () => {
    if (!legPanelEl) return;
    const selLeg = state.selectedResultLeg ? String(state.selectedResultLeg) : "";
    const rows = selLeg ? (legResults[selLeg] || []) : [];
    if (!rows.length) {
      legPanelEl.hidden = true;
      legPanelEl.innerHTML = "";
      return;
    }
    legPanelEl.hidden = false;
    legPanelEl.innerHTML = `
      <div class="live-leg-panel-head">
        <strong>第 ${escapeHtml(selLeg)} 区区间成绩（全 ${rows.length} 校）</strong>
        <button type="button" class="live-leg-panel-close" data-close-leg-panel aria-label="收起区间成绩">收起 ▴</button>
      </div>
      <div class="live-leg-panel-list">
        ${rows.map((r) => {
          const isRetired = Boolean(r.retired || r.gap === "弃权");
          const t = state.teamMap.get(r.teamId);
          const col = isRetired ? "#94A3B8" : (t?.tasuki?.primary || "#64748B");
          const txtCol = isRetired ? "#FFFFFF" : (t?.tasuki?.textOnColor || "#FFF");
          const isBest = !isRetired && r.rank === 1;
          const isMine = Boolean(state.myTeamId && r.teamId === state.myTeamId);
          const ath = r.runner ? findAthlete(r.teamId, r.runner) : null;
          const runnerNode = ath
            ? `<button class="athlete-link" data-open-athlete-team="${escapeHtml(r.teamId)}" data-open-athlete-name="${escapeHtml(ath.name)}" type="button">${escapeHtml(r.runner)}</button>`
            : escapeHtml(r.runner || "—");
          return `<div class="live-leg-row ${isBest ? "is-best" : ""} ${isMine ? "is-myteam" : ""} ${isRetired ? "is-retired" : ""}">
            <span class="live-lb-rank tnum" style="background:${escapeHtml(col)};color:${escapeHtml(txtCol)}">${isRetired ? "弃" : r.rank}</span>
            <span class="live-leg-team">${escapeHtml(r.shortName || r.teamId)}</span>
            <span class="live-leg-runner">${runnerNode}</span>
            <span class="live-leg-time tnum">${escapeHtml(r.time)}</span>
            <span class="live-leg-gap tnum">${escapeHtml(r.gap || "")}</span>
          </div>`;
        }).join("")}
      </div>
    `;
    legPanelEl.querySelector("[data-close-leg-panel]")?.addEventListener("click", () => {
      state.selectedResultLeg = null;
      if (state._lastLiveLbBaseSig) state._lastLiveLbSig = `${state._lastLiveLbBaseSig}~sel:0`;
      awardsEl?.querySelectorAll("[data-result-leg]").forEach((b) => {
        b.classList.remove("active");
        b.setAttribute("aria-expanded", "false");
        const c = b.querySelector(".chip-caret");
        if (c) c.textContent = "▾";
      });
      renderSelectedLegPanel();
    });
    wireAthleteLinks(legPanelEl);
  };
  if (awardsEl) {
    if (awards.length) {
      awardsEl.hidden = false;
      awardsEl.innerHTML = `<span class="live-lb-awards-label">各区成绩</span>` + awards.map((a) => {
        const hasFull = Boolean(legResults[String(a.leg)]?.length);
        const active = state.selectedResultLeg === a.leg;
        const tip = `${a.leg}区区间赏：${a.shortName} ${a.runner} ${a.time}`;
        if (!hasFull) {
          return `<span class="live-lb-award-chip" title="${escapeHtml(tip)}"><strong>${a.leg}区</strong> ${escapeHtml(a.shortName)} <span class="tnum">${escapeHtml(a.time)}</span></span>`;
        }
        return `<button class="live-lb-award-chip is-clickable ${active ? "active" : ""}" data-result-leg="${a.leg}" type="button" aria-expanded="${String(active)}" title="${escapeHtml(tip)}"><strong>${a.leg}区</strong> ${escapeHtml(a.shortName)} <span class="tnum">${escapeHtml(a.time)}</span> <span class="chip-caret" aria-hidden="true">${active ? "▴" : "▾"}</span></button>`;
      }).join("");
      awardsEl.querySelectorAll("[data-result-leg]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const n = Number(btn.dataset.resultLeg);
          state.selectedResultLeg = state.selectedResultLeg === n ? null : n;
          if (state._lastLiveLbBaseSig) state._lastLiveLbSig = `${state._lastLiveLbBaseSig}~sel:${state.selectedResultLeg || 0}`;
          awardsEl.querySelectorAll("[data-result-leg]").forEach((b) => {
            const act = Number(b.dataset.resultLeg) === state.selectedResultLeg;
            b.classList.toggle("active", act);
            b.setAttribute("aria-expanded", String(act));
            const c = b.querySelector(".chip-caret");
            if (c) c.textContent = act ? "▴" : "▾";
          });
          renderSelectedLegPanel();
        });
      });
    } else {
      awardsEl.hidden = true;
      awardsEl.innerHTML = "";
    }
  }
  renderSelectedLegPanel();
  const visible = state.liveLbExpanded ? fullStandings : fullStandings.slice(0, 10);
  if (bodyEl) {
    const bottomCollapse = state.liveLbExpanded && canExpand
      ? `<button type="button" class="live-lb-collapse-bottom" data-collapse-live-lb>收起至前 10 ▴</button>`
      : "";
    bodyEl.innerHTML = `<div class="live-lb-grid">${visible.map((it) => renderLiveLbRowHtml(it, spotlightIds)).join("")}</div>${bottomCollapse}`;
    bodyEl.querySelectorAll("[data-open-team]").forEach((b) => b.addEventListener("click", () => openTeamDrawer(b.dataset.openTeam)));
    bodyEl.querySelector("[data-collapse-live-lb]")?.addEventListener("click", () => {
      state.liveLbExpanded = false;
      state._lastTickerDomMs = 0;
      updateRunnersAndTicker({ fast: false });
      $("live-leaderboard")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
    wireAthleteLinks(bodyEl);
  }
  const pinnedItems = !state.liveLbExpanded
    ? fullStandings.filter((it) => it.rank > 10 && (spotlightIds.has(it.teamId) || (state.myTeamId && it.teamId === state.myTeamId)))
    : [];
  if (pinnedEl) {
    if (pinnedItems.length) {
      pinnedEl.hidden = false;
      pinnedEl.innerHTML = `<div class="live-lb-pinned-label">掉出前 10 · 关注校当前位置</div><div class="live-lb-grid">${pinnedItems.map((it) => renderLiveLbRowHtml(it, spotlightIds)).join("")}</div>`;
      pinnedEl.querySelectorAll("[data-open-team]").forEach((b) => b.addEventListener("click", () => openTeamDrawer(b.dataset.openTeam)));
      wireAthleteLinks(pinnedEl);
    } else {
      pinnedEl.hidden = true;
      pinnedEl.innerHTML = "";
    }
  }
  renderHakoneLegStars(starsEl, starLegNum, fullStandings, true);
  const extras = (mapRunners || []).slice(3);
  if (legendEl) {
    if (extras.length) {
      const desc = extras.map((e) => `${e.kind === "myteam" ? "★" : ""}${e.shortName}（${e.rank}位）`).join("、");
      legendEl.hidden = false;
      legendEl.textContent = `地图已标：实时前 3 名 + ${desc}（点击圆点可查看选手与秒差）`;
    } else {
      legendEl.hidden = true;
      legendEl.innerHTML = "";
    }
  }
}

function getRunnerForTeamLeg(teamId, legNum) {
  if (!teamId || !legNum) return null;
  const entry = state.entries?.teams?.[teamId]?.[String(legNum)];
  return entry && entry.runner ? entry : null;
}

function fmtReplayGap(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `+${m}:${String(r).padStart(2, "0")}`;
}

function fmtCstFromSec(sec) {
  const baseSec = 7 * 3600 + Math.round(sec);
  const hh = Math.floor(baseSec / 3600) % 24;
  const mm = Math.floor((baseSec % 3600) / 60);
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

function replayMaxSecForDay(d) {
  if (!state.replay2026) return 19200;
  return d === "outbound" ? state.replay2026.outboundMaxSec : state.replay2026.inboundMaxSec;
}

// 计算 2026（第102回）前 10 队在给定比赛秒数下的精确位置与实时排名
function computeReplay2026Snapshot(d, elapsedSec) {
  const rp = state.replay2026;
  if (!rp?.teams?.length) return [];
  const totalKm = dayMeta(d).totalDistanceKm;
  const legsByNum = new Map(dayLegs(d).map((l) => [l.leg, l]));
  const items = rp.teams.map((tm) => {
    const seq = d === "outbound" ? tm.outboundLegs : tm.inboundLegs;
    const first = seq[0];
    const last = seq[seq.length - 1];
    let status = "racing";
    let leg = first.leg;
    let runner = first.runner;
    let km = 0;
    let finishSec = Infinity;
    let localPaceSecPerKm = d === "outbound" ? tm.outboundSec / totalKm : tm.inboundSec / totalKm;

    if (elapsedSec < first.startSec) {
      status = "waiting";
      km = 0;
      leg = first.leg;
      runner = first.runner;
    } else if (elapsedSec >= last.endSec) {
      status = "finished";
      km = totalKm;
      leg = last.leg;
      runner = last.runner;
      finishSec = d === "outbound" ? tm.outboundSec : tm.overallSec;
    } else {
      const seg = seq.find((s) => elapsedSec >= s.startSec && elapsedSec < s.endSec) || last;
      const meta = legsByNum.get(seg.leg);
      const ratio = (elapsedSec - seg.startSec) / Math.max(1, seg.sec);
      km = meta.startKm + ratio * meta.distanceKm;
      leg = seg.leg;
      runner = seg.runner;
      localPaceSecPerKm = seg.sec / Math.max(0.1, meta.distanceKm);
    }
    return {
      teamId: tm.teamId,
      shortName: tm.shortName,
      name: tm.name,
      color: tm.color,
      textOnColor: tm.textOnColor || "#FFFFFF",
      leg,
      runner,
      km,
      status,
      finishSec,
      startSec: first.startSec,
      officialRank: tm.overallRank,
      outboundTime: tm.outboundTime,
      overallTime: tm.overallTime,
      avgPaceSecPerKm: localPaceSecPerKm,
    };
  });

  items.sort((a, b) => {
    const ord = { finished: 0, racing: 1, waiting: 2 };
    if (ord[a.status] !== ord[b.status]) return ord[a.status] - ord[b.status];
    if (a.status === "finished") return a.finishSec - b.finishSec;
    if (a.status === "waiting") return a.startSec - b.startSec;
    return b.km - a.km;
  });

  const leader = items[0];
  items.forEach((it, idx) => {
    it.rank = idx + 1;
    if (idx === 0) {
      it.gapLabel = it.status === "finished"
        ? `完赛 ${d === "outbound" ? it.outboundTime : it.overallTime}`
        : "领跑";
    } else if (it.status === "finished") {
      it.gapLabel = fmtReplayGap(it.finishSec - leader.finishSec);
    } else if (it.status === "waiting") {
      const wait = it.startSec - elapsedSec;
      it.gapLabel = `待发 ${fmtReplayGap(wait)}`;
    } else {
      const distGapKm = Math.max(0, leader.km - it.km);
      const secGap = distGapKm * (it.avgPaceSecPerKm || 180);
      it.gapLabel = fmtReplayGap(secGap);
    }
  });
  return items;
}

function renderReplayLeaderboard(items) {
  const grid = $("replay-lb-grid");
  if (!grid || !items?.length) return;
  grid.innerHTML = items.map((it) => `
    <div class="replay-lb-row ${it.rank === 1 ? "is-leader" : ""}">
      <span class="replay-lb-rank tnum" style="background:${escapeHtml(it.color)};color:${escapeHtml(it.textOnColor)}">${it.rank}</span>
      <span class="replay-lb-team">${escapeHtml(it.shortName)}</span>
      <span class="replay-lb-runner">${escapeHtml(it.runner)} <small>${it.leg}区</small></span>
      <span class="replay-lb-gap tnum">${escapeHtml(it.gapLabel)}</span>
    </div>
  `).join("");
}

function syncReplayBounds() {
  const slider = $("sim-slider");
  if (!slider) return;
  const maxMin = state.viewMode === "replay"
    ? Number((replayMaxSecForDay(state.day) / 60).toFixed(2))
    : 320;
  slider.max = String(maxMin);
  if ($("sim-end-bound")) {
    $("sim-end-bound").textContent = state.viewMode === "replay"
      ? `${fmtCstFromSec(replayMaxSecForDay(state.day))} 全队完赛`
      : (state.day === "outbound" ? "12:20 预计完赛" : "12:24 预计完赛");
  }
  if ($("sim-start-bound")) {
    $("sim-start-bound").textContent = state.viewMode === "replay"
      ? (state.day === "outbound" ? "07:00 齐发" : "07:00 依差起跑")
      : "07:00 起跑";
  }
}

function elevColorHex(elevM) {
  const e = Number(elevM) || 0;
  if (e >= 720) return "#DC2626";
  if (e >= 380) return "#F97316";
  if (e >= 120) return "#F59E0B";
  if (e >= 45) return "#22C55E";
  return "#0EA5A4";
}

function updateLegendElevation(elevM) {
  const e = Math.max(0, Math.min(874, Math.round(Number(elevM) || 0)));
  const dot = $("legend-elev-dot");
  const nowEl = $("legend-elev-now");
  if (dot) {
    dot.style.left = `${((e / 874) * 100).toFixed(1)}%`;
    dot.style.backgroundColor = elevColorHex(e);
  }
  if (nowEl) {
    nowEl.textContent = `${e}m`;
  }
}

function updateRunnersAndTicker(opts = {}) {
  const fast = Boolean(opts.fast);
  if (state.viewMode === "replay" && state.replay2026) {
    const items = computeReplay2026Snapshot(state.day, state.replayElapsedSec);
    const leader = items[0];
    const leg = legByKm(state.day, leader.km);
    const ev = interpElev(state.day, leader.km);
    const lm = nearestLandmark(leg, leader.km);
    const clockStr = fmtCstFromSec(state.replayElapsedSec);
    updateLegendElevation(ev);

    // SVG 光标同步前 3 名
    if (!$("mapsvg-wrapper").hidden) {
      const p1 = svgPointForKm(state.day, items[0].km);
      const p2 = svgPointForKm(state.day, items[1]?.km ?? 0);
      const p3 = svgPointForKm(state.day, items[2]?.km ?? 0);
      $("runner-dot-1").setAttribute("cx", p1.x.toFixed(1)); $("runner-dot-1").setAttribute("cy", p1.y.toFixed(1)); $("runner-dot-1").setAttribute("fill", items[0].color);
      $("runner-pulse-1").setAttribute("cx", p1.x.toFixed(1)); $("runner-pulse-1").setAttribute("cy", p1.y.toFixed(1)); $("runner-pulse-1").setAttribute("fill", items[0].color);
      $("runner-dot-2").setAttribute("cx", p2.x.toFixed(1)); $("runner-dot-2").setAttribute("cy", p2.y.toFixed(1)); $("runner-dot-2").setAttribute("fill", items[1]?.color || "#D6336C"); $("runner-dot-2").style.opacity = "0.95";
      $("runner-dot-3").setAttribute("cx", p3.x.toFixed(1)); $("runner-dot-3").setAttribute("cy", p3.y.toFixed(1)); $("runner-dot-3").setAttribute("fill", items[2]?.color || "#00995D"); $("runner-dot-3").style.opacity = "0.92";
      const calloutText = `领跑：${items[0].shortName} · ${items[0].runner}`;
      $("runner-callout-text").textContent = calloutText;
    }

    // 3D 地图同步全部 10 队真实精确位置
    if (state.map3d?.ready) {
      state.map3d.updateReplayRunners(state.day, items, state.course.routePaths);
    }

    $("sim-clock-readout").textContent = clockStr;
    const nowMs = performance.now();
    if (!fast || !state._lastTickerDomMs || nowMs - state._lastTickerDomMs >= 140) {
      state._lastTickerDomMs = nowMs;
      $("ticker-mode-text").textContent = "2026回放";
      $("ticker-leg-text").textContent = `${leg.name} · 近${lm.name}`;
      $("ticker-km-text").textContent = `${leader.km.toFixed(1)} km`;
      $("ticker-time-text").textContent = `${clockStr} CST`;
      $("ticker-elev-text").textContent = `海拔 ${ev} m`;
      $("ticker-top3").innerHTML = items.slice(0, 3).map((it) =>
        `<span class="top3-chip"><span class="top3-rank" style="background:${escapeHtml(it.color)};color:${escapeHtml(it.textOnColor)}">${it.rank}</span><span>${escapeHtml(it.shortName)} · ${escapeHtml(it.runner)}</span><span class="top3-gap tnum">${escapeHtml(it.gapLabel)}</span></span>`
      ).join("");
      renderReplayLeaderboard(items);
      renderElevationChart(leader.km);
    }
    return;
  }

  const cur = currentRunnerState();
  const leg = legByKm(cur.day, cur.km);
  const ev = interpElev(cur.day, cur.km);
  const lm = nearestLandmark(leg, cur.km);
  const { mapRunners, spotlightIds, fullStandings } = buildHakoneMapRunners(cur.standings, leg.leg);
  const top3 = mapRunners.slice(0, 3);
  const isFinished = state.viewMode === "live" && cur.raceMode === "finished";
  const finishTitle = cur.day === "inbound" ? "总冠军" : "往路冠军";
  const leadTeamLabel = state.teamMap.get(top3[0]?.teamId)?.shortName || top3[0]?.name || "集团";

  const isPackMode = Boolean(cur.isAutoGun || cur.isPackOnly);

  // 同步 SVG 光标
  if (!$("mapsvg-wrapper").hidden) {
    const p1 = svgPointForKm(cur.day, cur.km);
    const p2 = svgPointForKm(cur.day, Math.max(0, cur.km - (cur.km > 0.4 ? 0.35 : 0)));
    const p3 = svgPointForKm(cur.day, Math.max(0, cur.km - (cur.km > 0.8 ? 0.75 : 0)));
    const c1 = isPackMode ? "#D70016" : (state.teamMap.get(top3[0]?.teamId)?.tasuki?.primary || "#6E1423");
    $("runner-dot-1").setAttribute("cx", p1.x.toFixed(1)); $("runner-dot-1").setAttribute("cy", p1.y.toFixed(1)); $("runner-dot-1").setAttribute("fill", c1);
    $("runner-pulse-1").setAttribute("cx", p1.x.toFixed(1)); $("runner-pulse-1").setAttribute("cy", p1.y.toFixed(1)); $("runner-pulse-1").setAttribute("fill", c1);
    const hideChase = Boolean(isPackMode || state.viewMode === "live");
    $("runner-dot-2").setAttribute("cx", p2.x.toFixed(1)); $("runner-dot-2").setAttribute("cy", p2.y.toFixed(1)); $("runner-dot-2").setAttribute("fill", state.teamMap.get(top3[1]?.teamId)?.tasuki?.primary || "#D6336C"); $("runner-dot-2").style.opacity = (!hideChase && cur.km > 0.2) ? "0.94" : "0";
    $("runner-dot-3").setAttribute("cx", p3.x.toFixed(1)); $("runner-dot-3").setAttribute("cy", p3.y.toFixed(1)); $("runner-dot-3").setAttribute("fill", state.teamMap.get(top3[2]?.teamId)?.tasuki?.primary || "#00995D"); $("runner-dot-3").style.opacity = (!hideChase && cur.km > 0.4) ? "0.88" : "0";
    const calloutText = isFinished
      ? `${finishTitle}：${leadTeamLabel}${top3[0]?.time ? ` · ${top3[0].time}` : ""}`
      : (isPackMode
          ? `领先集团 · ${leg.name} ${cur.km.toFixed(1)}km`
          : (top3[0]?.runnerName ? `领跑：${leadTeamLabel} · ${top3[0].runnerName}` : `领跑：${leadTeamLabel}`));
    const calloutEl = $("runner-callout-text");
    calloutEl.textContent = calloutText;
    const estWidth = Math.max(112, Math.min(240, calloutText.length * 11.2 + 24));
    const calloutRect = $("runner-callout").querySelector("rect");
    if (calloutRect) {
      calloutRect.setAttribute("x", (-estWidth / 2).toFixed(1));
      calloutRect.setAttribute("width", estWidth.toFixed(1));
    }
    const cx = Math.max(estWidth / 2 + 8, Math.min(960 - estWidth / 2 - 8, p1.x));
    const cy = p1.y < 86 ? p1.y + 66 : (p1.x < 150 ? p1.y - 12 : p1.y - 10);
    $("runner-callout").setAttribute("transform", `translate(${cx.toFixed(1)},${cy.toFixed(1)})`);
  }

  // 同步 3D 地图（60fps 连续丝滑推进；实时模式下仅按官方真实秒差落点追击点）
  if (state.map3d?.ready) {
    state.map3d.updateRunners(cur.day, cur.km, state.course.routePaths, mapRunners, state.teamMap, cur.paceMinPerKm, {
      isLive: state.viewMode === "live",
      isAutoGun: isPackMode,
      isFinished,
      finishTitle,
      legName: leg.name,
    });
  }
  updateLegendElevation(ev);

  // 实时模式下如推进公里数跨区，同步更新高亮区间与右侧伴看栏
  if (!state.userBrowsedLeg && state.viewMode === "live" && cur.raceMode === "live" && leg.leg !== state.activeLegNum) {
    state.activeLegNum = leg.leg;
    if (state.map3d?.ready) state.map3d.updateActiveLegStyle(cur.day, leg.leg);
    renderMapSvgBadges();
    renderLegPillsAndDetail();
  }

  const liveStrip = $("live-sync-strip");
  const liveText = $("live-sync-text");
  if (liveStrip && liveText) {
    const showLiveStrip = state.viewMode === "live";
    liveStrip.hidden = !showLiveStrip;
    if (showLiveStrip) {
      if (cur.raceMode === "live") {
        if (cur.isAutoGun) {
          liveText.textContent = "07:00 起跑 · 区间内按配速推演，过中继所校准";
        } else if (cur.source === "ntv_live_gps") {
          liveText.textContent = `实时GPS · ${cur.calibratedTimeCst} 同步 · 秒差为估算，过中继所校准`;
        } else {
          liveText.textContent = `官方定点 · ${cur.calibratedTimeCst} 校准 · 区间内按配速推演`;
        }
      } else if (cur.raceMode === "finished") {
        liveText.textContent = `${cur.day === "inbound" ? "已完赛" : "往路已完赛"} · ${finishTitle}：${leadTeamLabel}${top3[0]?.time ? `（${top3[0].time}）` : ""}`;
      } else {
        liveText.textContent = "赛前待机 · 2027-01-02 07:00 起跑后自动追踪";
      }
    }
  }
  renderLiveSnapCard(cur);

  $("sim-clock-readout").textContent = cur.timeCst;
  const nowMs = performance.now();
  const shouldUpdateHeavyDom = !fast || !state._lastTickerDomMs || nowMs - state._lastTickerDomMs >= 140;
  if (shouldUpdateHeavyDom) {
    state._lastTickerDomMs = nowMs;
    $("ticker-mode-text").textContent = cur.modeLabel;
    $("ticker-leg-text").textContent = `${leg.name} · 近${lm.name}`;
    $("ticker-km-text").textContent = `${cur.km.toFixed(1)} km`;
    $("ticker-time-text").textContent = `${cur.timeCst} CST`;
    $("ticker-elev-text").textContent = `海拔 ${ev} m`;
    $("ticker-top3").innerHTML = isPackMode
      ? `<span class="top3-chip"><span class="top3-rank" style="background:#D70016;color:#FFF">集</span><span>领先集团 · ${escapeHtml(leg.name)}</span><span class="top3-gap tnum">${cur.km.toFixed(1)} km</span></span>`
      : top3.slice(0, 3).map((item, idx) => {
          const t = state.teamMap.get(item.teamId);
          const col = t?.uniform?.tasukiBg || t?.tasuki?.primary || "#64748B";
          const teamLabel = t?.shortName || item.name;
          const ath = item.runnerName ? findAthlete(item.teamId, item.runnerName) : null;
          const runnerSpan = item.runnerName
            ? (ath
                ? ` · <button class="athlete-link" data-open-athlete-team="${escapeHtml(item.teamId)}" data-open-athlete-name="${escapeHtml(ath.name)}" type="button">${escapeHtml(item.runnerName)}</button>`
                : ` · ${escapeHtml(item.runnerName)}`)
            : "";
          return `<span class="top3-chip"><span class="top3-rank" style="background:${escapeHtml(col)};color:${escapeHtml(t?.tasuki?.textOnColor || "#FFF")}">${idx + 1}</span><span>${escapeHtml(teamLabel)}${runnerSpan}</span>${item.gap ? `<span class="top3-gap tnum">${escapeHtml(item.gap)}</span>` : ""}</span>`;
        }).join("");
    wireAthleteLinks($("ticker-top3"));
    renderLiveLeaderboard(cur, leg, fullStandings, spotlightIds, mapRunners);
    renderElevationChart(cur.km);
  }
}

function renderLegPillsAndDetail() {
  const legs = dayLegs(state.day);
  if (!legs.some((l) => l.leg === state.activeLegNum)) state.activeLegNum = legs[0].leg;
  $("leg-pills").innerHTML = legs.map((l) => `<button class="leg-pill ${l.leg === state.activeLegNum ? "active" : ""}" data-leg="${l.leg}" type="button"><span>${escapeHtml(l.name)}</span><small class="tnum">${l.distanceKm}km</small></button>`).join("");
  $("leg-pills").querySelectorAll(".leg-pill").forEach((b) => b.addEventListener("click", () => { state.focusedNodeKey = null; selectLeg(Number(b.dataset.leg)); }));

  const leg = state.course.legs.find((l) => l.leg === state.activeLegNum);
  const stars = "★".repeat(leg.difficulty) + "☆".repeat(5 - leg.difficulty);
  const top5 = leg.recordTop5 || [];
  const formatRecRunner = (r) => {
    const hit = findAthleteByGlobalName(r.runner, r.team);
    if (!hit) return escapeHtml(r.runner);
    return `<button class="athlete-link" data-open-athlete-team="${escapeHtml(hit.teamId)}" data-open-athlete-name="${escapeHtml(hit.athlete.name)}" type="button">${escapeHtml(r.runner)}</button>`;
  };
  const allTimeHtml = top5.length
    ? `<div class="leg-alltime-row"><span><strong>区间纪录：</strong>${formatRecRunner(top5[0])}${top5[0].grade ? `（${escapeHtml(top5[0].grade)}）` : ""} · ${escapeHtml(top5[0].team)}</span><span class="tnum"><strong style="color:var(--red)">${escapeHtml(top5[0].time)}</strong>（${escapeHtml(top5[0].edition)}）</span></div>
       <details class="leg-top5-details">
         <summary>查看本区历代前五（${escapeHtml(leg.recordTop5Since || "截至第102回")}）</summary>
         <table class="leg-top5-table"><tbody>
           ${top5.map((r) => `<tr><td class="t5-rank tnum">${r.rank}</td><td><strong>${formatRecRunner(r)}</strong>${r.grade ? ` <small>${escapeHtml(r.grade)}</small>` : ""}<div class="t5-school">${escapeHtml(r.team)} · ${escapeHtml(r.edition)}</div></td><td class="t5-time tnum">${escapeHtml(r.time)}</td></tr>`).join("")}
         </tbody></table>
         <p class="leg-top5-note">数据整理自箱根驿传官网历史区间纪录（截至第102回）。</p>
       </details>`
    : "";
  $("leg-detail-card").innerHTML = `
    <div class="leg-head"><span class="leg-number">${escapeHtml(leg.name)}</span><span class="leg-nick">${escapeHtml(leg.nickname)}</span></div>
    <div class="leg-route-line">${escapeHtml(leg.from)} → ${escapeHtml(leg.to)}</div>
    <p class="leg-summary">${escapeHtml(leg.summary)}</p>
    <div class="leg-stats-row">
      <div class="stat-box"><span>距离</span><strong class="tnum">${leg.distanceKm} km</strong></div>
      <div class="stat-box"><span>预计（北京）</span><strong class="tnum">${leg.startTimeCst}–${leg.endTimeCst}</strong></div>
      <div class="stat-box"><span>难度</span><strong>${stars}</strong></div>
    </div>
    <div class="record-box"><div><strong>第102回区间赏：</strong>${formatRecRunner(leg.record102)}（${escapeHtml(leg.record102.team)}）</div><div class="tnum"><strong>${escapeHtml(leg.record102.time)}</strong> · <span style="color:var(--red)">${escapeHtml(leg.record102.note)}</span></div></div>
    ${allTimeHtml}
    <ul class="landmarks-list">
      ${leg.landmarks.map((lm) => `<li class="landmark-item"><span class="lm-time tnum">${escapeHtml(lm.timeCst)}</span><div><div class="lm-head"><span class="lm-name">${escapeHtml(lm.name)}</span><span class="lm-meta tnum">${lm.legKm}km · ${lm.elevation}m</span></div><div class="lm-tip">${escapeHtml(lm.tip)}</div></div></li>`).join("")}
    </ul>
  `;
  wireAthleteLinks($("leg-detail-card"));
}

function selectLeg(num) {
  const leg = state.course.legs.find((l) => l.leg === num);
  if (!leg) return;
  if (leg.day !== state.day) { state.day = leg.day; syncDayTabs(); }
  state.activeLegNum = num;
  state.userBrowsedLeg = true;
  if (state.viewMode === "sim") { state.simMinutes = leg.startTimeMin; $("sim-slider").value = String(state.simMinutes); }
  else if (state.viewMode === "replay" && state.replay2026) {
    const leaderTeam = state.replay2026.teams[0];
    const seq = leg.day === "outbound" ? leaderTeam.outboundLegs : leaderTeam.inboundLegs;
    const match = seq.find((s) => s.leg === num);
    if (match) {
      state.replayElapsedSec = match.startSec;
      $("sim-slider").value = (match.startSec / 60).toFixed(2);
    }
  }
  if (state.map3d?.ready) state.map3d.updateActiveLegStyle(state.day, state.activeLegNum);
  renderMapSvgBadges();
  renderLegPillsAndDetail();
  updateRunnersAndTicker();
}
function syncDayTabs() {
  document.querySelectorAll(".day-tab").forEach((b) => b.classList.toggle("active", b.dataset.day === state.day));
}
function ensureAthletesLoaded() {
  if (state.athletes) return Promise.resolve(state.athletes);
  if (state.athletesPromise) return state.athletesPromise;
  state.athletesPromise = fetch("./data/athletes.json?v=20270101l")
    .then((r) => {
      if (!r.ok) throw new Error("选手档案加载失败");
      return r.json();
    })
    .then((data) => {
      state.athletes = data;
      state.athleteIndex = new Map();
      for (const [tid, list] of Object.entries(data.teams || {})) {
        for (const a of list) {
          state.athleteIndex.set(`${tid}::${a.name}`, a);
          if (a.jpName) state.athleteIndex.set(`${tid}::${a.jpName}`, a);
        }
      }
      return data;
    })
    .catch(() => {
      state.athletesPromise = null;
      return null;
    });
  return state.athletesPromise;
}

function ensureReplayLoaded() {
  if (state.replay2026) return Promise.resolve(state.replay2026);
  if (state.replayPromise) return state.replayPromise;
  state.replayPromise = fetch("./data/replay-2026.json?v=20270101l")
    .then((r) => {
      if (!r.ok) throw new Error("回放数据加载失败");
      return r.json();
    })
    .then((data) => {
      state.replay2026 = data;
      return data;
    })
    .catch(() => {
      state.replayPromise = null;
      return null;
    });
  return state.replayPromise;
}

function setViewMode(m, fromUser = false) {
  state.viewMode = m;
  if (fromUser) state.userOverrodeMode = m !== "live";
  $("mode-live-btn").classList.toggle("active", m === "live");
  $("mode-sim-btn").classList.toggle("active", m === "sim");
  $("mode-replay-btn")?.classList.toggle("active", m === "replay");
  const isReplay = m === "replay";
  const drawer = $("sim-tools-drawer");
  const toggleBtn = $("sim-tools-toggle");
  const liveStrip = $("live-sync-strip");
  const liveLb = $("live-leaderboard");
  if ($("replay-speed-group")) $("replay-speed-group").hidden = !isReplay;
  if ($("replay-leaderboard")) $("replay-leaderboard").hidden = !isReplay;
  if (m === "live") {
    stopSim();
    if (drawer) drawer.hidden = true;
    if (toggleBtn) { toggleBtn.setAttribute("aria-expanded", "false"); toggleBtn.textContent = "演练 / 回放 ▾"; }
    if (liveStrip) liveStrip.hidden = false;
    if (liveLb) liveLb.hidden = false;
  } else {
    if (drawer) drawer.hidden = false;
    if (toggleBtn) { toggleBtn.setAttribute("aria-expanded", "true"); toggleBtn.textContent = "收起演练 ▴"; }
    if (liveStrip) liveStrip.hidden = true;
    if (liveLb) liveLb.hidden = true;
  }
  if (isReplay) {
    if (!state.replay2026) {
      $("play-sim-btn").textContent = "加载中…";
      ensureReplayLoaded().then((data) => {
        if (!data || state.viewMode !== "replay") return;
        syncReplayBounds();
        $("sim-slider").value = (state.replayElapsedSec / 60).toFixed(2);
        $("play-sim-btn").textContent = state.simPlaying ? "⏸ 暂停回放" : "▶ 播放回放";
        state._lastTickerDomMs = 0;
        updateRunnersAndTicker({ fast: false });
      });
      return;
    }
    const maxSec = replayMaxSecForDay(state.day);
    if (state.replayElapsedSec >= maxSec - 2) state.replayElapsedSec = 0;
    syncReplayBounds();
    $("sim-slider").value = (state.replayElapsedSec / 60).toFixed(2);
    $("play-sim-btn").textContent = state.simPlaying ? "⏸ 暂停回放" : "▶ 播放回放";
  } else {
    syncReplayBounds();
    $("sim-slider").value = state.simMinutes.toFixed(2);
    $("play-sim-btn").textContent = state.simPlaying ? "⏸ 暂停演练" : "▶ 播放演练";
  }
  state._lastTickerDomMs = 0;
  updateRunnersAndTicker({ fast: false });
}
function stopSim() {
  state.simPlaying = false;
  if (state.simTimer) {
    cancelAnimationFrame(state.simTimer);
    state.simTimer = null;
  }
  state._simLastTs = 0;
  $("play-sim-btn").textContent = state.viewMode === "replay" ? "▶ 播放回放" : "▶ 播放演练";
}
function toggleSim() {
  if (state.simPlaying) return stopSim();
  if (state.viewMode === "live") setViewMode("sim");
  const isReplay = state.viewMode === "replay" && Boolean(state.replay2026);
  if (isReplay) {
    if (state.replayElapsedSec >= replayMaxSecForDay(state.day) - 2) state.replayElapsedSec = 0;
  } else if (state.simMinutes >= 318) {
    state.simMinutes = 0;
  }
  state.simPlaying = true;
  state._simLastTs = 0;
  $("play-sim-btn").textContent = isReplay ? "⏸ 暂停回放" : "⏸ 暂停演练";
  const step = (ts) => {
    if (!state.simPlaying) return;
    const dtSec = state._simLastTs ? Math.min(0.08, Math.max(0.001, (ts - state._simLastTs) / 1000)) : 0.016;
    state._simLastTs = ts;

    if (state.viewMode === "replay" && state.replay2026) {
      const maxSec = replayMaxSecForDay(state.day);
      const snap = computeReplay2026Snapshot(state.day, state.replayElapsedSec);
      const leadLeg = legByKm(state.day, snap[0]?.km || 0);
      // 山区 5/6 区略放慢以看清发卡弯超车；支持 1× / 2× / 4×
      const baseSimSecPerRealSec = (leadLeg.leg === 5 || leadLeg.leg === 6) ? 260 : 420;
      state.replayElapsedSec = Math.min(maxSec, state.replayElapsedSec + baseSimSecPerRealSec * state.replaySpeed * dtSec);
      $("sim-slider").value = (state.replayElapsedSec / 60).toFixed(2);
      const l = legByKm(state.day, computeReplay2026Snapshot(state.day, state.replayElapsedSec)[0]?.km || 0);
      const legChanged = l.leg !== state.activeLegNum;
      if (legChanged) {
        state.activeLegNum = l.leg;
        if (state.map3d?.ready) state.map3d.updateActiveLegStyle(state.day, l.leg);
        renderMapSvgBadges();
        renderLegPillsAndDetail();
      }
      updateRunnersAndTicker({ fast: !legChanged });
      if (state.replayElapsedSec >= maxSec) {
        updateRunnersAndTicker({ fast: false });
        stopSim();
        return;
      }
      state.simTimer = requestAnimationFrame(step);
      return;
    }

    const curKm = kmFromMin(state.day, state.simMinutes);
    const curLeg = legByKm(state.day, curKm);
    const speedMinPerSec = (curLeg.leg === 5 || curLeg.leg === 6) ? 6.2 : 10.5;
    state.simMinutes = Math.min(320, state.simMinutes + speedMinPerSec * dtSec);
    $("sim-slider").value = state.simMinutes.toFixed(2);
    const l = legByKm(state.day, kmFromMin(state.day, state.simMinutes));
    const legChanged = l.leg !== state.activeLegNum;
    if (legChanged) {
      state.activeLegNum = l.leg;
      if (state.map3d?.ready) state.map3d.updateActiveLegStyle(state.day, l.leg);
      renderMapSvgBadges();
      renderLegPillsAndDetail();
    }
    updateRunnersAndTicker({ fast: !legChanged });
    if (state.simMinutes >= 320) {
      updateRunnersAndTicker({ fast: false });
      stopSim();
      return;
    }
    state.simTimer = requestAnimationFrame(step);
  };
  state.simTimer = requestAnimationFrame(step);
}

/* ========== 频道3：动态排名走势 & 读卖风历代优胜金牌表 ========== */
const curRankData = () => (state.rankEdition === "103" ? state.rankings.edition103 : state.rankings.edition102);

function renderRankingsTeamChips() {
  const data = curRankData();
  const c = $("rankings-team-chips");
  if (!data.series?.length) { c.innerHTML = ""; return; }
  c.innerHTML = data.series.map((s) => `<button class="rank-team-chip ${state.rankFocusTeamId === s.teamId ? "active" : ""} ${state.myTeamId === s.teamId ? "is-my-team" : ""}" data-rank-team="${escapeHtml(s.teamId)}" type="button"><span class="dot" style="background:${escapeHtml(s.color)}"></span><span>${escapeHtml(s.shortName)}${state.myTeamId === s.teamId ? " ★" : ""}</span></button>`).join("");
  c.querySelectorAll("[data-rank-team]").forEach((b) => b.addEventListener("click", () => {
    state.rankFocusTeamId = state.rankFocusTeamId === b.dataset.rankTeam ? null : b.dataset.rankTeam;
    renderRankingsTeamChips(); renderRankingsChart();
  }));
}

function renderRankingsChart() {
  const data = curRankData();
  $("rankings-title").textContent = data.label;
  $("rankings-subtitle").textContent = data.subtitle;
  const pending = state.rankEdition === "103" && data.status === "pending";
  $("rankings-pending-overlay").hidden = !pending;
  $("replay-rankings-btn").disabled = pending;

  const svg = $("rankings-svg"); svg.innerHTML = "";
  const W = 960, H = 400, padL = 56, padR = 112, padT = 44, padB = 46;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const nodes = data.nodes || [];
  const allRanks = (data.series || []).flatMap((s) => (s.ranks || []).filter((r) => Number.isFinite(r)));
  const maxRank = Math.max(18, ...(allRanks.length ? allRanks : [18]));
  const xOf = (i) => padL + (i / Math.max(1, nodes.length - 1)) * plotW;
  const yOf = (r) => padT + ((r - 1) / (maxRank - 1)) * plotH;

  const yTicks = maxRank > 18 ? [1, 5, 10, 15, maxRank] : [1, 5, 10, 15, 18];
  for (const r of yTicks) {
    svg.appendChild(el("line", { x1: padL, y1: yOf(r), x2: W - padR, y2: yOf(r), stroke: r === 10 ? "#D70016" : "#E5E7EB", "stroke-width": r === 10 ? 1.8 : 1, "stroke-dasharray": r === 10 ? "6 4" : "" }));
    svg.appendChild(el("text", { x: padL - 10, y: yOf(r) + 4, "text-anchor": "end", "font-size": 12, "font-weight": r === 10 ? 700 : 500, fill: r === 10 ? "#D70016" : "#64748B" }, `第${r}`));
  }
  svg.appendChild(el("text", { x: W - padR - 4, y: yOf(10) - 6, "text-anchor": "end", "font-size": 11.5, "font-weight": 700, fill: "#D70016" }, "前10种子安全线"));
  const xFontSize = nodes.length > 6 ? 10.5 : 12.5;
  nodes.forEach((n, i) => {
    svg.appendChild(el("line", { x1: xOf(i), y1: padT, x2: xOf(i), y2: padT + plotH, stroke: "#F1F5F9" }));
    svg.appendChild(el("text", { x: xOf(i), y: H - 16, "text-anchor": "middle", "font-size": xFontSize, "font-weight": i < state.rankRevealCount ? 700 : 500, fill: i < state.rankRevealCount ? "#1A1D21" : "#94A3B8" }, n.label));
  });
  if (!data.series?.length) return;
  const focus = state.rankFocusTeamId || (state.myTeamId && data.series.some((s) => s.teamId === state.myTeamId) ? state.myTeamId : null);
  const maxSeriesLen = Math.max(...data.series.map((s) => (s.ranks ? s.ranks.length : 0)));
  const rev = Math.max(1, Math.min(state.rankRevealCount, nodes.length, maxSeriesLen || 1));
  [...data.series].sort((a, b) => (a.teamId === focus ? 1 : b.teamId === focus ? -1 : 0)).forEach((s) => {
    const isF = !focus || s.teamId === focus;
    const avail = (s.ranks || []).slice(0, rev);
    if (!avail.length) return;
    const pts = avail.map((r, i) => `${xOf(i).toFixed(1)},${yOf(r).toFixed(1)}`);
    svg.appendChild(el("polyline", { points: pts.join(" "), fill: "none", stroke: s.color, "stroke-width": s.teamId === focus ? 4.5 : (isF ? 2.6 : 1.8), "stroke-linejoin": "round", opacity: isF ? 0.95 : 0.16, class: "rank-line" }))
      .addEventListener("click", () => { state.rankFocusTeamId = state.rankFocusTeamId === s.teamId ? null : s.teamId; renderRankingsTeamChips(); renderRankingsChart(); });
    avail.forEach((r, i) => {
      svg.appendChild(el("circle", { cx: xOf(i), cy: yOf(r), r: s.teamId === focus ? 6 : 4, fill: s.color, stroke: "#FFF", "stroke-width": 1.6, opacity: isF ? 1 : 0.2 }));
      if (s.teamId === focus) svg.appendChild(el("text", { x: xOf(i), y: yOf(r) - 10, "text-anchor": "middle", "font-size": 11.5, "font-weight": 700, fill: s.color }, `${r}`));
    });
    const lastIdx = avail.length - 1;
    const lr = avail[lastIdx];
    svg.appendChild(el("text", { x: xOf(lastIdx) + 12, y: yOf(lr) + 4, "font-size": s.teamId === focus ? 13 : 11.5, "font-weight": 700, fill: s.color, opacity: isF ? 1 : 0.24 }, `${s.shortName} #${lr}`));
  });
  const cn = nodes[rev - 1];
  $("rankings-story-strip").innerHTML = cn ? `<div><strong>${escapeHtml(cn.label)}：</strong>${escapeHtml(cn.headline)}</div><div style="color:var(--ink-muted)">${escapeHtml(cn.comment)}</div>` : "";
}

function replayRankings() {
  if (state.rankReplayTimer) { clearInterval(state.rankReplayTimer); state.rankReplayTimer = null; }
  state.rankEdition = "102"; state.rankRevealCount = 1; renderRankingsChart();
  state.rankReplayTimer = setInterval(() => {
    state.rankRevealCount += 1; renderRankingsChart();
    if (state.rankRevealCount >= (state.rankings.edition102.nodes?.length || 5)) { clearInterval(state.rankReplayTimer); state.rankReplayTimer = null; }
  }, 1100);
}

function renderPastChampions() {
  $("past-champions-body").innerHTML = (state.rankings.pastChampions || []).map((c) => `
    <tr>
      <td><span class="champ-ed tnum">${c.edition}回</span><span class="champ-year tnum">${c.year}年</span></td>
      <td>
        <div class="medal-row">
          <span class="medal gold">总</span>
          <div>
            <button class="champ-school" data-open-team="${escapeHtml(c.overall.teamId)}" type="button">${escapeHtml(c.overall.name)}</button>
            <span class="champ-time tnum">${escapeHtml(c.overall.time)}</span>
          </div>
        </div>
      </td>
      <td class="split-line tnum">往 ${escapeHtml(c.overallSplit?.outbound || c.outbound.time)}<br/>复 ${escapeHtml(c.overallSplit?.inbound || c.inbound.time)}</td>
      <td>
        <div class="champ-sub-pair">
          <div class="sub-item"><span class="medal silver">往</span><span>${escapeHtml(c.outbound.name)} <small class="tnum" style="color:var(--ink-muted)">${escapeHtml(c.outbound.time)}</small></span></div>
          <div class="sub-item"><span class="medal silver">复</span><span>${escapeHtml(c.inbound.name)} <small class="tnum" style="color:var(--ink-muted)">${escapeHtml(c.inbound.time)}</small></span></div>
        </div>
      </td>
    </tr>
  `).join("");
  $("past-champions-body").querySelectorAll("[data-open-team]").forEach((b) => b.addEventListener("click", () => openTeamDrawer(b.dataset.openTeam)));
}

function renderTop10Table() {
  $("top10-table-body").innerHTML = (state.rankings.edition102.finalTop10 || []).map((row) => {
    const t = state.teamMap.get(row.teamId);
    return `<tr class="${state.myTeamId === row.teamId ? "is-my-team-row" : ""}"><td><span class="rank-badge-num ${row.overall <= 3 ? "top3" : ""}">${row.overall}</span></td><td><button class="team-inline" data-open-team="${escapeHtml(row.teamId)}" type="button"><span class="team-color-bar" style="background:${escapeHtml(tasukiBg(t?.tasuki))}"></span><span>${escapeHtml(row.name)}${state.myTeamId === row.teamId ? " ★" : ""}</span></button></td><td class="num">${row.outbound}</td><td class="num">${row.inbound}</td><td style="color:var(--ink-muted)">${escapeHtml(row.highlight)}</td></tr>`;
  }).join("");
  $("top10-table-body").querySelectorAll("[data-open-team]").forEach((b) => b.addEventListener("click", () => openTeamDrawer(b.dataset.openTeam)));
}

/* ========== 频道4：21校背心+短裤+竖排绶带名鉴 & 矩阵 ========== */
function filteredTeams() {
  const q = state.searchQuery.trim().toLowerCase();
  return state.teams.filter((t) => {
    if (state.filterGroup !== "all" && t.group !== state.filterGroup) return false;
    if (!q) return true;
    const pTxt = (t.keyPlayers || []).map((p) => `${p.name} ${p.note}`).join(" ");
    return `${t.name} ${t.jpName} ${t.shortName} ${t.tasuki.name} ${t.headline} ${t.story} ${pTxt}`.toLowerCase().includes(q);
  });
}

function renderTeams() {
  const list = filteredTeams();
  if (!list.length) { $("teams-grid").innerHTML = `<div class="empty-state">没有找到符合「${escapeHtml(state.searchQuery)}」的队伍。</div>`; return; }
  $("teams-grid").innerHTML = list.map((t) => {
    const isMine = state.myTeamId === t.id;
    const chips = (t.keyPlayers || []).slice(0, 3).map((p) => `<span class="player-chip">${escapeHtml(p.name)}</span>`).join("");
    return `
      <article class="uniform-card ${isMine ? "is-my-team" : ""}" data-open-team="${escapeHtml(t.id)}">
        <div class="uniform-card-top">
          ${renderUniformSvg(t, { size: "md" })}
          <div class="uniform-info">
            <span class="uniform-rank">${escapeHtml(t.rankLabel)}</span>
            <h3 class="uniform-name">${escapeHtml(t.name)}</h3>
            <div class="uniform-jp">${escapeHtml(t.jpName)}</div>
            ${t.avg10k ? `<span class="avg-pill tnum">均速 ${escapeHtml(t.avg10k)}</span>` : ""}
          </div>
        </div>
        <p class="uniform-headline">${escapeHtml(t.headline)}</p>
        ${chips ? `<div class="player-chip-list">${chips}</div>` : ""}
        <div class="team-card-foot">
          <span>点开完整档案 →</span>
          <button class="fav-star-btn ${isMine ? "active" : ""}" data-fav-team="${escapeHtml(t.id)}" type="button">${isMine ? "★ 主队" : "☆ 设为主队"}</button>
        </div>
      </article>
    `;
  }).join("");
  $("teams-grid").querySelectorAll(".fav-star-btn").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); setMyTeam(b.dataset.favTeam); }));
  $("teams-grid").querySelectorAll(".uniform-card").forEach((c) => c.addEventListener("click", () => openTeamDrawer(c.dataset.openTeam)));
}

function renderMatrix() {
  const entries = state.entries || { statusLabel: "待公布", teams: {} };
  $("matrix-status-desc").textContent = entries.statusLabel;
  const legs = state.matrixDay === "outbound" ? [1, 2, 3, 4, 5] : [6, 7, 8, 9, 10];
  const isInbound = state.matrixDay === "inbound";
  const startInfo = isInbound ? computeInboundStartRows() : null;
  const startMap = startInfo ? new Map(startInfo.rows.map((r) => [r.teamId, r])) : null;
  const list = filteredTeams();
  const ordered = startMap
    ? [...list].sort((a, b) => (startMap.get(a.id)?.rank || 99) - (startMap.get(b.id)?.rank || 99))
    : list;
  $("matrix-thead").innerHTML = `<tr><th>大学 / 队服</th>${legs.map((n) => `<th>${n}区</th>`).join("")}</tr>`;
  $("matrix-tbody").innerHTML = ordered.map((t) => {
    const te = entries.teams?.[t.id] || {};
    const sr = startMap?.get(t.id);
    const startSub = sr ? `<span class="matrix-sub-start tnum">${escapeHtml(sr.orderLabel)} · ${escapeHtml(sr.cst)}</span>` : "";
    return `<tr class="${state.myTeamId === t.id ? "is-my-team-row" : ""}"><td><button class="team-inline" data-open-team="${escapeHtml(t.id)}" type="button">${renderUniformSvg(t, { size: "sm", showTasuki: false })}<span>${escapeHtml(t.shortName)}${state.myTeamId === t.id ? " ★" : ""}${startSub}</span></button></td>${legs.map((n) => {
      const it = te[String(n)];
      if (!it) return `<td class="matrix-pending-cell">12/29 待公布</td>`;
      const hasAth = Boolean(findAthlete(t.id, it.runner));
      const nmHtml = hasAth
        ? `<button class="matrix-athlete-btn" data-open-athlete-team="${escapeHtml(t.id)}" data-open-athlete-name="${escapeHtml(it.runner)}" type="button">${escapeHtml(it.runner)}</button>`
        : escapeHtml(it.runner);
      return `<td>${nmHtml}${it.grade ? ` <small>${escapeHtml(it.grade)}</small>` : ""}${it.isChange ? `<span class="change-tag">变更</span>` : ""}</td>`;
    }).join("")}</tr>`;
  }).join("");
  $("matrix-tbody").querySelectorAll("[data-open-team]").forEach((b) => b.addEventListener("click", () => openTeamDrawer(b.dataset.openTeam)));
  wireAthleteLinks($("matrix-tbody"));
}

function openTeamDrawer(id) {
  const t = state.teamMap.get(id);
  if (!t) return;
  state.openDrawerTeamId = id;
  if (!state.athletes) {
    ensureAthletesLoaded().then((data) => {
      if (data && state.openDrawerTeamId === id && !$("team-drawer").hidden) {
        openTeamDrawer(id);
      }
    });
  }
  const isMine = state.myTeamId === t.id;
  const te = state.entries?.teams?.[t.id] || {};
  $("drawer-ribbon").style.background = tasukiBg(t.tasuki);
  $("drawer-rank").textContent = `${t.groupLabel} · ${t.rankLabel}`;
  $("drawer-team-name").textContent = t.name;
  $("drawer-jp-name").textContent = `${t.jpName} · 绶带：${t.tasuki.name}`;
  $("drawer-uniform-showcase").innerHTML = `
    ${renderUniformSvg(t, { size: "lg" })}
    <div style="font-size:13px;color:var(--ink-muted)">
      <div><strong>队服与绶带特征</strong></div>
      <div>${escapeHtml(t.tasuki.name)}</div>
      ${t.avg10k ? `<div class="avg-pill tnum">10000m 均速 ${escapeHtml(t.avg10k)}</div>` : ""}
    </div>
  `;
  const pHtml = t.keyPlayers?.length
    ? `<ul class="drawer-player-list">${t.keyPlayers.map((p) => {
        const ath = findAthlete(t.id, p.name);
        const text = `<strong>${escapeHtml(p.name)}</strong>${p.grade && p.grade !== "-" ? `（${escapeHtml(p.grade)}）` : ""} — ${escapeHtml(p.note)}`;
        return ath
          ? `<li><button class="athlete-link-row" data-open-athlete-team="${escapeHtml(t.id)}" data-open-athlete-name="${escapeHtml(ath.name)}" type="button"><span>${text}</span><span class="athlete-link-caret" aria-hidden="true">›</span></button></li>`
          : `<li>${text}</li>`;
      }).join("")}</ul>`
    : `<p style="font-size:13px;color:var(--ink-soft)">重点选手待 12 月 29 日区间名单公布后补充。</p>`;
  const eGrid = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => {
    const it = te[String(n)];
    if (!it) return `<div class="drawer-entry-cell"><div class="drawer-entry-top"><strong>${n}区</strong><span style="color:var(--ink-soft)">12/29待公布</span></div></div>`;
    const ath = findAthlete(t.id, it.runner);
    const shoeChip = renderShoeInlineChip(it.runner);
    const shoeRow = shoeChip ? `<div class="drawer-entry-shoe-row">${shoeChip}</div>` : "";
    return ath
      ? `<div class="drawer-entry-cell"><button class="athlete-entry-btn" data-open-athlete-team="${escapeHtml(t.id)}" data-open-athlete-name="${escapeHtml(ath.name)}" type="button"><span class="athlete-entry-left"><strong>${n}区</strong><span class="athlete-entry-name">${escapeHtml(it.runner)}</span>${it.isChange ? `<span class="change-tag">变更</span>` : ""}</span><span class="athlete-link-caret" aria-hidden="true">›</span></button>${shoeRow}</div>`
      : `<div class="drawer-entry-cell"><div class="drawer-entry-top"><strong>${n}区</strong><span class="athlete-entry-name">${escapeHtml(it.runner)}</span>${it.isChange ? `<span class="change-tag">变更</span>` : ""}</div>${shoeRow}</div>`;
  }).join("");
  const reserves = state.entries?.reserves?.[t.id] || [];
  const reservesHtml = reserves.length
    ? `<div class="drawer-reserves-list">${reserves.map((r) => {
        const ath = findAthlete(t.id, r.runner);
        const label = `${escapeHtml(r.runner)}${r.grade ? `<small>${escapeHtml(r.grade)}</small>` : ""}`;
        return ath
          ? `<button class="drawer-reserve-chip athlete-link-chip" data-open-athlete-team="${escapeHtml(t.id)}" data-open-athlete-name="${escapeHtml(ath.name)}" type="button">${label}</button>`
          : `<span class="drawer-reserve-chip">${label}</span>`;
      }).join("")}</div>`
    : `<p style="font-size:12.5px;color:var(--ink-soft);margin:0;">暂无候补名单数据（比赛日早晨最多可替换 6 人，单日最多 4 人）。</p>`;
  $("drawer-body").innerHTML = `
    <p style="font-weight:700;font-size:15px;margin:0 0 8px;">${escapeHtml(t.headline)}</p>
    <p style="font-size:13.5px;color:var(--ink-muted);margin:0 0 14px;">${escapeHtml(t.story)}</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
      <button id="drawer-fav-btn" class="btn btn-red btn-sm" type="button">${isMine ? "✓ 已设为我的主队" : "设为我的主队"}</button>
      <button id="drawer-rank-btn" class="btn btn-outline btn-sm" type="button">看走势图 →</button>
    </div>
    <h4>已核实注目选手</h4>${pHtml}
    ${renderTeamGearBlock(t.id)}
    <h4>第 103 回 1–10 区出战名单 <small style="font-family:var(--font-sans);font-size:11px;font-weight:500;color:var(--ink-soft)">· 点击姓名看资料</small></h4><div class="drawer-entries-grid">${eGrid}</div>
    <h4>候补 6 人（当日变更候选）</h4>${reservesHtml}
  `;
  $("drawer-fav-btn").addEventListener("click", () => { setMyTeam(t.id); openTeamDrawer(t.id); });
  $("drawer-rank-btn").addEventListener("click", () => {
    closeTeamDrawer();
    const targetEd = state.rankings?.edition103?.status === "live" ? "103" : "102";
    state.rankEdition = targetEd;
    document.querySelectorAll(".rank-ed-tab").forEach((x) => x.classList.toggle("active", x.dataset.edition === targetEd));
    state.rankFocusTeamId = t.id;
    switchTab("rankings");
    renderRankingsTeamChips();
    renderRankingsChart();
  });
  wireAthleteLinks($("drawer-body"));
  $("team-drawer-backdrop").hidden = false;
  $("team-drawer").hidden = false;
}
function closeTeamDrawer() { state.openDrawerTeamId = ""; $("team-drawer-backdrop").hidden = true; $("team-drawer").hidden = true; }

/* ========== 选手个人档案弹窗（全 21 校 336 人统一小入口） ========== */
function findAthlete(teamId, name) {
  if (!teamId || !name) return null;
  const hit = state.athleteIndex.get(`${teamId}::${name}`);
  if (hit) return hit;
  const list = state.athletes?.teams?.[teamId] || [];
  return list.find((a) => a.name === name || a.jpName === name) || null;
}

function findAthleteByGlobalName(runnerName, teamLabel) {
  if (!runnerName || !state.athletes?.teams) return null;
  const label = String(teamLabel || "");
  for (const t of state.teams) {
    const names = [t.name, t.jpName, t.shortName, ...(t.aliases || [])];
    if (!names.some((n) => n && (label.includes(n) || n.includes(label)))) continue;
    const hit = findAthlete(t.id, runnerName);
    if (hit) return { teamId: t.id, athlete: hit };
  }
  return null;
}

function wireAthleteLinks(container) {
  if (!container) return;
  container.querySelectorAll("[data-open-athlete-team][data-open-athlete-name]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openAthleteModal(btn.dataset.openAthleteTeam, btn.dataset.openAthleteName);
    });
  });
}

function parsePbSeconds(val) {
  if (!val) return Infinity;
  const parts = String(val).trim().split(":").map(Number);
  if (parts.some((n) => Number.isNaN(n))) return Infinity;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return Infinity;
}

function renderAthletePbCard(label, val, eliteSec, eliteBadge) {
  const sec = parsePbSeconds(val);
  const isElite = val && sec < eliteSec;
  return `
    <div class="ath-pb-card ${isElite ? "is-elite" : ""}">
      <div class="ath-pb-label">${escapeHtml(label)}</div>
      <div class="ath-pb-val ${val ? "" : "is-empty"}">${val ? escapeHtml(val) : "无记录"}</div>
      ${isElite ? `<span class="ath-pb-tag">${escapeHtml(eliteBadge)}</span>` : ""}
    </div>
  `;
}

function monogramChar(ath) {
  const s = String(ath.name || ath.jpName || "").trim();
  if (!s) return "選";
  // Prefer first Chinese/kanji character or first 2 latin/kana letters
  if (/^[\u4e00-\u9fff々]/.test(s)) return s.slice(0, 1);
  return s.slice(0, 2);
}

function openAthleteModal(teamId, name) {
  if (!state.athletes) {
    ensureAthletesLoaded().then((data) => {
      if (data) openAthleteModal(teamId, name);
    });
    return;
  }
  const modal = $("athlete-modal");
  const backdrop = $("athlete-modal-backdrop");
  const body = $("athlete-modal-body");
  if (!modal || !backdrop || !body) return;
  const t = state.teamMap.get(teamId);
  const list = state.athletes?.teams?.[teamId] || [];
  const idx = list.findIndex((a) => a.name === name || a.jpName === name);
  if (!t || idx === -1) return;
  const ath = list[idx];
  state.activeAthlete = { teamId, index: idx };

  $("athlete-modal-ribbon").style.background = tasukiBg(t.tasuki);
  const avatarBg = t.uniform?.tasukiBg || t.tasuki?.primary || "#334155";
  const avatarText = t.tasuki?.textOnColor || "#FFFFFF";
  const avatarHtml = ath.photo
    ? `<img class="ath-avatar-img" src="${escapeHtml(ath.photo)}" alt="${escapeHtml(ath.name)} 官方证件照" loading="eager" />`
    : `<div class="ath-monogram" style="background:${escapeHtml(avatarBg)};color:${escapeHtml(avatarText)}"><span class="ath-monogram-ch">${escapeHtml(monogramChar(ath))}</span><span class="ath-monogram-sub">${escapeHtml(t.shortName)}</span></div>`;

  const roleBadge = ath.role === "starter"
    ? `<span class="ath-badge ath-badge-role">正选 ${ath.leg}区</span>`
    : `<span class="ath-badge ath-badge-reserve">候补替补</span>`;
  const capBadge = ath.isCaptain ? `<span class="ath-badge ath-badge-cap">主将</span>` : "";
  const chgBadge = ath.isChange ? `<span class="ath-badge ath-badge-chg">当日变更</span>` : "";
  const gradeAge = [ath.grade, ath.age ? `${ath.age}岁` : ""].filter(Boolean).join(" · ");

  const pbHtml = `
    <div class="ath-pb-grid">
      ${renderAthletePbCard("5000m PB", ath.pb5k, 14 * 60, "13分台")}
      ${renderAthletePbCard("10000m PB", ath.pb10k, 28 * 60, "27分台")}
      ${renderAthletePbCard("半马 PB", ath.pbHalf, 61 * 60, "60分台")}
    </div>
  `;

  const bioHtml = ath.bio
    ? `<div class="ath-note-box"><span class="ath-note-label">手册看点</span>${escapeHtml(ath.bio)}</div>`
    : "";
  const commentHtml = ath.officialComment
    ? `<div class="ath-comment-box"><span class="ath-note-label">官网本人寄语（原文）</span>${escapeHtml(ath.officialComment)}</div>`
    : "";

  const metaItems = [];
  if (ath.univName) metaItems.push({ k: "所属大学", v: ath.univName, full: true });
  if (ath.highSchool) metaItems.push({ k: "出身高校", v: ath.highSchool });
  if (ath.faculty) metaItems.push({ k: "学部・学科", v: ath.faculty });
  if (ath.dob) metaItems.push({ k: "出生日期", v: ath.dob });
  if (ath.assoc) metaItems.push({ k: "登录陆协", v: ath.assoc });
  if (ath.nationality) metaItems.push({ k: "国籍", v: ath.nationality });
  const metaHtml = metaItems.length
    ? `<div class="ath-meta-grid">${metaItems.map((m) => `<div class="ath-meta-item ${m.full ? "full" : ""}"><div class="ath-meta-k">${escapeHtml(m.k)}</div><div class="ath-meta-v">${escapeHtml(m.v)}</div></div>`).join("")}</div>`
    : "";

  const hist = ath.hakoneHistory || [];
  const histHtml = hist.length
    ? `<h4 class="ath-section-title">箱根驿传过往战绩 <small>99–102回已核实</small></h4>
       <table class="ath-hist-table">
         <thead><tr><th>届数</th><th>区间</th><th>学年</th><th>区间名次</th><th>用时</th></tr></thead>
         <tbody>
           ${hist.map((h) => {
             const isWin = Number(h.rank) === 1;
             return `<tr>
               <td class="tnum">${escapeHtml(h.edition)}回</td>
               <td>${escapeHtml(h.leg)}区</td>
               <td>${escapeHtml(h.grade)}年</td>
               <td><span class="ath-hist-rank tnum ${isWin ? "is-winner" : ""}">第${escapeHtml(h.rank)}名</span>${h.note ? `<span class="ath-hist-note">${escapeHtml(h.note)}</span>` : ""}</td>
               <td class="tnum">${escapeHtml(h.time)}</td>
             </tr>`;
           }).join("")}
         </tbody>
       </table>`
    : "";

  const prevIdx = (idx - 1 + list.length) % list.length;
  const nextIdx = (idx + 1) % list.length;
  const extLinks = [];
  if (ath.officialUrl) extLinks.push(`<a class="ath-ext-link" href="${escapeHtml(ath.officialUrl)}" target="_blank" rel="noopener noreferrer">大学名鉴 ↗</a>`);
  if (ath.yomiuriUrl && ath.yomiuriUrl !== ath.officialUrl) extLinks.push(`<a class="ath-ext-link" href="${escapeHtml(ath.yomiuriUrl)}" target="_blank" rel="noopener noreferrer">读卖档案 ↗</a>`);

  body.innerHTML = `
    <div class="ath-head">
      <div class="ath-avatar-wrap">${avatarHtml}</div>
      <div class="ath-identity">
        <div class="ath-badges">
          <span class="ath-badge ath-badge-team" style="background:${escapeHtml(avatarBg)};color:${escapeHtml(avatarText)}">${escapeHtml(t.shortName)}</span>
          ${roleBadge}${capBadge}${chgBadge}
        </div>
        <h3 id="athlete-modal-name" class="ath-name">${escapeHtml(ath.name)}</h3>
        <div class="ath-name-jp">${escapeHtml(ath.jpNameSpaced || ath.jpName)}${ath.kana ? ` · ${escapeHtml(ath.kana)}` : ""}${ath.enName ? ` · ${escapeHtml(ath.enName)}` : ""}</div>
        <div class="ath-subline">${escapeHtml(gradeAge)}${ath.univName ? ` · ${escapeHtml(ath.univName)}` : ""}</div>
        <div class="ath-cheer-row">
          ${(() => {
            const targetId = `${teamId}::${ath.name}`;
            const cheered = hasCheeredToday("athlete", targetId);
            const curHeat = getAthleteHeat(targetId);
            return `<button type="button" id="ath-cheer-btn" class="ath-cheer-btn ${cheered ? "is-cheered" : ""}" data-ath-cheer-target="${escapeHtml(targetId)}" ${cheered ? "disabled" : ""}>${cheered ? `✓ 今日已打 Call（当前 ${curHeat} 热度）` : `🔥 为 TA 打 Call（当前 ${curHeat} 热度）`}</button>`;
          })()}
        </div>
      </div>
    </div>
    ${pbHtml}
    ${renderAthleteShoeBlock(ath.name)}
    ${bioHtml}
    ${commentHtml}
    ${metaHtml}
    ${histHtml}
    <div class="ath-footer">
      <div class="ath-pager">
        <button id="ath-prev-btn" class="ath-pager-btn" type="button" title="${escapeHtml(list[prevIdx].name)}">← 上一位</button>
        <button id="ath-next-btn" class="ath-pager-btn" type="button" title="${escapeHtml(list[nextIdx].name)}">下一位 →</button>
      </div>
      <div class="ath-ext-links">${extLinks.join("")}</div>
    </div>
    <p class="ath-source-caption">客观数据取自第103回官方登记表（hakone-ekiden.jp）${ath.photo ? (String(ath.photoSource || "").includes("yomiuri") ? "，头像取自读卖新闻103回官方名鉴" : "，头像取自大学陆上竞技部官网") : "，暂用校色徽章"}；同校 ${idx + 1}/${list.length}。</p>
  `;

  $("ath-prev-btn").addEventListener("click", () => openAthleteModal(teamId, list[prevIdx].name));
  $("ath-next-btn").addEventListener("click", () => openAthleteModal(teamId, list[nextIdx].name));
  $("ath-cheer-btn")?.addEventListener("click", async () => {
    const btn = $("ath-cheer-btn");
    if (!btn || btn.disabled) return;
    btn.disabled = true;
    const targetId = `${teamId}::${ath.name}`;
    triggerCheerMotoFx(btn, "athlete", targetId, teamId, ath.name);
    const res = await submitCheer("athlete", targetId, ath.name, teamId);
    const updatedHeat = getAthleteHeat(targetId);
    btn.classList.add("is-cheered");
    btn.textContent = res?.ok === false
      ? `已记录本地打 Call（稍后同步）`
      : `✓ 今日已打 Call（当前 ${updatedHeat} 热度）`;
  });

  backdrop.hidden = false;
  modal.hidden = false;
  body.scrollTop = 0;
}

function closeAthleteModal() {
  state.activeAthlete = null;
  if ($("athlete-modal-backdrop")) $("athlete-modal-backdrop").hidden = true;
  if ($("athlete-modal")) $("athlete-modal").hidden = true;
}

function wmoToCn(code) {
  const c = Number(code);
  if (c === 0) return "晴";
  if (c === 1 || c === 2) return "晴间多云";
  if (c === 3) return "阴 / 多云";
  if (c === 45 || c === 48) return "雾";
  if ([51, 53, 55, 61, 80].includes(c)) return "小雨";
  if ([63, 65, 81, 82].includes(c)) return "中到大雨";
  if ([71, 73, 75, 77, 85, 86].includes(c)) return "降雪";
  if ([95, 96, 99].includes(c)) return "雷阵雨";
  return "多云";
}

function renderWeatherCards(spots, liveMap = null, statusNote = "") {
  const grid = $("weather-grid");
  const noteEl = $("weather-status-note");
  if (!grid || !spots?.length) return;
  if (noteEl) noteEl.textContent = statusNote;
  grid.innerHTML = spots.map((s) => {
    const live = liveMap ? liveMap.get(s.id) : null;
    const out = live?.outbound || s.baseline.outbound;
    const inb = live?.inbound || s.baseline.inbound;
    const fmtTemp = (d) => `${Math.round(d.min)}°C – ${Math.round(d.max)}°C`;
    const windRow = (d) => (d.windMs != null ? `<span class="weather-wind tnum">阵风最大约 ${Number(d.windMs).toFixed(1)} m/s</span>` : "");
    return `
      <article class="weather-card">
        <div class="weather-card-head">
          <h3>${escapeHtml(s.name)}</h3>
          <span class="weather-legs">${escapeHtml(s.legs)}</span>
        </div>
        <div class="weather-days">
          <div class="weather-day-row">
            <span class="weather-day-label">1/2 往路</span>
            <span class="weather-cond">${escapeHtml(out.cond)}</span>
            <span class="weather-temp tnum">${fmtTemp(out)}</span>
            ${windRow(out)}
          </div>
          <div class="weather-day-row">
            <span class="weather-day-label">1/3 复路</span>
            <span class="weather-cond">${escapeHtml(inb.cond)}</span>
            <span class="weather-temp tnum">${fmtTemp(inb)}</span>
            ${windRow(inb)}
          </div>
        </div>
        <p class="weather-tip">${escapeHtml(s.tip)}</p>
      </article>
    `;
  }).join("");
}

async function fetchLiveWeather(weatherCfg) {
  const spots = weatherCfg?.spots || [];
  if (!spots.length) return;
  try {
    const results = await Promise.all(
      spots.map(async (s) => {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${s.lat}&longitude=${s.lon}&daily=weather_code,temperature_2m_max,temperature_2m_min,wind_speed_10m_max&wind_speed_unit=ms&timezone=Asia%2FTokyo&start_date=2027-01-02&end_date=2027-01-03`;
        const resp = await fetch(url);
        if (!resp.ok) throw new Error("weather fetch failed");
        const data = await resp.json();
        const times = data?.daily?.time || [];
        const iOut = times.indexOf("2027-01-02");
        const iIn = times.indexOf("2027-01-03");
        if (iOut === -1 || iIn === -1) throw new Error("dates unavailable");
        return [
          s.id,
          {
            outbound: {
              cond: wmoToCn(data.daily.weather_code[iOut]),
              min: data.daily.temperature_2m_min[iOut],
              max: data.daily.temperature_2m_max[iOut],
              windMs: data.daily.wind_speed_10m_max?.[iOut],
            },
            inbound: {
              cond: wmoToCn(data.daily.weather_code[iIn]),
              min: data.daily.temperature_2m_min[iIn],
              max: data.daily.temperature_2m_max[iIn],
              windMs: data.daily.wind_speed_10m_max?.[iIn],
            },
          },
        ];
      })
    );
    renderWeatherCards(spots, new Map(results), "已同步 Open-Meteo 实时预报（赛前随气象自动更新）");
  } catch {
    // 静默保留静态趋势预报，不向用户报错
  }
}

/* ========== 1/3 复路实战速查台 & 6张高清参考图 ========== */
const REFERENCE_SHEETS = [
  {
    id: "inbound-start-times",
    image: "./assets/sheets/inbound-start-times.webp?v=20270103b",
    badge: "复路出发",
    title: "复路出发时刻表（1/3）",
    sub: "时差出发 + 07:10 统一出发 · 中日双时区",
  },
  {
    id: "inbound-guide",
    image: "./assets/sheets/inbound-guide.webp?v=20270103b",
    badge: "观赛指南",
    title: "复路观赛时间表与赛道指南",
    sub: "6–10区预计通过时刻 + 种子权焦点",
  },
  {
    id: "inbound-entries",
    image: "./assets/sheets/inbound-entries.webp?v=20270103b",
    badge: "复路名单",
    title: "复路区间报名选手一览",
    sub: "6–10区初始名单 + 往路排序 + 区间纪录",
  },
  {
    id: "inbound-reserves",
    image: "./assets/sheets/inbound-reserves.webp?v=20270103b",
    badge: "替补弹药库",
    title: "复路替补选手一览",
    sub: "11–16号 · 灰底标注往路已出战人员",
  },
  {
    id: "outbound-matrix",
    image: "./assets/sheets/outbound-matrix.webp?v=20270103b",
    badge: "往路明细",
    title: "往路正式成绩明细（21校×5区）",
    sub: "每棒区间名次 / 单区用时 / 累计名次全景",
  },
  {
    id: "outbound-summary",
    image: "./assets/sheets/outbound-summary.webp?v=20270103b",
    badge: "往路总表",
    title: "往路正式成绩及区间赏总表",
    sub: "往路 1–20 位 + 学连 + 5大区间赏",
  },
];
const SHEET_CAPTION_HINT = "手机长按图片可直接保存或转发给跑友 · 来源：箱根驿传官网 / 关东学连中文整理（非官方中文版）";

let _inboundHubTab = "start";
let _inboundReservesOnlyAvail = false;

function openReferenceSheet(sheetId) {
  const hit = REFERENCE_SHEETS.find((s) => s.id === sheetId);
  if (!hit) return;
  openSnapModal({
    image: hit.image,
    title: hit.title,
    caption: `${hit.sub} · ${SHEET_CAPTION_HINT}`,
    alt: hit.title,
  });
}

function parseHmsToSec(str) {
  const m = String(str || "").trim().match(/^(\d+):(\d{2}):(\d{2})$/);
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}
function fmtClockFromSec(totalSec) {
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
function fmtGapFromSec(deltaSec) {
  if (!deltaSec || deltaSec <= 0) return "—";
  const m = Math.floor(deltaSec / 60);
  const s = deltaSec % 60;
  return `+${m}:${String(s).padStart(2, "0")}`;
}

function computeInboundStartRows() {
  const standings = Array.isArray(state.liveStatus?.standings) ? state.liveStatus.standings : [];
  if (!standings.length) return { rows: [], unifiedCount: 0, leaderTime: "" };
  const valid = standings
    .map((s) => ({ ...s, sec: parseHmsToSec(s.time) }))
    .filter((s) => s.sec !== null)
    .sort((a, b) => a.sec - b.sec || (Number(a.rank) || 99) - (Number(b.rank) || 99));
  if (!valid.length) return { rows: [], unifiedCount: 0, leaderTime: "" };
  const leaderSec = valid[0].sec;
  let unifiedCount = 0;
  let prevDelta = -1;
  let tiedRank = 0;
  const rows = valid.map((s, idx) => {
    const deltaSec = s.sec - leaderSec;
    if (deltaSec !== prevDelta) {
      tiedRank = idx + 1;
      prevDelta = deltaSec;
    }
    const unified = deltaSec > 600;
    if (unified) unifiedCount += 1;
    const isGuest = s.teamId === "kanto-gakusei";
    const cstSec = unified ? (7 * 3600 + 600) : (7 * 3600 + deltaSec);
    const jstSec = cstSec + 3600;
    const tm = state.teamMap.get(s.teamId);
    return {
      teamId: s.teamId,
      name: tm?.name || s.name || s.teamId,
      shortName: tm?.shortName || s.name || s.teamId,
      rank: Number(s.rank) || (idx + 1),
      tiedRank,
      orderLabel: unified ? "14*" : String(tiedRank),
      time: s.time,
      deltaSec,
      gapLabel: fmtGapFromSec(deltaSec),
      unified,
      isGuest,
      cst: fmtClockFromSec(cstSec),
      jst: fmtClockFromSec(jstSec),
    };
  });
  return { rows, unifiedCount, leaderTime: valid[0].time };
}

function renderInboundHub() {
  const sec = $("inbound-hub-section");
  if (!sec) return;
  const startInfo = computeInboundStartRows();
  const rows = startInfo.rows;
  const norm = (s) => String(s || "").replace(/[\s　]+/g, "");

  let bodyHtml = "";
  if (_inboundHubTab === "start") {
    let dividerInserted = false;
    const trs = rows.map((r) => {
      let divider = "";
      if (r.unified && !dividerInserted) {
        dividerInserted = true;
        divider = `<tr class="ih-unified-divider"><td colspan="5">⚡ 以下 ${startInfo.unifiedCount} 队往路落后超过 10 分钟，北京时间 07:10:00 统一出发（原落后时差不清零）</td></tr>`;
      }
      const isMine = state.myTeamId === r.teamId;
      const badgeCls = r.unified ? "is-unified" : (r.tiedRank <= 3 ? "is-top3" : "");
      return `${divider}
        <tr class="${isMine ? "is-my-team-row" : ""}">
          <td><span class="ih-order-badge tnum ${badgeCls}">${escapeHtml(r.orderLabel)}</span></td>
          <td><button class="team-inline" data-open-team="${escapeHtml(r.teamId)}" type="button"><span class="ih-name-full">${escapeHtml(r.name)}</span><span class="ih-name-short">${escapeHtml(r.shortName)}</span>${r.isGuest ? "（参）" : ""}${isMine ? " ★" : ""}</button></td>
          <td class="tnum">${escapeHtml(r.gapLabel)}</td>
          <td class="ih-start-cst tnum">${escapeHtml(r.cst)}</td>
          <td class="ih-start-jst tnum">${escapeHtml(r.jst)}</td>
        </tr>`;
    }).join("");
    bodyHtml = `
      <div class="ih-toolbar">
        <span class="ih-summary-note">早稻田北京时间 <strong>07:00:00</strong> 领跑出发 · 10 分钟内按实差出发，超出 10 分钟 <strong>07:10:00</strong> 一起起跑（${rows.length} 队）。</span>
        <button type="button" class="ih-sheet-link-btn" data-open-sheet="inbound-start-times">🖼️ 查看高清原图</button>
      </div>
      <div class="table-wrap">
        <table class="ih-start-table">
          <thead><tr><th>出发顺</th><th>大学名</th><th>往路落后</th><th>北京时间</th><th>日本时间</th></tr></thead>
          <tbody>${trs || `<tr><td colspan="5" style="text-align:center;color:var(--ink-muted)">往路正式成绩待加载</td></tr>`}</tbody>
        </table>
      </div>
      <div class="ih-rules-strip">
        <div class="ih-rule-mini"><strong>01 时差出发</strong>早稻田 07:00 出发，落后 10 分钟内各队按原时差出发。</div>
        <div class="ih-rule-mini"><strong>02 统一出发</strong>超 10 分钟的 7 所大学及关东学联 07:10 一起出发。</div>
        <div class="ih-rule-mini"><strong>03 累计计时</strong>统一出发不抹去往路差距，总成绩按往路+复路实际用时。</div>
        <div class="ih-rule-mini"><strong>04 提前接力</strong>各中继站如落后领先队超 20 分钟，下一棒提前出发。</div>
        <div class="ih-rule-mini"><strong>05 换人规则</strong>全赛最多 6 人、单日最多 4 人；复路 05:50 受理换人。</div>
      </div>`;
  } else if (_inboundHubTab === "timeline") {
    const seedRows = rows.filter((r) => !r.isGuest && r.rank >= 10 && r.rank <= 14);
    const seedCards = seedRows.map((r) => {
      const is10 = r.rank === 10;
      const baseSec = seedRows[0]?.sec || r.sec;
      const gapTo10 = is10 ? "基准（第10位）" : fmtGapFromSec(r.sec - baseSec);
      return `
        <button type="button" class="ih-seed-card ${is10 ? "is-seed10" : ""}" data-open-team="${escapeHtml(r.teamId)}">
          <div class="ih-seed-rank">${r.rank}位 ${escapeHtml(is10 ? "种子线" : "追击组")}</div>
          <div class="ih-seed-team">${escapeHtml(r.shortName)}</div>
          <div class="ih-seed-gap tnum">${escapeHtml(gapTo10)}</div>
          <div class="ih-seed-time tnum">${escapeHtml(r.time)}</div>
        </button>`;
    }).join("");
    bodyHtml = `
      <div class="ih-toolbar">
        <span class="ih-summary-note">以下时刻均为北京时间（CST），实际经过时间受风向、气温与配速影响。</span>
        <button type="button" class="ih-sheet-link-btn" data-open-sheet="inbound-guide">🖼️ 查看高清原图</button>
      </div>
      <div class="ih-kpis">
        <div class="ih-kpi-card"><div class="ih-kpi-time tnum">05:45</div><div class="ih-kpi-label">官方转播开始</div><div class="ih-kpi-sub">日本电视台 / TVer</div></div>
        <div class="ih-kpi-card"><div class="ih-kpi-time tnum">05:50</div><div class="ih-kpi-label">复路换人受理</div><div class="ih-kpi-sub">本站同步更新当日变更</div></div>
        <div class="ih-kpi-card is-accent"><div class="ih-kpi-time tnum">07:00</div><div class="ih-kpi-label">复路首队出发</div><div class="ih-kpi-sub">07:10 统一出发</div></div>
      </div>
      <h3 class="ih-seed-head">🎯 明日种子权焦点（往路正式成绩 · 前 10 名获下届种子权）</h3>
      <div class="ih-seed-strip">${seedCards}</div>
      <div class="ih-timeline">
        <div class="ih-tl-item">
          <div class="ih-tl-head"><span class="ih-tl-time tnum">07:00</span><span class="ih-tl-place">芦之湖 → 小田原</span><span class="ih-tl-km tnum">第6区 · 20.8 km</span></div>
          <div class="ih-tl-card"><strong>山地下坡：</strong>前 4 km 先上坡，随后急下坡；最后 3 km 考验配速与膝盖耐力。<div class="ih-tl-rec">区间纪录：野村昭梦（青山学院）56:47 / 2025</div></div>
        </div>
        <div class="ih-tl-item">
          <div class="ih-tl-head"><span class="ih-tl-time tnum">07:57</span><span class="ih-tl-place">小田原 → 平冢</span><span class="ih-tl-km tnum">第7区 · 21.3 km</span></div>
          <div class="ih-tl-card"><strong>温差与起伏：</strong>9 km 后小坡不断，山风与日照造成较大体感变化。<div class="ih-tl-rec">区间纪录：佐藤圭汰（驹泽）1:00:43 / 2025</div></div>
        </div>
        <div class="ih-tl-item">
          <div class="ih-tl-head"><span class="ih-tl-time tnum">09:00</span><span class="ih-tl-place">平冢 → 户冢</span><span class="ih-tl-km tnum">第8区 · 21.4 km</span></div>
          <div class="ih-tl-card"><strong>后程长上坡：</strong>湘南新道起伏约 9 km，气温上升使后程游行寺坂更艰难。<div class="ih-tl-rec">区间纪录：盐出翔太（青山学院）1:03:45 / 2026</div></div>
        </div>
        <div class="ih-tl-item">
          <div class="ih-tl-head"><span class="ih-tl-time tnum">10:04</span><span class="ih-tl-place">户冢 → 鹤见</span><span class="ih-tl-km tnum">第9区 · 23.1 km</span></div>
          <div class="ih-tl-card"><strong>大逆转 / 种子争夺：</strong>为争冠或种子权调整战术，鹤见中继所压线递带最为惊险。<div class="ih-tl-rec">区间纪录：中村唯翔（青山学院）1:07:15 / 2022</div></div>
        </div>
        <div class="ih-tl-item">
          <div class="ih-tl-head"><span class="ih-tl-time tnum">11:14</span><span class="ih-tl-place">鹤见 → 东京大手町</span><span class="ih-tl-km tnum">第10区 · 23.0 km</span></div>
          <div class="ih-tl-card"><strong>最后决战：</strong>经过日本桥回到大手町终点，留意冲线顺序与累计总排名差异。<div class="ih-tl-rec">区间纪录：佐藤圭汰（驹泽）1:07:31 / 2026</div></div>
        </div>
        <div class="ih-tl-item">
          <div class="ih-tl-head"><span class="ih-tl-time tnum">12:30 左右</span><span class="ih-tl-place">东京大手町终点</span><span class="ih-tl-km tnum">累计 109.6 km</span></div>
        </div>
      </div>`;
  } else if (_inboundHubTab === "reserves") {
    if (!state.athletes) {
      bodyHtml = `<div class="empty-state">正在加载 21 校 126 名替补数据…</div>`;
      ensureAthletesLoaded().then(() => renderInboundHub()).catch(() => {});
    } else {
      let totalRes = 0;
      let totalUsed = 0;
      const cards = rows.map((r) => {
        const list = (state.athletes.teams?.[r.teamId] || []).filter((a) => a.role === "reserve");
        const day1Names = new Set();
        for (const lg of ["1", "2", "3", "4", "5"]) {
          for (const lr of (state.liveStatus?.legResults?.[lg] || [])) {
            if (lr.teamId === r.teamId) day1Names.add(norm(lr.runner));
          }
          const e = state.entries?.teams?.[r.teamId]?.[lg];
          if (e?.runner) day1Names.add(norm(e.runner));
        }
        const day2ChangedMap = new Map();
        for (const lg of ["6", "7", "8", "9", "10"]) {
          const e = state.entries?.teams?.[r.teamId]?.[lg];
          if (e?.isChange && e.runner) day2ChangedMap.set(norm(e.runner), lg);
        }
        const mapped = list.map((a) => {
          const nmN = norm(a.name);
          const jpN = norm(a.jpName);
          const used = day1Names.has(nmN) || day1Names.has(jpN);
          const d2Leg = day2ChangedMap.get(nmN) || day2ChangedMap.get(jpN) || "";
          totalRes += 1;
          if (used) totalUsed += 1;
          return { ath: a, used, d2Leg };
        });
        const shown = _inboundReservesOnlyAvail ? mapped.filter((x) => !x.used) : mapped;
        const pills = shown.map(({ ath, used, d2Leg }) => `
          <button type="button" class="ih-res-pill ${used ? "is-used" : ""}" data-open-athlete-team="${escapeHtml(r.teamId)}" data-open-athlete-name="${escapeHtml(ath.name)}" title="${escapeHtml(`${ath.name}（${ath.grade || ""}${ath.pb10k ? ` · 万米 ${ath.pb10k}` : ""}）`)}">
            ${escapeHtml(ath.name)}${used ? `<small>已出战</small>` : (d2Leg ? `<small>${d2Leg}区换入</small>` : `<small>${escapeHtml(ath.grade || "")}</small>`)}
          </button>`).join("");
        const isMine = state.myTeamId === r.teamId;
        return `
          <div class="ih-reserve-card ${isMine ? "is-my-team" : ""}">
            <div class="ih-res-head">
              <button type="button" class="ih-res-team-btn" data-open-team="${escapeHtml(r.teamId)}"><span>${escapeHtml(r.orderLabel)}</span> ${escapeHtml(r.shortName)}${isMine ? " ★" : ""}</button>
              <span class="ih-res-meta tnum">${escapeHtml(r.cst)} · ${mapped.filter((x) => !x.used).length}人可换</span>
            </div>
            <div class="ih-res-pills">${pills || `<span class="ih-res-meta">无可换替补</span>`}</div>
          </div>`;
      }).join("");
      const totalAvail = totalRes - totalUsed;
      bodyHtml = `
        <div class="ih-reserves-toolbar">
          <span class="ih-summary-note">原始替补 <strong>${totalRes}</strong> 人 · 🟢 <strong>${totalAvail}</strong> 人复路可换 · ⚪ <strong>${totalUsed}</strong> 人往路已出战（点击选手看档案）</span>
          <div class="ih-filter-pills">
            <button type="button" class="ih-filter-btn ${!_inboundReservesOnlyAvail ? "is-active" : ""}" data-res-filter="all">全部 ${totalRes} 人</button>
            <button type="button" class="ih-filter-btn ${_inboundReservesOnlyAvail ? "is-active" : ""}" data-res-filter="avail">仅看复路可换 ${totalAvail} 人</button>
            <button type="button" class="ih-sheet-link-btn" data-open-sheet="inbound-reserves">🖼️ 高清原图</button>
          </div>
        </div>
        <div class="ih-reserves-grid">${cards}</div>`;
    }
  } else {
    bodyHtml = `
      <div class="ih-toolbar">
        <span class="ih-summary-note">${escapeHtml(SHEET_CAPTION_HINT)}</span>
      </div>
      <div class="ih-sheets-grid">
        ${REFERENCE_SHEETS.map((s) => `
          <button type="button" class="ih-sheet-card" data-open-sheet="${escapeHtml(s.id)}">
            <img class="ih-sheet-thumb" src="${escapeHtml(s.image)}" alt="${escapeHtml(s.title)}" loading="lazy" decoding="async" />
            <div class="ih-sheet-meta">
              <span class="ih-sheet-badge">${escapeHtml(s.badge)}</span>
              <div class="ih-sheet-title">${escapeHtml(s.title)}</div>
              <div class="ih-sheet-sub">${escapeHtml(s.sub)}</div>
            </div>
          </button>`).join("")}
      </div>`;
  }

  sec.innerHTML = `
    <div class="inbound-hub">
      <div class="ih-head">
        <div class="ih-head-copy">
          <span class="red-dot-label light"><span class="dot"></span>Inbound Day 2 · 2027-01-03</span>
          <h2>1/3 复路实战速查台 &amp; 参考图册</h2>
          <p>出发时刻、种子权焦灼区、替补弹药库与 6 张高清中文参考图表一站查阅</p>
        </div>
        <button type="button" class="btn btn-red btn-sm" data-open-sheet="inbound-start-times">查看复路时刻表原图</button>
      </div>
      <div class="ih-tabs" role="tablist" aria-label="复路速查台切换">
        <button type="button" class="ih-tab-btn ${_inboundHubTab === "start" ? "is-active" : ""}" data-ih-tab="start" role="tab" aria-selected="${_inboundHubTab === "start"}">⏱️ 出发时刻</button>
        <button type="button" class="ih-tab-btn ${_inboundHubTab === "timeline" ? "is-active" : ""}" data-ih-tab="timeline" role="tab" aria-selected="${_inboundHubTab === "timeline"}">🎯 种子权</button>
        <button type="button" class="ih-tab-btn ${_inboundHubTab === "reserves" ? "is-active" : ""}" data-ih-tab="reserves" role="tab" aria-selected="${_inboundHubTab === "reserves"}">🔄 替补库</button>
        <button type="button" class="ih-tab-btn ${_inboundHubTab === "sheets" ? "is-active" : ""}" data-ih-tab="sheets" role="tab" aria-selected="${_inboundHubTab === "sheets"}">📊 参考图(6)</button>
      </div>
      <div class="ih-body">${bodyHtml}</div>
    </div>`;

  sec.querySelectorAll("[data-ih-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      _inboundHubTab = btn.dataset.ihTab;
      renderInboundHub();
    });
  });
  sec.querySelectorAll("[data-res-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      _inboundReservesOnlyAvail = btn.dataset.resFilter === "avail";
      renderInboundHub();
    });
  });
  sec.querySelectorAll("[data-open-sheet]").forEach((btn) => {
    btn.addEventListener("click", () => openReferenceSheet(btn.dataset.openSheet));
  });
  sec.querySelectorAll("[data-open-team]").forEach((btn) => {
    btn.addEventListener("click", () => openTeamDrawer(btn.dataset.openTeam));
  });
  wireAthleteLinks(sec);
}

/* ========== 频道5：攻略与 .ics ========== */
function renderGuide() {
  renderInboundHub();
  const wg = state.course.watchGuide || {};
  if (wg.weather?.spots?.length) {
    renderWeatherCards(wg.weather.spots, null, wg.weather.sourceNote || "");
    fetchLiveWeather(wg.weather);
  }
  $("golden-slots-grid").innerHTML = (wg.goldenSlots || []).map((s) => `<article class="golden-card"><span class="golden-badge">${escapeHtml(s.badge)}</span><div class="golden-time tnum">${escapeHtml(s.timeCst)}</div><div class="golden-day">${escapeHtml(s.dayLabel)} · 北京时间</div><h4>${escapeHtml(s.title)}</h4><p>${escapeHtml(s.reason)}</p></article>`).join("");
  $("online-channels-list").innerHTML = (wg.onlineChannels || []).map((c) => `<div class="guide-item"><div class="guide-item-head"><strong>${escapeHtml(c.name)}</strong><span class="access-pill">${escapeHtml(c.access)}</span></div><p>${escapeHtml(c.desc)}</p></div>`).join("");
  $("onsite-tips-list").innerHTML = (wg.onsiteTips || []).map((t) => `<div class="guide-item"><div class="guide-item-head"><strong>${escapeHtml(t.title)}</strong></div><p>${escapeHtml(t.desc)}</p></div>`).join("");
  const rulesEl = $("rules-grid");
  if (rulesEl) {
    rulesEl.innerHTML = (wg.rules || []).map((r) => `<article class="rule-card"><span class="rule-tag ${String(r.tag).includes("103回") ? "rule-tag-new" : ""}">${escapeHtml(r.tag)}</span><h3>${escapeHtml(r.title)}</h3><p>${escapeHtml(r.desc)}</p></article>`).join("");
  }
  const routesEl = $("onsite-routes-list");
  if (routesEl) {
    routesEl.innerHTML = (wg.onsiteRoutes || []).map((r) => `<article class="onsite-route-card"><span class="onsite-route-tag">${escapeHtml(r.tag)}</span><h4>${escapeHtml(r.title)}</h4><p>${escapeHtml(r.desc)}</p></article>`).join("");
  }
  $("glossary-grid").innerHTML = state.course.glossary.map((g) => `<article class="glossary-card"><h3>${escapeHtml(g.term)}</h3><p>${escapeHtml(g.desc)}</p></article>`).join("");
}
function downloadIcs() {
  const evs = state.course.watchGuide?.calendarEvents || [];
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Hakone2027//zwtravel.lol//CN", "CALSCALE:GREGORIAN", "X-WR-CALNAME:2027箱根驿传观赛日历", "X-WR-TIMEZONE:Asia/Shanghai"];
  evs.forEach((ev, i) => lines.push("BEGIN:VEVENT", `UID:hakone103-${i}@zwtravel.lol`, "DTSTAMP:20261228T053000Z", `DTSTART;TZID=Asia/Shanghai:${ev.start}`, `DTEND;TZID=Asia/Shanghai:${ev.end}`, `SUMMARY:${ev.title}`, `DESCRIPTION:${ev.desc}`, "BEGIN:VALARM", "TRIGGER:-PT10M", "ACTION:DISPLAY", `DESCRIPTION:${ev.title}`, "END:VALARM", "END:VEVENT"));
  lines.push("END:VCALENDAR");
  const blob = new Blob([lines.join("\r\n") + "\r\n"], { type: "text/calendar;charset=utf-8" });
  const u = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = u; a.download = "hakone-ekiden-2027-cst.ics"; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(u);
}

/* ========== 站长校准面板 ========== */
function populateAdmin() {
  const opts = state.teams.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`).join("");
  ["admin-top1", "admin-top2", "admin-top3"].forEach((id) => ($(id).innerHTML = opts));
  $("admin-top1").value = "waseda"; $("admin-top2").value = "kokugakuin"; $("admin-top3").value = "aoyama";
  syncAdminLegs(); updateAdminPreview();
}
function syncAdminLegs() {
  $("admin-leg").innerHTML = dayLegs($("admin-day").value).map((l) => `<option value="${l.leg}">${escapeHtml(l.name)}（${escapeHtml(l.from)}→${escapeHtml(l.to)}）</option>`).join("");
  syncAdminCps();
}
function syncAdminCps() {
  const l = state.course.legs.find((x) => x.leg === Number($("admin-leg").value));
  if (!l) return;
  $("admin-checkpoint-select").innerHTML = l.landmarks.map((lm, i) => `<option value="${i}">${escapeHtml(lm.name)}（${lm.km} km）</option>`).join("");
  $("admin-km").value = String(l.landmarks[0].km); $("admin-time").value = l.landmarks[0].timeCst;
}
function buildAdminPayload() {
  const fd = new FormData($("admin-form"));
  const day = fd.get("day"), legNum = Number(fd.get("leg"));
  const leg = state.course.legs.find((l) => l.leg === legNum);
  const cp = leg?.landmarks[Number(fd.get("checkpointSelect") || 0)]?.name || `${leg?.name || ""}路段`;
  const tc = String(fd.get("timeCst") || "07:00").trim();
  const t1 = state.teamMap.get(fd.get("top1")), t2 = state.teamMap.get(fd.get("top2")), t3 = state.teamMap.get(fd.get("top3"));
  return {
    edition: 103, mode: String(fd.get("mode") || "live"), day, leg: legNum, checkpoint: cp,
    km: Number(fd.get("km") || 0), paceMinPerKm: legNum === 5 ? 3.4 : legNum === 6 ? 2.75 : 2.95,
    timestamp: `${dayMeta(day).date}T${tc.length === 5 ? tc : "07:00"}:00+08:00`, timeCst: tc,
    source: "manual_override", sourceLabel: "站长手动校准",
    topTeams: [
      { rank: 1, teamId: t1.id, name: t1.name, gap: "领跑" },
      { rank: 2, teamId: t2.id, name: t2.name, gap: String(fd.get("gap2") || "+0:18") },
      { rank: 3, teamId: t3.id, name: t3.name, gap: String(fd.get("gap3") || "+0:45") },
    ],
    note: String(fd.get("note") || `${t1.shortName}正经过${cp}附近。`).trim(),
  };
}
const updateAdminPreview = () => { $("admin-json-preview").textContent = JSON.stringify(buildAdminPayload(), null, 2); };

/* ========== 事件绑定 ========== */
function bindEvents() {
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-tab],[data-go-tab]");
    if (!btn) return;
    e.preventDefault();
    switchTab(btn.dataset.tab || btn.dataset.goTab);
  });
  $("my-team-header-btn").addEventListener("click", () => { if (state.myTeamId) openTeamDrawer(state.myTeamId); else { switchTab("overview"); setTimeout(() => $("quiz-section").scrollIntoView({ behavior: "smooth" }), 120); } });
  document.querySelectorAll(".pickup-row[data-open-team]").forEach((r) => r.addEventListener("click", () => openTeamDrawer(r.dataset.openTeam)));
  $("ntv-prev-btn").addEventListener("click", () => { $("ntv-tasuki-track").scrollLeft -= 320; });
  $("ntv-next-btn").addEventListener("click", () => { $("ntv-tasuki-track").scrollLeft += 320; });

  // 地图双引擎 & 镜头预设 / 底图 / 山势 / 坡度热力
  $("engine-3d-btn").addEventListener("click", () => setMapEngine("3d"));
  $("engine-svg-btn").addEventListener("click", () => setMapEngine("svg"));
  document.querySelectorAll(".cam-btn").forEach((b) => b.addEventListener("click", () => {
    const camKey = b.dataset.cam;
    if (camKey === "follow") {
      if (state.map3d?.ready) state.map3d.flyToPreset("follow");
      return;
    }
    document.querySelectorAll(".cam-btn").forEach((x) => {
      x.classList.remove("active");
      x.classList.remove("is-follow-active");
    });
    b.classList.add("active");
    if (state.map3d?.ready) state.map3d.flyToPreset(camKey);
  }));
  $("cam-style-toggle")?.addEventListener("click", () => {
    const sub = $("cam-row-sub");
    const btn = $("cam-style-toggle");
    if (!sub || !btn) return;
    const willOpen = sub.hidden;
    sub.hidden = !willOpen;
    btn.setAttribute("aria-expanded", String(willOpen));
    btn.textContent = willOpen ? "收起样式 ▴" : "样式设置 ▾";
  });
  $("live-refresh-btn")?.addEventListener("click", () => {
    state.userBrowsedLeg = false;
    pollLive(true);
  });
  $("ny-live-banner-btn")?.addEventListener("click", () => {
    const mode = $("ny-live-banner")?.dataset.mode || "finished";
    jumpToNewYearSection(mode === "live" ? "ny-map-section" : "ny-results-section");
  });
  $("ny-live-banner-map-btn")?.addEventListener("click", () => {
    jumpToNewYearSection("ny-map-section");
  });
  $("hakone-champ-banner-lb-btn")?.addEventListener("click", () => {
    switchTab("map");
    setTimeout(() => $("live-leaderboard")?.scrollIntoView({ behavior: "smooth", block: "start" }), 180);
  });
  $("hakone-champ-banner-rank-btn")?.addEventListener("click", () => {
    switchTab("rankings");
  });
  document.querySelectorAll("[data-go-ny-section]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      jumpToNewYearSection(btn.dataset.goNySection || "ny-results-section");
    });
  });
  document.querySelectorAll("[data-basemap]").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll("[data-basemap]").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    state.map3d?.setBasemap(b.dataset.basemap);
  }));
  document.querySelectorAll("[data-exag]").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll("[data-exag]").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    state.map3d?.setExaggeration(Number(b.dataset.exag));
  }));
  document.querySelectorAll("[data-route-color]").forEach((b) => b.addEventListener("click", () => {
    const mode = b.dataset.routeColor;
    document.querySelectorAll("[data-route-color]").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    state.map3d?.setRouteColorMode(mode);
    const legend = $("map3d-legend");
    if (legend) legend.hidden = mode !== "elevation";
  }));
  document.querySelectorAll(".station-node.clickable").forEach((n) => n.addEventListener("click", () => focusLandmarkNode(n.dataset.nodeKey)));
  document.querySelectorAll(".day-tab").forEach((b) => b.addEventListener("click", () => {
    state.day = b.dataset.day; state.activeLegNum = state.day === "outbound" ? 1 : 6; state.userBrowsedLeg = true; state.focusedNodeKey = null; state.simMinutes = 0; state.replayElapsedSec = 0; $("sim-slider").value = "0";
    syncDayTabs(); syncReplayBounds(); if (state.map3d?.ready) state.map3d.updateActiveLegStyle(state.day, state.activeLegNum); renderMapSvgBadges(); renderLegPillsAndDetail(); state._lastTickerDomMs = 0; updateRunnersAndTicker({ fast: false });
  }));
  $("mode-live-btn").addEventListener("click", () => { state.userBrowsedLeg = false; setViewMode("live", true); });
  $("mode-sim-btn").addEventListener("click", () => setViewMode("sim", true));
  $("mode-replay-btn")?.addEventListener("click", () => setViewMode("replay", true));
  $("sim-tools-toggle")?.addEventListener("click", () => {
    const drawer = $("sim-tools-drawer");
    const btn = $("sim-tools-toggle");
    if (!drawer || !btn) return;
    const willOpen = drawer.hidden;
    drawer.hidden = !willOpen;
    btn.setAttribute("aria-expanded", String(willOpen));
    btn.textContent = willOpen ? "收起演练 ▴" : "演练 / 回放 ▾";
  });
  $("live-lb-expand-btn")?.addEventListener("click", () => {
    state.liveLbExpanded = !state.liveLbExpanded;
    state._lastTickerDomMs = 0;
    updateRunnersAndTicker({ fast: false });
  });
  document.querySelectorAll(".speed-btn").forEach((b) => b.addEventListener("click", () => {
    state.replaySpeed = Number(b.dataset.speed) || 1;
    document.querySelectorAll(".speed-btn").forEach((x) => x.classList.toggle("active", x === b));
  }));
  $("play-sim-btn").addEventListener("click", toggleSim);
  $("sim-slider").addEventListener("input", () => {
    stopSim();
    if (state.viewMode === "replay" && state.replay2026) {
      state.replayElapsedSec = Math.max(0, Math.min(replayMaxSecForDay(state.day), Number($("sim-slider").value) * 60));
      const snap = computeReplay2026Snapshot(state.day, state.replayElapsedSec);
      const l = legByKm(state.day, snap[0]?.km || 0);
      if (l.leg !== state.activeLegNum) { state.activeLegNum = l.leg; if (state.map3d?.ready) state.map3d.updateActiveLegStyle(state.day, l.leg); renderMapSvgBadges(); renderLegPillsAndDetail(); }
      state._lastTickerDomMs = 0;
      updateRunnersAndTicker({ fast: false });
      return;
    }
    setViewMode("sim", true); state.simMinutes = Number($("sim-slider").value);
    const l = legByKm(state.day, kmFromMin(state.day, state.simMinutes));
    if (l.leg !== state.activeLegNum) { state.activeLegNum = l.leg; if (state.map3d?.ready) state.map3d.updateActiveLegStyle(state.day, l.leg); renderMapSvgBadges(); renderLegPillsAndDetail(); }
    state._lastTickerDomMs = 0;
    updateRunnersAndTicker({ fast: false });
  });

  // 走势
  document.querySelectorAll(".rank-ed-tab").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll(".rank-ed-tab").forEach((x) => x.classList.remove("active")); b.classList.add("active");
    state.rankEdition = b.dataset.edition; state.rankRevealCount = curRankData().nodes?.length || 10; renderRankingsTeamChips(); renderRankingsChart();
  }));
  $("switch-to-102-btn").addEventListener("click", () => { document.querySelectorAll(".rank-ed-tab").forEach((x) => x.classList.toggle("active", x.dataset.edition === "102")); state.rankEdition = "102"; state.rankRevealCount = curRankData().nodes?.length || 10; renderRankingsTeamChips(); renderRankingsChart(); });
  $("replay-rankings-btn").addEventListener("click", replayRankings);
  $("clear-rank-focus-btn").addEventListener("click", () => { state.rankFocusTeamId = null; renderRankingsTeamChips(); renderRankingsChart(); });
  $("rankings-open-matrix-sheet-btn")?.addEventListener("click", () => openReferenceSheet("outbound-matrix"));
  $("matrix-open-sheet-btn")?.addEventListener("click", () => openReferenceSheet(state.matrixDay === "inbound" ? "inbound-entries" : "outbound-matrix"));

  // 21校 & 矩阵
  document.querySelectorAll(".teams-view-tab").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll(".teams-view-tab").forEach((x) => x.classList.remove("active")); b.classList.add("active");
    state.teamsView = b.dataset.teamsView;
    $("teams-wall-view").hidden = state.teamsView !== "wall";
    $("teams-matrix-view").hidden = state.teamsView !== "matrix";
    if (state.teamsView === "matrix") renderMatrix();
  }));
  document.querySelectorAll("[data-matrix-day]").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll("[data-matrix-day]").forEach((x) => x.classList.remove("active")); b.classList.add("active"); state.matrixDay = b.dataset.matrixDay; renderMatrix();
  }));
  document.querySelectorAll(".filter-group .chip-btn").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll(".filter-group .chip-btn").forEach((x) => x.classList.remove("active")); b.classList.add("active"); state.filterGroup = b.dataset.filter; renderTeams(); renderMatrix();
  }));
  $("team-search").addEventListener("input", () => { state.searchQuery = $("team-search").value; renderTeams(); renderMatrix(); });

  // 抽屉 & 选手弹窗 & 日历 & 截图 & 添加到桌面
  $("close-drawer-btn").addEventListener("click", closeTeamDrawer);
  $("team-drawer-backdrop").addEventListener("click", closeTeamDrawer);
  $("athlete-modal-close")?.addEventListener("click", closeAthleteModal);
  $("athlete-modal-backdrop")?.addEventListener("click", closeAthleteModal);
  $("snap-modal-close")?.addEventListener("click", closeSnapModal);
  $("snap-modal-backdrop")?.addEventListener("click", closeSnapModal);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if ($("snap-modal") && !$("snap-modal").hidden) { closeSnapModal(); return; }
      if ($("athlete-modal") && !$("athlete-modal").hidden) { closeAthleteModal(); return; }
      if (!$("team-drawer").hidden) closeTeamDrawer();
      if (!$("a2hs-modal").hidden) closeA2hsModal();
      if ($("group-qr-modal") && !$("group-qr-modal").hidden) closeGroupQrModal();
      if ($("tip-modal") && !$("tip-modal").hidden) closeTipModal();
      if ($("social-qr-modal") && !$("social-qr-modal").hidden) closeSocialQrModal();
      if ($("team-poster-modal") && !$("team-poster-modal").hidden) closeTeamPosterModal();
    }
  });
  $("download-ics-btn").addEventListener("click", downloadIcs);
  setupA2hs();
  setupGroupQrModal();
  setupTipModal();
  setupSocialQrModal();
  setupTeamPosterModal();
  setupNewYearGreeting();
  document.querySelectorAll("[data-copy-handle]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const handle = btn.dataset.copyHandle || "Zev带你看比赛";
      const platform = btn.dataset.platform || "小红书 / 抖音";
      const toast = $("creator-copy-toast");
      let copied = false;
      try {
        await navigator.clipboard.writeText(handle);
        copied = true;
      } catch {
        copied = false;
      }
      if (toast) {
        toast.textContent = copied
          ? `已复制「${handle}」，打开${platform}搜索即可关注`
          : `请打开${platform}搜索「${handle}」关注`;
      }
      if (btn.id === "qr-copy-handle-btn") {
        const origLabel = btn.dataset.origLabel || btn.textContent;
        btn.dataset.origLabel = origLabel;
        btn.textContent = copied ? "已复制 ✓" : `请搜索：${handle}`;
        btn.classList.toggle("is-copied", copied);
        clearTimeout(btn._copyResetTimer);
        btn._copyResetTimer = setTimeout(() => {
          btn.textContent = origLabel;
          btn.classList.remove("is-copied");
        }, 1800);
      }
    });
  });
  const togglePoster = (f) => { state.posterMode = typeof f === "boolean" ? f : !state.posterMode; document.body.classList.toggle("poster-mode", state.posterMode); $("toggle-poster-btn")?.setAttribute("aria-pressed", String(state.posterMode)); };
  $("toggle-poster-btn")?.addEventListener("click", () => togglePoster());
  $("exit-poster-btn")?.addEventListener("click", () => togglePoster(false));

  // 站长校准（仅 ?admin=1 可见）
  $("close-admin-btn").addEventListener("click", () => { $("admin-panel").hidden = true; });
  $("admin-day").addEventListener("change", () => { syncAdminLegs(); updateAdminPreview(); });
  $("admin-leg").addEventListener("change", () => { syncAdminCps(); updateAdminPreview(); });
  $("admin-checkpoint-select").addEventListener("change", () => { const l = state.course.legs.find((x) => x.leg === Number($("admin-leg").value)); const lm = l?.landmarks[Number($("admin-checkpoint-select").value)]; if (lm) { $("admin-km").value = String(lm.km); $("admin-time").value = lm.timeCst; } updateAdminPreview(); });
  $("admin-form").addEventListener("input", updateAdminPreview);
  $("admin-form").addEventListener("submit", (e) => { e.preventDefault(); state.liveStatus = buildAdminPayload(); state.day = state.liveStatus.day; state.activeLegNum = state.liveStatus.leg; syncDayTabs(); switchTab("map"); setViewMode("live"); $("admin-feedback").textContent = "已预览！"; });
  $("copy-json-btn").addEventListener("click", async () => { try { await navigator.clipboard.writeText($("admin-json-preview").textContent); $("admin-feedback").textContent = "已复制"; } catch { $("admin-feedback").textContent = "请手动复制"; } });
  $("download-json-btn").addEventListener("click", () => { const blob = new Blob([$("admin-json-preview").textContent + "\n"], { type: "application/json" }); const u = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = u; a.download = "live-status.json"; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(u); });
}

function openGroupQrModal() {
  if (!$("group-qr-backdrop") || !$("group-qr-modal")) return;
  $("group-qr-backdrop").hidden = false;
  $("group-qr-modal").hidden = false;
}
function closeGroupQrModal() {
  if (!$("group-qr-backdrop") || !$("group-qr-modal")) return;
  $("group-qr-backdrop").hidden = true;
  $("group-qr-modal").hidden = true;
}
function setupGroupQrModal() {
  $("open-group-qr-btn")?.addEventListener("click", openGroupQrModal);
  $("group-qr-close")?.addEventListener("click", closeGroupQrModal);
  $("group-qr-backdrop")?.addEventListener("click", closeGroupQrModal);
}

function setTipChannel(channel) {
  const isAlipay = channel === "alipay";
  const img = $("tip-qr-img");
  const hint = $("tip-qr-hint");
  if (img) {
    img.src = isAlipay ? "./assets/tip-alipay.jpg?v=20270101l" : "./assets/tip-wechat.jpg?v=20270101l";
    img.alt = isAlipay ? "支付宝收款码" : "微信收款码";
    img.width = isAlipay ? 560 : 420;
    img.height = isAlipay ? 560 : 420;
  }
  if (hint) {
    hint.textContent = isAlipay
      ? "点下方按钮一键拉起 · 电脑端扫码"
      : "微信内长按识别 · 外部浏览器建议切支付宝直达";
  }
  const directBtn = $("tip-alipay-direct-btn");
  if (directBtn) {
    directBtn.hidden = false;
  }
  document.querySelectorAll("[data-tip-channel]").forEach((btn) => {
    const active = btn.dataset.tipChannel === (isAlipay ? "alipay" : "wechat");
    btn.classList.toggle("active", active);
    btn.classList.toggle("is-wechat", active && !isAlipay);
    btn.classList.toggle("is-alipay", active && isAlipay);
    btn.setAttribute("aria-selected", String(active));
  });
}
function openTipModal() {
  if (!$("tip-modal-backdrop") || !$("tip-modal")) return;
  const inWeChat = /MicroMessenger/i.test(navigator.userAgent || "");
  setTipChannel(inWeChat ? "wechat" : "alipay");
  $("tip-modal-backdrop").hidden = false;
  $("tip-modal").hidden = false;
}
function closeTipModal() {
  if (!$("tip-modal-backdrop") || !$("tip-modal")) return;
  $("tip-modal-backdrop").hidden = true;
  $("tip-modal").hidden = true;
}
function setupTipModal() {
  $("open-tip-modal-btn")?.addEventListener("click", openTipModal);
  document.addEventListener("click", (e) => {
    const trigger = e.target.closest("[data-open-tip]");
    if (trigger) {
      e.preventDefault();
      openTipModal();
    }
  });
  $("tip-modal-close")?.addEventListener("click", closeTipModal);
  $("tip-modal-backdrop")?.addEventListener("click", closeTipModal);
  $("tip-open-group-btn")?.addEventListener("click", () => {
    closeTipModal();
    openGroupQrModal();
  });
  document.querySelectorAll("[data-tip-channel]").forEach((btn) => {
    btn.addEventListener("click", () => setTipChannel(btn.dataset.tipChannel));
  });
}

function setSocialChannel(channel) {
  const isDouyin = channel === "douyin";
  const img = $("social-qr-img");
  const hint = $("social-qr-hint");
  const copyBtn = $("social-copy-btn");
  if (img) {
    img.src = isDouyin ? "./assets/social-douyin-qr.jpg?v=20270101l" : "./assets/social-xhs-qr.jpg?v=20270101l";
    img.alt = isDouyin ? "抖音主页二维码" : "小红书主页二维码";
    img.width = isDouyin ? 580 : 600;
    img.height = isDouyin ? 866 : 819;
  }
  if (hint) {
    hint.textContent = isDouyin
      ? "抖音号：348538888 · 保存图片后打开抖音搜索页扫一扫"
      : "小红书号：2651734028 · 截图保存后打开小红书扫一扫";
  }
  if (copyBtn) {
    copyBtn.setAttribute("data-platform", isDouyin ? "抖音" : "小红书");
  }
  document.querySelectorAll("[data-social-channel]").forEach((btn) => {
    const active = btn.dataset.socialChannel === (isDouyin ? "douyin" : "xhs");
    btn.classList.toggle("active", active);
    btn.classList.toggle("is-xhs", active && !isDouyin);
    btn.classList.toggle("is-douyin", active && isDouyin);
    btn.setAttribute("aria-selected", String(active));
  });
}
function openSocialQrModal(channel = "xhs") {
  if (!$("social-qr-backdrop") || !$("social-qr-modal")) return;
  setSocialChannel(channel);
  $("social-qr-backdrop").hidden = false;
  $("social-qr-modal").hidden = false;
}
function closeSocialQrModal() {
  if (!$("social-qr-backdrop") || !$("social-qr-modal")) return;
  $("social-qr-backdrop").hidden = true;
  $("social-qr-modal").hidden = true;
}
function setupSocialQrModal() {
  document.querySelectorAll("[data-open-social]").forEach((btn) => {
    btn.addEventListener("click", () => openSocialQrModal(btn.dataset.openSocial));
  });
  $("social-qr-close")?.addEventListener("click", closeSocialQrModal);
  $("social-qr-backdrop")?.addEventListener("click", closeSocialQrModal);
  document.querySelectorAll("[data-social-channel]").forEach((btn) => {
    btn.addEventListener("click", () => setSocialChannel(btn.dataset.socialChannel));
  });
}

function openA2hsModal() {
  $("a2hs-modal-backdrop").hidden = false;
  $("a2hs-modal").hidden = false;
}
function closeA2hsModal() {
  $("a2hs-modal-backdrop").hidden = true;
  $("a2hs-modal").hidden = true;
}
function setupA2hs() {
  const banner = $("a2hs-banner");
  const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  const dismissed = localStorage.getItem(A2HS_DISMISSED_KEY) === "1";
  if (isStandalone || dismissed) {
    banner.hidden = true;
  }

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    const openBtn = $("a2hs-open-btn");
    if (openBtn) openBtn.textContent = "一键放到桌面";
  });

  const handleInstallOrGuide = async () => {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      if (choice.outcome === "accepted") {
        banner.hidden = true;
        localStorage.setItem(A2HS_DISMISSED_KEY, "1");
      }
      return;
    }
    openA2hsModal();
  };

  $("a2hs-open-btn").addEventListener("click", handleInstallOrGuide);
  $("guide-a2hs-btn").addEventListener("click", handleInstallOrGuide);
  $("a2hs-dismiss-btn").addEventListener("click", () => {
    banner.hidden = true;
    localStorage.setItem(A2HS_DISMISSED_KEY, "1");
  });
  $("a2hs-modal-close").addEventListener("click", closeA2hsModal);
  $("a2hs-modal-backdrop").addEventListener("click", closeA2hsModal);
}

let _confettiActive = false;
function launchNewYearConfetti(durationMs = 2600) {
  if (_confettiActive || document.getElementById("ny-confetti-canvas")) return;
  _confettiActive = true;
  const canvas = document.createElement("canvas");
  canvas.id = "ny-confetti-canvas";
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9999;";
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  if (!ctx) { canvas.remove(); _confettiActive = false; return; }

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let w = window.innerWidth;
  let h = window.innerHeight;
  const resize = () => {
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();

  const colors = ["#D70016", "#F59E0B", "#FDE68A", "#FFF7ED", "#DC2626"];
  const pieces = Array.from({ length: 42 }, () => ({
    x: Math.random() * w,
    y: -16 - Math.random() * Math.min(180, h * 0.25),
    vx: (Math.random() - 0.5) * 90,
    vy: 140 + Math.random() * 190,
    size: 5 + Math.random() * 6,
    ratio: 0.45 + Math.random() * 0.35,
    angle: Math.random() * Math.PI * 2,
    spin: (Math.random() - 0.5) * 7,
    color: colors[Math.floor(Math.random() * colors.length)],
  }));

  const startTs = performance.now();
  let lastTs = startTs;
  const fadeMs = 650;
  const tick = (now) => {
    const elapsed = now - startTs;
    if (elapsed >= durationMs) {
      canvas.remove();
      _confettiActive = false;
      return;
    }
    const dt = Math.min(0.05, Math.max(0.008, (now - lastTs) / 1000));
    lastTs = now;
    const alpha = elapsed > durationMs - fadeMs ? Math.max(0, (durationMs - elapsed) / fadeMs) : 1;
    ctx.clearRect(0, 0, w, h);
    ctx.globalAlpha = alpha * 0.92;
    for (const p of pieces) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 65 * dt;
      p.vx *= 0.992;
      p.angle += p.spin * dt;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -(p.size * p.ratio) / 2, p.size, p.size * p.ratio);
      ctx.restore();
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function setupNewYearGreeting() {
  const bar = $("ny-greet-bar");
  const closeBtn = $("ny-greet-close");
  if (!bar) return;

  const force = new URLSearchParams(window.location.search).get("ny") === "1";
  const nowMs = Date.now();
  const winStart = Date.parse("2026-12-31T22:00:00+08:00");
  const winEnd = Date.parse("2027-01-03T23:59:59+08:00");
  if (!force && (nowMs < winStart || nowMs > winEnd)) return;
  if (!force && localStorage.getItem(NY_GREET_DISMISSED_KEY) === "1") return;

  bar.hidden = false;
  closeBtn?.addEventListener("click", () => {
    bar.hidden = true;
    localStorage.setItem(NY_GREET_DISMISSED_KEY, "1");
  });

  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  const seen = localStorage.getItem(NY_CONFETTI_SEEN_KEY) === "1";
  if (!reduceMotion && (force || !seen)) {
    if (!force) localStorage.setItem(NY_CONFETTI_SEEN_KEY, "1");
    requestAnimationFrame(() => launchNewYearConfetti(2600));
  }
}

function jumpToNewYearSection(sectionId = "ny-results-section") {
  switchTab("newyear");
  let attempts = 0;
  const maxAttempts = 40;
  const tryScroll = () => {
    const target = document.getElementById(sectionId);
    if (target && !target.hidden) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (++attempts < maxAttempts) {
      setTimeout(tryScroll, 80);
    } else {
      document.getElementById("ny-map-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };
  setTimeout(tryScroll, 80);
}

async function checkNewYearLiveBanner() {
  const banner = $("ny-live-banner");
  const tagEl = $("ny-live-banner-tag") || banner?.querySelector(".ny-live-tag");
  const textEl = $("ny-live-banner-text");
  const btn = $("ny-live-banner-btn");
  const mapBtn = $("ny-live-banner-map-btn");
  if (!banner || !textEl) return;
  if (
    Date.now() >= Date.parse("2027-01-02T06:00:00+08:00")
    || state.liveStatus?.mode === "live"
    || Boolean(detectHakoneAutoGunWindow())
  ) {
    banner.hidden = true;
    return;
  }
  try {
    const r = await fetch(`./data/newyear-live.json?t=${Date.now()}`, { cache: "no-store" });
    if (!r.ok) return;
    const ny = await r.json();
    const nowMs = Date.now();
    const inNyWindow = nowMs >= Date.parse("2027-01-01T08:15:00+08:00") && nowMs <= Date.parse("2027-01-01T13:30:00+08:00");
    if (ny?.mode === "finished") {
      const lead = ny.topTeams?.[0]?.name || ny.standings?.[0]?.name || "GMO互联网集团";
      const time = ny.standings?.[0]?.time || "4:47:24";
      banner.classList.add("is-finished");
      banner.dataset.mode = "finished";
      if (tagEl) tagEl.textContent = "已完赛";
      textEl.textContent = `第 71 回新年驿传已完赛 · 冠军：${lead}（${time}）`;
      if (btn) btn.textContent = "查看完赛成绩 →";
      if (mapBtn) mapBtn.hidden = false;
      banner.hidden = false;
    } else if (ny?.mode === "live" || (inNyWindow && ny?.mode === "pre_race")) {
      const isLive = ny?.mode === "live";
      const lead = isLive ? (ny.topTeams?.[0]?.name || "") : "";
      const parts = [
        `第 71 回新年驿传正在进行`,
        isLive && ny.leg ? `${ny.leg}区` : "",
        isLive && ny.km != null ? `${Number(ny.km).toFixed(1)} km` : "",
        lead ? `领跑：${lead}` : "",
      ].filter(Boolean);
      banner.classList.remove("is-finished");
      banner.dataset.mode = "live";
      if (tagEl) tagEl.textContent = "元旦直播中";
      textEl.textContent = parts.join(" · ");
      if (btn) btn.textContent = "直达群马实时大地图 →";
      if (mapBtn) mapBtn.hidden = true;
      banner.hidden = false;
    } else {
      banner.hidden = true;
    }
  } catch { /* ignore */ }
}

function renderHakoneChampionUI() {
  const ch = state.liveStatus?.champion;
  const banner = $("hakone-champ-banner");
  const heroWrap = $("hakone-champ-hero");
  const liveCard = $("live-champ-card");
  if (!ch || !ch.name) {
    if (banner) banner.hidden = true;
    if (heroWrap) { heroWrap.hidden = true; heroWrap.innerHTML = ""; }
    if (liveCard) { liveCard.hidden = true; liveCard.innerHTML = ""; }
    return;
  }
  const title = ch.title || (ch.phase === "inbound" ? "总冠军" : "往路冠军");
  const isInboundChamp = ch.phase === "inbound";
  const kicker = isInboundChamp ? "OVERALL CHAMPION · 第103回综合" : "OUTBOUND CHAMPION · 第103回往路";
  const confirmed = Number(ch.confirmedCount || 0);
  const total = Number(ch.totalTeams || 21);
  const statusText = confirmed >= total ? `全 ${total} 校官方终局确认` : `官方完赛确认中（${confirmed}/${total} 校）`;
  const subParts = [];
  if (ch.runner) subParts.push(`${ch.legNum || (isInboundChamp ? 10 : 5)}区终棒：${ch.runner}${ch.legTime ? `（${ch.legTime}）` : ""}`);
  if (ch.runnerUpShort) subParts.push(`亚军 ${ch.runnerUpShort}${ch.margin ? ` ${ch.margin}` : ""}`);
  if (ch.thirdShort) subParts.push(`季军 ${ch.thirdShort}${ch.thirdGap ? ` ${ch.thirdGap}` : ""}`);
  const retentionLine = isInboundChamp
    ? "进群免费领：21 校 × 10 区完整复盘成绩表 + 全场跑鞋上脚统计"
    : "往路已决出 · 进群免费领完整成绩表，明早 07:00 一起看复路决战";
  const retiredText = Array.isArray(ch.retiredTeams) && ch.retiredTeams.length
    ? `注：${ch.retiredTeams.join("、")} ${ch.legNum || (isInboundChamp ? 10 : 5)}区中途弃权`
    : "";

  if (banner) {
    banner.hidden = false;
    const tagEl = $("hakone-champ-banner-tag");
    const textEl = $("hakone-champ-banner-text");
    if (tagEl) tagEl.textContent = `🏆 ${title}`;
    if (textEl) {
      const bParts = [`${ch.name}${ch.time ? `（${ch.time}）` : ""}`];
      if (ch.runnerUpShort && ch.margin) bParts.push(`领先 ${ch.runnerUpShort} ${ch.margin.replace(/^\+/, "")}`);
      textEl.textContent = bParts.join(" · ");
    }
  }

  const stat1Label = ch.phase === "inbound" ? "总成绩" : "往路成绩";
  const stat2Label = ch.runnerUpShort ? `领先 ${ch.runnerUpShort}` : "亚军差距";
  const stat2Val = ch.margin || "—";
  const stat3Label = `${ch.legNum || (ch.phase === "inbound" ? 10 : 5)}区 ${ch.runner || "终棒"}`;
  const stat3Val = ch.legTime || "—";
  const buildCardHtml = (withActions) => `
    <div class="hakone-champ-main">
      <div class="hakone-champ-kicker-row">
        <span class="hakone-champ-kicker">${escapeHtml(kicker)}</span>
        <span class="hakone-champ-status-pill">${escapeHtml(statusText)}</span>
      </div>
      <div class="hakone-champ-title">🏆 ${escapeHtml(title)}：${escapeHtml(ch.name)}</div>
      <div class="hakone-champ-sub">${escapeHtml(subParts.join(" · "))}</div>
      <div class="hakone-champ-note">${escapeHtml(retentionLine)}</div>
      ${retiredText ? `<div class="hakone-champ-note">${escapeHtml(retiredText)}</div>` : ""}
      ${withActions ? `
        <div class="hakone-champ-actions">
          <button type="button" class="hakone-champ-btn" data-champ-go-lb>${isInboundChamp ? "查看终局排名 →" : "查看完整排名 →"}</button>
          ${!isInboundChamp ? `<button type="button" class="hakone-champ-btn is-ghost" data-champ-go-inbound>⏱️ 明日复路出发时刻表</button>` : ""}
          <button type="button" class="hakone-champ-btn is-ghost" data-open-team-poster="${escapeHtml(state.myTeamId || ch.teamId || "waseda")}">📸 ${isInboundChamp ? "主队终局卡" : "主队成绩卡"}</button>
          <button type="button" class="hakone-champ-btn is-ghost" data-champ-open-group>${isInboundChamp ? "进群领完整资料" : "进群领完整成绩表"}</button>
        </div>` : `
        <div class="hakone-champ-actions">
          <button type="button" class="hakone-champ-btn is-ghost" data-open-team-poster="${escapeHtml(state.myTeamId || ch.teamId || "waseda")}">📸 生成主队战报卡</button>
        </div>`}
    </div>
    <div class="hakone-champ-stats">
      <div class="hakone-champ-stat"><small>${escapeHtml(stat1Label)}</small><strong>${escapeHtml(ch.time || "—")}</strong></div>
      <div class="hakone-champ-stat"><small>${escapeHtml(stat2Label)}</small><strong>${escapeHtml(stat2Val)}</strong></div>
      <div class="hakone-champ-stat"><small>${escapeHtml(stat3Label)}</small><strong>${escapeHtml(stat3Val)}</strong></div>
    </div>
  `;

  if (heroWrap) {
    heroWrap.hidden = false;
    heroWrap.innerHTML = `<div class="hakone-champ-strip">${buildCardHtml(true)}</div>`;
    heroWrap.querySelector("[data-champ-go-lb]")?.addEventListener("click", () => {
      switchTab("map");
      setTimeout(() => $("live-leaderboard")?.scrollIntoView({ behavior: "smooth", block: "start" }), 180);
    });
    heroWrap.querySelector("[data-champ-go-inbound]")?.addEventListener("click", () => {
      _inboundHubTab = "start";
      switchTab("guide");
      renderInboundHub();
      setTimeout(() => $("inbound-hub-section")?.scrollIntoView({ behavior: "smooth", block: "start" }), 160);
    });
    heroWrap.querySelector("[data-open-team-poster]")?.addEventListener("click", (e) => openTeamPosterModal(e.currentTarget.dataset.openTeamPoster));
    heroWrap.querySelector("[data-champ-open-group]")?.addEventListener("click", () => openGroupQrModal());
  }
  if (liveCard) {
    const hideForInboundLive = state.liveStatus?.mode === "live" && state.liveStatus?.day === "inbound" && ch.phase === "outbound";
    if (hideForInboundLive) {
      liveCard.hidden = true;
      liveCard.innerHTML = "";
    } else {
      liveCard.hidden = false;
      liveCard.innerHTML = buildCardHtml(false);
      liveCard.querySelector("[data-open-team-poster]")?.addEventListener("click", (e) => openTeamPosterModal(e.currentTarget.dataset.openTeamPoster));
    }
  }
  renderNextEventsStrip(ch);

  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  const confettiKey = `hakone2027_champ_confetti_${ch.phase}_seen`;
  if (!reduceMotion && localStorage.getItem(confettiKey) !== "1") {
    localStorage.setItem(confettiKey, "1");
    requestAnimationFrame(() => launchNewYearConfetti(2600));
  }
}

function renderNextEventsStrip(ch) {
  const wrap = $("next-events-strip");
  if (!wrap) return;
  if (!ch) { wrap.hidden = true; return; }
  wrap.hidden = false;
  wrap.innerHTML = `
    <div class="next-events-card">
      <div class="next-events-head">
        <div>
          <h2>2027 观赛专题导航（三大板块 · 放桌面不走丢）</h2>
          <p class="next-events-sub">当前主站 <code>hakone.zwtravel.lol</code> 持续保留，后续新赛事按三大子域名独立建站并同步更新。</p>
        </div>
        <button type="button" class="next-events-cta" data-next-open-group>进群领完整成绩表 &amp; 上线提醒 →</button>
      </div>
      <div class="next-events-grid">
        <div class="next-event-item is-marathon">
          <div class="next-event-top">
            <span class="next-event-tag">马拉松专题页</span>
            <span class="next-event-status">筹备中</span>
          </div>
          <div class="next-event-title">2027 路跑与大满贯观赛站</div>
          <div class="next-event-chips">
            <span>东京马拉松</span><span>无锡 / 武汉马</span><span>六大满贯</span><span>跑鞋盘点</span>
          </div>
          <div class="next-event-desc">覆盖国内外重点马拉松精英配速、夺冠阵容追踪与实战战靴汇总。</div>
          <div class="next-event-foot">
            <span class="next-event-domain">marathon.zwtravel.lol</span>
            <button type="button" class="next-event-link" data-next-open-group>上线提醒 →</button>
          </div>
        </div>
        <div class="next-event-item is-ekiden">
          <div class="next-event-top">
            <span class="next-event-tag is-teal">日本驿传专题页</span>
            <span class="next-event-status is-live">箱根/新年已上线</span>
          </div>
          <div class="next-event-title">三大大学驿传 × 实业团驿传</div>
          <div class="next-event-chips">
            <span>箱根驿传</span><span>新年驿传</span><span>出云驿传</span><span>全日本</span>
          </div>
          <div class="next-event-desc">复用中文 3D 实时追踪地图、21 校/实业团名鉴、换人速报与战靴数据库。</div>
          <div class="next-event-foot">
            <span class="next-event-domain">hakone / ekiden.zwtravel.lol</span>
            <button type="button" class="next-event-link is-live" data-next-go-newyear>看新年驿传 →</button>
          </div>
        </div>
        <div class="next-event-item is-sports">
          <div class="next-event-top">
            <span class="next-event-tag is-gold">日本体育文化专题页</span>
            <span class="next-event-status">筹备中</span>
          </div>
          <div class="next-event-title">日本青春赛事与体育文化合集</div>
          <div class="next-event-chips">
            <span>高中足球</span><span>甲子园</span><span>春高排球</span><span>更多赛事</span>
          </div>
          <div class="next-event-desc">筹备互动版 47 都道府县地理分布图、晋级树、球员档案与现场观赛攻略。</div>
          <div class="next-event-foot">
            <span class="next-event-domain">sports.zwtravel.lol</span>
            <button type="button" class="next-event-link" data-next-open-group>上线提醒 →</button>
          </div>
        </div>
      </div>
    </div>
  `;
  wrap.querySelectorAll("[data-next-open-group]").forEach((btn) => {
    btn.addEventListener("click", () => openGroupQrModal());
  });
  wrap.querySelector("[data-next-go-newyear]")?.addEventListener("click", () => switchTab("newyear"));
}

let _currentPosterMeta = null;
let _currentPosterBlobUrl = "";
let _currentPosterFile = null;

function resetPosterExportPreview() {
  const prev = $("team-poster-export-preview");
  const card = $("team-poster-card");
  const status = $("team-poster-status");
  if (prev) prev.hidden = true;
  if (card) card.hidden = false;
  if ($("team-poster-save-btn")) $("team-poster-save-btn").hidden = false;
  if (status) status.textContent = "1080px 无水印高清海报 · 已对齐第 103 回官方成绩";
  if (_currentPosterBlobUrl) {
    URL.revokeObjectURL(_currentPosterBlobUrl);
    _currentPosterBlobUrl = "";
  }
  _currentPosterFile = null;
}

function loadCanvasImage(src) {
  return new Promise((resolve) => {
    if (!src) { resolve(null); return; }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

async function renderTeamPosterToBlob(meta) {
  if (!meta) return null;
  const W = 1080;
  const is10 = meta.splits.length > 5;
  const stageH = 820;
  const rowH = is10 ? 52 : 66;
  const rowGap = is10 ? 8 : 12;
  const bodyTopPad = 66;
  const bodyBotPad = 30;
  const rowsCount = Math.max(1, meta.splits.length);
  const bodyH = bodyTopPad + rowsCount * rowH + (rowsCount - 1) * rowGap + bodyBotPad;
  const footH = 82;
  const H = stageH + bodyH + footH;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const accent = meta.isChamp ? "#FDE68A" : meta.primary;
  const sans = "-apple-system, BlinkMacSystemFont, \"PingFang SC\", \"Hiragino Sans GB\", \"Microsoft YaHei\", sans-serif";
  const serif = "\"Noto Serif SC\", \"Songti SC\", \"STSong\", Georgia, serif";

  // Base dark background
  ctx.fillStyle = "#0B0D12";
  ctx.fillRect(0, 0, W, H);

  // Load backdrop & athlete cutout
  const [bgImg, rawCutoutImg] = await Promise.all([
    loadCanvasImage(meta.bgSrc),
    meta.cutoutSrc ? loadCanvasImage(meta.cutoutSrc) : Promise.resolve(null),
  ]);
  let cutImg = rawCutoutImg;
  let isFallbackPhoto = false;
  if (!cutImg && meta.fallbackPhoto) {
    cutImg = await loadCanvasImage(meta.fallbackPhoto);
    isFallbackPhoto = Boolean(cutImg);
  }

  // Stage background (cover crop)
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, stageH);
  ctx.clip();
  if (bgImg) {
    const scale = Math.max(W / bgImg.naturalWidth, stageH / bgImg.naturalHeight);
    const dw = bgImg.naturalWidth * scale;
    const dh = bgImg.naturalHeight * scale;
    const dx = (W - dw) / 2;
    const dy = (stageH - dh) * (meta.isChamp ? 0.35 : 0.5);
    ctx.drawImage(bgImg, dx, dy, dw, dh);
  } else {
    const g = ctx.createLinearGradient(0, 0, W, stageH);
    g.addColorStop(0, meta.primary);
    g.addColorStop(1, "#0B0D12");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, stageH);
  }

  // School color wash
  const tint = ctx.createLinearGradient(0, 0, W * 0.72, stageH * 0.75);
  tint.addColorStop(0, `${meta.primary}99`);
  tint.addColorStop(0.48, `${meta.primary}2E`);
  tint.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, W, stageH);

  // Bottom dark fade into #0B0D12
  const fade = ctx.createLinearGradient(0, stageH * 0.42, 0, stageH);
  fade.addColorStop(0, "rgba(11,13,18,0)");
  fade.addColorStop(0.55, "rgba(11,13,18,0.48)");
  fade.addColorStop(1, "rgba(11,13,18,1)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, W, stageH);

  // Giant watermark rank
  ctx.save();
  ctx.font = `900 310px ${sans}`;
  ctx.fillStyle = meta.isChamp ? "rgba(253,230,138,0.16)" : "rgba(255,255,255,0.13)";
  ctx.textBaseline = "top";
  ctx.fillText(meta.rankPad, 34, 108);
  ctx.restore();

  // Athlete aura + frameless cutout with bottom alpha mask
  if (cutImg) {
    const aura = ctx.createRadialGradient(W * 0.72, stageH * 0.56, 40, W * 0.72, stageH * 0.56, 360);
    aura.addColorStop(0, meta.isChamp ? "rgba(253,230,138,0.48)" : `${meta.primary}99`);
    aura.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = aura;
    ctx.fillRect(W * 0.35, 80, W * 0.65, stageH - 80);

    const maxH = isFallbackPhoto ? 470 : 620;
    const maxW = isFallbackPhoto ? 420 : 540;
    const ratio = Math.min(maxW / cutImg.naturalWidth, maxH / cutImg.naturalHeight);
    const cw = Math.round(cutImg.naturalWidth * ratio);
    const ch = Math.round(cutImg.naturalHeight * ratio);
    const off = document.createElement("canvas");
    off.width = cw;
    off.height = ch;
    const octx = off.getContext("2d");
    if (octx) {
      if (isFallbackPhoto) {
        drawRoundedRectPath(octx, 0, 0, cw, ch, 28);
        octx.clip();
      }
      octx.drawImage(cutImg, 0, 0, cw, ch);
      octx.globalCompositeOperation = "destination-in";
      const mask = octx.createLinearGradient(0, ch * 0.62, 0, ch);
      mask.addColorStop(0, "rgba(0,0,0,1)");
      mask.addColorStop(1, "rgba(0,0,0,0)");
      octx.fillStyle = mask;
      octx.fillRect(0, 0, cw, ch);
    }
    const cx = Math.min(W - cw - 20, Math.round(W * 0.73 - cw / 2));
    const cy = Math.round(stageH - ch - 44);
    ctx.drawImage(off, cx, cy);
  }

  // Re-soften very bottom edge
  const botEdge = ctx.createLinearGradient(0, stageH - 190, 0, stageH);
  botEdge.addColorStop(0, "rgba(11,13,18,0)");
  botEdge.addColorStop(1, "rgba(11,13,18,1)");
  ctx.fillStyle = botEdge;
  ctx.fillRect(0, stageH - 190, W, 190);
  ctx.restore();

  // Left vertical accent sash
  const sashGrad = ctx.createLinearGradient(0, 0, 0, stageH);
  sashGrad.addColorStop(0, meta.isChamp ? "#FDE68A" : meta.primary);
  sashGrad.addColorStop(1, meta.primary);
  ctx.fillStyle = sashGrad;
  ctx.fillRect(0, 0, 14, stageH);

  // Top bar: vermilion seal + edition + phase tag
  drawRoundedRectPath(ctx, 48, 42, 64, 64, 8);
  ctx.fillStyle = "#D70016";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.88)";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `900 22px ${serif}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("箱根", 80, 62);
  ctx.fillText("駅伝", 80, 88);

  ctx.textAlign = "left";
  ctx.font = `800 22px ${sans}`;
  ctx.fillStyle = "rgba(255,255,255,0.94)";
  ctx.fillText("103RD HAKONE · 2027", 130, 75);

  // Phase tag pill
  ctx.font = `900 20px ${sans}`;
  const phaseW = ctx.measureText(meta.phaseTag).width + 40;
  drawRoundedRectPath(ctx, W - 48 - phaseW, 52, phaseW, 44, 22);
  ctx.fillStyle = meta.isChamp ? "rgba(15,23,42,0.52)" : "rgba(15,23,42,0.52)";
  ctx.fill();
  ctx.strokeStyle = meta.isChamp ? "#FDE68A" : "rgba(255,255,255,0.52)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = meta.isChamp ? "#FDE68A" : "#FFFFFF";
  ctx.textAlign = "center";
  ctx.fillText(meta.phaseTag, W - 48 - phaseW / 2, 75);

  // Star runner caption pill (bottom-right above splits)
  if (meta.starName) {
    ctx.textAlign = "right";
    ctx.textBaseline = "bottom";
    const capY = stageH - 36;
    ctx.font = `900 32px ${sans}`;
    ctx.fillStyle = "#FFFFFF";
    ctx.shadowColor = "rgba(0,0,0,0.75)";
    ctx.shadowBlur = 10;
    ctx.fillText(meta.starName, W - 52, capY);
    ctx.shadowBlur = 0;
    if (meta.starBadge) {
      ctx.font = `800 18px ${sans}`;
      const bw = ctx.measureText(meta.starBadge).width + 24;
      drawRoundedRectPath(ctx, W - 52 - bw, capY - 72, bw, 32, 16);
      ctx.fillStyle = meta.isChamp ? "#FDE68A" : meta.primary;
      ctx.fill();
      ctx.fillStyle = meta.isChamp ? "#11141B" : "#FFFFFF";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(meta.starBadge, W - 52 - bw / 2, capY - 56);
    }
  }

  // Hero left text: kicker, school name, time & gap
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.font = `800 26px ${sans}`;
  ctx.fillStyle = accent;
  ctx.shadowColor = "rgba(0,0,0,0.65)";
  ctx.shadowBlur = 8;
  ctx.fillText(meta.rankKicker, 52, stageH - 220);

  ctx.font = `900 78px ${serif}`;
  ctx.fillStyle = "#FFFFFF";
  ctx.fillText(meta.schoolName, 52, stageH - 130);

  ctx.font = `900 92px ${sans}`;
  ctx.fillStyle = meta.isChamp ? "#FDE68A" : "#FFFFFF";
  ctx.fillText(meta.timeText, 52, stageH - 36);
  if (meta.gapText) {
    const timeW = ctx.measureText(meta.timeText).width;
    ctx.font = `800 32px ${sans}`;
    ctx.fillStyle = "rgba(226,232,240,0.9)";
    ctx.fillText(meta.gapText, 52 + timeW + 24, stageH - 42);
  }
  ctx.shadowBlur = 0;

  // Body: Official Splits
  const bodyY = stageH;
  ctx.fillStyle = "#0B0D12";
  ctx.fillRect(0, bodyY, W, bodyH);

  ctx.font = `800 20px ${sans}`;
  ctx.fillStyle = "rgba(226,232,240,0.78)";
  ctx.textBaseline = "middle";
  ctx.fillText(meta.splitsTitle, 52, bodyY + 32);

  const barGrad = ctx.createLinearGradient(W - 220, 0, W - 52, 0);
  barGrad.addColorStop(0, "rgba(255,255,255,0)");
  barGrad.addColorStop(1, accent);
  ctx.fillStyle = barGrad;
  ctx.fillRect(W - 220, bodyY + 30, 168, 4);

  if (!meta.splits.length) {
    drawRoundedRectPath(ctx, 52, bodyY + bodyTopPad, W - 104, rowH, 14);
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.fill();
    ctx.font = `600 26px ${sans}`;
    ctx.fillStyle = "#94A3B8";
    ctx.fillText("暂无已结算区间数据", 80, bodyY + bodyTopPad + rowH / 2);
  } else {
    meta.splits.forEach((sp, i) => {
      const ry = bodyY + bodyTopPad + i * (rowH + rowGap);
      drawRoundedRectPath(ctx, 52, ry, W - 104, rowH, 12);
      ctx.fillStyle = sp.isBest ? "rgba(253,230,138,0.14)" : "rgba(255,255,255,0.05)";
      ctx.fill();
      if (sp.isBest) {
        ctx.strokeStyle = "rgba(253,230,138,0.52)";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      const cy = ry + rowH / 2;
      ctx.textAlign = "left";
      ctx.font = `900 ${is10 ? 22 : 26}px ${sans}`;
      ctx.fillStyle = sp.isBest ? "#FDE68A" : "#94A3B8";
      ctx.fillText(`${sp.leg}区`, 78, cy);

      ctx.font = `700 ${is10 ? 24 : 28}px ${sans}`;
      ctx.fillStyle = "#FFFFFF";
      ctx.fillText(sp.runner || "—", 164, cy);

      ctx.textAlign = "right";
      ctx.font = `800 ${is10 ? 24 : 28}px ${sans}`;
      ctx.fillStyle = sp.isBest ? "#FDE68A" : "#E2E8F0";
      ctx.fillText(sp.time || "—", W - 224, cy);

      ctx.font = `800 ${is10 ? 18 : 20}px ${sans}`;
      const badgeW = Math.max(92, ctx.measureText(sp.badge).width + 28);
      const badgeH = is10 ? 32 : 38;
      drawRoundedRectPath(ctx, W - 72 - badgeW, cy - badgeH / 2, badgeW, badgeH, badgeH / 2);
      ctx.fillStyle = sp.isBest ? "#F59E0B" : "rgba(255,255,255,0.10)";
      ctx.fill();
      ctx.fillStyle = sp.isBest ? "#0B0D12" : "#CBD5E1";
      ctx.textAlign = "center";
      ctx.fillText(sp.badge, W - 72 - badgeW / 2, cy);
    });
  }

  // Footer
  const fy = stageH + bodyH;
  ctx.fillStyle = "#080A0E";
  ctx.fillRect(0, fy, W, footH);
  ctx.fillStyle = "rgba(255,255,255,0.10)";
  ctx.fillRect(0, fy, W, 2);

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.font = `700 20px ${sans}`;
  ctx.fillStyle = "rgba(148,163,184,0.92)";
  ctx.fillText(meta.distMeta, 52, fy + footH / 2);

  ctx.textAlign = "right";
  ctx.font = `800 24px ${sans}`;
  ctx.fillStyle = "#FDE68A";
  ctx.fillText("@Zev带你看比赛", W - 52, fy + footH / 2);

  return new Promise((resolve) => canvas.toBlob(resolve, "image/png", 0.96));
}

function renderTeamPosterCard(teamId, forcedAthleteName = "") {
  const card = $("team-poster-card");
  if (!card || !state.teamMap.size) return;
  const t = state.teamMap.get(teamId) || state.teamMap.get("waseda");
  if (!t) return;
  const primary = t.tasuki?.primary || "#6E1423";
  const ls = state.liveStatus || {};
  const standings = Array.isArray(ls.standings) ? ls.standings : [];
  const row = standings.find((s) => s.teamId === t.id) || null;
  const isInbound = ls.day === "inbound" || ls.champion?.phase === "inbound";
  const phaseLabel = isInbound ? "综合" : "往路";
  const phaseEn = isInbound ? "OVERALL" : "OUTBOUND";
  const isRetired = Boolean(row && (row.retired || row.gap === "弃权"));
  const rankNum = row && !isRetired ? Number(row.rank) || 0 : 0;
  const isChamp = ls.champion?.teamId === t.id || rankNum === 1;
  const rankPad = rankNum > 0 ? String(rankNum).padStart(2, "0") : (isRetired ? "DNF" : "--");
  const rankKicker = row
    ? (isRetired ? `${phaseLabel}弃权 · DNF` : (isChamp ? `${ls.champion?.title || `${phaseLabel}冠军`} · CHAMPION` : `${phaseLabel}第 ${rankPad} 名`))
    : "第 103 回参赛校";
  const timeText = row?.time || (isChamp ? ls.champion?.time : "") || "完赛成绩整理中";
  const gapText = isChamp || isRetired ? "" : (row?.gap && row.gap !== row.time ? row.gap : "");

  const legResults = ls.legResults || {};
  const legKeys = Object.keys(legResults).map(Number).filter((n) => !Number.isNaN(n)).sort((a, b) => a - b);
  const splitRows = legKeys.map((n) => {
    const arr = legResults[String(n)] || [];
    const hit = arr.find((r) => r.teamId === t.id);
    if (!hit) return "";
    const isBest = !hit.retired && Number(hit.rank) === 1;
    const badge = hit.retired ? "弃权" : (isBest ? "★ 区间赏" : `#${hit.rank}`);
    return `<div class="tp-split-row ${isBest ? "is-best" : ""}">
      <span class="tp-split-leg">${n}区</span>
      <span class="tp-split-runner">${escapeHtml(hit.runner || "—")}</span>
      <span class="tp-split-time">${escapeHtml(hit.time || "—")}</span>
      <span class="tp-split-badge">${escapeHtml(badge)}</span>
    </div>`;
  }).filter(Boolean).join("");

  const bgSrc = isChamp ? "./assets/poster-champion-bg.jpg?v=20270102v" : "./assets/poster-runner-bg.jpg?v=20270102v";
  const distMeta = isInbound ? "217.1 KM · OTEMACHI ↔ HAKONE" : "107.5 KM · TOKYO → HAKONE";
  const normName = (s) => String(s || "").replace(/[\s　]+/g, "");
  const getTeamLegEntries = (tid) => {
    const legResults = state.liveStatus?.legResults || {};
    const entries = [];
    for (const key of Object.keys(legResults)) {
      const n = Number(key);
      if (Number.isNaN(n)) continue;
      const arr = legResults[key] || [];
      const hit = arr.find((r) => r.teamId === tid);
      if (hit) entries.push({ leg: n, ...hit });
    }
    return entries;
  };
  const matchAthleteForTeam = (tid, runnerName, legNum) => {
    const list = state.athletes?.teams?.[tid] || [];
    if (!list.length) return null;
    if (runnerName) {
      const exact = list.find((a) => a.jpName === runnerName || a.name === runnerName);
      if (exact) return exact;
      const target = normName(runnerName);
      const loose = list.find((a) => normName(a.jpName) === target || normName(a.name) === target);
      if (loose) return loose;
    }
    if (legNum) {
      const byLeg = list.find((a) => Number(a.leg) === Number(legNum) && a.role === "starter");
      if (byLeg) return byLeg;
    }
    return null;
  };
  const buildAthleteBadge = (tid, ath) => {
    if (!ath) return "";
    const entries = getTeamLegEntries(tid);
    const matchEntry = entries.find((e) => {
      const m = matchAthleteForTeam(tid, e.runner, e.leg);
      return m && m.name === ath.name;
    });
    if (matchEntry) {
      if (matchEntry.retired) return `${matchEntry.leg}区`;
      if (Number(matchEntry.rank) === 1) return `★ ${matchEntry.leg}区区间赏`;
      return `${matchEntry.leg}区 #${matchEntry.rank}`;
    }
    if (ath.role === "starter" && ath.leg) return `正选 ${ath.leg}区`;
    return ath.grade ? `${ath.grade}` : "成员";
  };
  const pickTeamPosterStar = (tid) => {
    const entries = getTeamLegEntries(tid).filter((e) => !e.retired);
    const legPref = (n) => (n === 5 ? 0 : (n === 2 ? 1 : (n === 1 ? 2 : (n === 3 ? 3 : 4))));
    if (entries.length) {
      const winners = entries.filter((e) => Number(e.rank) === 1).sort((a, b) => b.leg - a.leg);
      const ranked = winners.length
        ? winners
        : [...entries].sort((a, b) => (Number(a.rank) || 99) - (Number(b.rank) || 99) || legPref(a.leg) - legPref(b.leg));
      for (const e of ranked) {
        const ath = matchAthleteForTeam(tid, e.runner, e.leg);
        if (ath) {
          const badgeText = Number(e.rank) === 1 ? `★ ${e.leg}区区间赏` : `${e.leg}区 #${e.rank}`;
          return { athlete: ath, badgeText };
        }
      }
    }
    const list = state.athletes?.teams?.[tid] || [];
    const fallback = list.find((a) => Number(a.leg) === 5 && a.photo)
      || list.find((a) => Number(a.leg) === 2 && a.photo)
      || list.find((a) => a.photo)
      || list[0]
      || null;
    return { athlete: fallback, badgeText: buildAthleteBadge(tid, fallback) };
  };

  let starPick = { athlete: null, badgeText: "" };
  const forcedAth = forcedAthleteName
    ? (state.athletes?.teams?.[t.id] || []).find((a) => a.name === forcedAthleteName || a.jpName === forcedAthleteName)
    : null;
  if (forcedAth) {
    starPick = { athlete: forcedAth, badgeText: buildAthleteBadge(t.id, forcedAth) };
  } else {
    starPick = pickTeamPosterStar(t.id);
  }
  const starAth = starPick.athlete;
  const cutoutSrc = starAth?.photo
    ? `${starAth.photo.replace("/athletes/", "/athletes-cutout/").replace(/\.(jpe?g|png)$/i, ".webp")}?v=20270102z`
    : "";
  const starPhotoHtml = starAth
    ? (starAth.photo
      ? `<img class="tp-star-cutout" src="${escapeHtml(cutoutSrc)}" alt="${escapeHtml(starAth.name)}" loading="eager" onerror="this.onerror=null;this.src='${escapeHtml(starAth.photo)}';this.classList.add('is-fallback');" />`
      : `<div class="tp-star-monogram" style="background:${escapeHtml(primary)};color:${escapeHtml(t.tasuki?.textOnColor || "#FFF")}">${escapeHtml(monogramChar(starAth))}</div>`)
    : "";
  const starCardHtml = starAth
    ? `<div class="tp-star-cutout-wrap">
        <div class="tp-star-aura" aria-hidden="true"></div>
        ${starPhotoHtml}
      </div>
      <div class="tp-star-caption">
        ${starPick.badgeText ? `<span class="tp-star-cap-tag">${escapeHtml(starPick.badgeText)}</span>` : ""}
        <span class="tp-star-cap-name">${escapeHtml(starAth.name)}</span>
      </div>`
    : "";

  const is10Leg = legKeys.length > 5;
  card.classList.toggle("is-champ", isChamp);
  card.style.setProperty("--tp-accent", isChamp ? "#FDE68A" : primary);

  const exportSplits = legKeys.map((n) => {
    const arr = legResults[String(n)] || [];
    const hit = arr.find((r) => r.teamId === t.id);
    if (!hit) return null;
    const isBest = !hit.retired && Number(hit.rank) === 1;
    const badge = hit.retired ? "弃权" : (isBest ? "★ 区间赏" : `#${hit.rank}`);
    return { leg: n, runner: hit.runner || "—", time: hit.time || "—", badge, isBest };
  }).filter(Boolean);
  _currentPosterMeta = {
    teamId: t.id,
    schoolName: t.name,
    primary,
    isChamp,
    rankPad,
    rankKicker,
    phaseTag: isChamp ? "CHAMPION" : phaseEn,
    timeText,
    gapText,
    distMeta,
    splitsTitle: legKeys.length ? `OFFICIAL SPLITS · ${legKeys[0]}–${legKeys[legKeys.length - 1]}区官方成绩` : "OFFICIAL SPLITS · 待结算",
    splits: exportSplits,
    bgSrc,
    cutoutSrc,
    fallbackPhoto: starAth?.photo || "",
    starName: starAth?.name || "",
    starBadge: starPick.badgeText || "",
    starSlug: starAth?.slug || "team",
  };
  resetPosterExportPreview();

  card.innerHTML = `
    <div class="tp-stage">
      <img class="tp-bg-img" src="${bgSrc}" alt="" aria-hidden="true" />
      <div class="tp-bg-tint" style="background:linear-gradient(125deg, ${escapeHtml(primary)}66 0%, ${escapeHtml(primary)}1F 38%, transparent 68%)"></div>
      <div class="tp-bg-fade"></div>
      <div class="tp-sash" style="background:${escapeHtml(isChamp ? "linear-gradient(180deg, #FDE68A, " + primary + ")" : primary)}"></div>
      <div class="tp-top-bar">
        <div class="tp-brand-lockup">
          <div class="tp-seal" aria-hidden="true"><span>箱</span><span>根</span><span>駅</span><span>伝</span></div>
          <span class="tp-edition">103RD HAKONE · 2027</span>
        </div>
        <span class="tp-phase-tag">${escapeHtml(isChamp ? "CHAMPION" : phaseEn)}</span>
      </div>
      ${starCardHtml}
      <div class="tp-watermark-rank" aria-hidden="true">${escapeHtml(rankPad)}</div>
      <div class="tp-hero-content">
        <div class="tp-kicker">${escapeHtml(rankKicker)}</div>
        <div class="tp-school">${escapeHtml(t.name)}</div>
        <div class="tp-time-row">
          <span class="tp-time">${escapeHtml(timeText)}</span>
          ${gapText ? `<span class="tp-gap">${escapeHtml(gapText)}</span>` : ""}
        </div>
      </div>
    </div>
    <div class="tp-body">
      <div class="tp-splits-head">
        <span class="tp-splits-title">${legKeys.length ? `OFFICIAL SPLITS · ${legKeys[0]}–${legKeys[legKeys.length - 1]}区官方成绩` : "OFFICIAL SPLITS · 待结算"}</span>
        <span class="tp-accent-bar" aria-hidden="true"></span>
      </div>
      <div class="tp-splits ${is10Leg ? "is-10leg" : ""}">${splitRows || `<div class="tp-split-row"><span class="tp-split-runner">暂无已结算区间数据</span></div>`}</div>
    </div>
    <div class="tp-footer">
      <span>${escapeHtml(distMeta)}</span>
      <span><strong>@Zev带你看比赛</strong></span>
    </div>
  `;
}

function populateTeamPosterAthleteSelect(teamId) {
  const athSel = $("team-poster-athlete-select");
  if (!athSel) return "";
  const list = state.athletes?.teams?.[teamId] || [];
  if (!list.length) {
    athSel.innerHTML = `<option value="">加载中…</option>`;
    return "";
  }
  const legResults = state.liveStatus?.legResults || {};
  const norm = (s) => String(s || "").replace(/[\s　]+/g, "");
  const legEntries = [];
  for (const key of Object.keys(legResults)) {
    const n = Number(key);
    if (Number.isNaN(n)) continue;
    const hit = (legResults[key] || []).find((r) => r.teamId === teamId);
    if (hit) legEntries.push({ leg: n, ...hit });
  }
  const findEntryForAth = (a) => legEntries.find((e) => {
    const en = norm(e.runner);
    return en && (en === norm(a.jpName) || en === norm(a.name));
  }) || (a.role === "starter" ? legEntries.find((e) => e.leg === Number(a.leg)) : null);

  const winners = legEntries.filter((e) => !e.retired && Number(e.rank) === 1).sort((a, b) => b.leg - a.leg);
  const legPref = (n) => (n === 5 ? 0 : (n === 2 ? 1 : (n === 1 ? 2 : (n === 3 ? 3 : 4))));
  const bestEntry = winners[0]
    || [...legEntries].filter((e) => !e.retired).sort((a, b) => (Number(a.rank) || 99) - (Number(b.rank) || 99) || legPref(a.leg) - legPref(b.leg))[0];

  let defaultName = "";
  if (bestEntry) {
    const hit = list.find((a) => norm(a.jpName) === norm(bestEntry.runner) || norm(a.name) === norm(bestEntry.runner))
      || list.find((a) => a.role === "starter" && Number(a.leg) === bestEntry.leg);
    if (hit) defaultName = hit.name;
  }
  if (!defaultName) {
    defaultName = (list.find((a) => Number(a.leg) === 5) || list.find((a) => Number(a.leg) === 2) || list[0])?.name || "";
  }

  const ordered = [...list].sort((a, b) => {
    const ea = findEntryForAth(a);
    const eb = findEntryForAth(b);
    if (ea && !eb) return -1;
    if (!ea && eb) return 1;
    if (ea && eb) return ea.leg - eb.leg;
    const la = a.leg ? Number(a.leg) : 99;
    const lb = b.leg ? Number(b.leg) : 99;
    return la - lb;
  });

  athSel.innerHTML = ordered.map((a) => {
    const e = findEntryForAth(a);
    const tag = e
      ? (e.retired ? `${e.leg}区` : (Number(e.rank) === 1 ? `★${e.leg}区` : `${e.leg}区#${e.rank}`))
      : (a.role === "starter" && a.leg ? `正选${a.leg}区` : "替补");
    return `<option value="${escapeHtml(a.name)}">${escapeHtml(`${tag} ${a.name}`)}</option>`;
  }).join("");
  if (defaultName) athSel.value = defaultName;
  return athSel.value;
}

async function openTeamPosterModal(teamId) {
  const modal = $("team-poster-modal");
  const backdrop = $("team-poster-backdrop");
  const sel = $("team-poster-select");
  if (!modal || !backdrop) return;
  const fallbackId = teamId || state.myTeamId || state.liveStatus?.champion?.teamId || "waseda";
  if (sel) {
    const standings = Array.isArray(state.liveStatus?.standings) ? state.liveStatus.standings : [];
    const rankMap = new Map(standings.map((s) => [s.teamId, Number(s.rank) || 99]));
    const ordered = [...state.teams].sort((a, b) => (rankMap.get(a.id) || 99) - (rankMap.get(b.id) || 99));
    sel.innerHTML = ordered.map((t) => {
      const rk = rankMap.get(t.id);
      const label = rk && rk < 99 ? `${rk}. ${t.name}` : t.name;
      return `<option value="${escapeHtml(t.id)}">${escapeHtml(label)}</option>`;
    }).join("");
    sel.value = state.teamMap.has(fallbackId) ? fallbackId : (ordered[0]?.id || "waseda");
  }
  const activeTeamId = sel?.value || fallbackId;
  const defAth = populateTeamPosterAthleteSelect(activeTeamId);
  renderTeamPosterCard(activeTeamId, defAth);
  backdrop.hidden = false;
  modal.hidden = false;
  if (!state.athletes) {
    try {
      await ensureAthletesLoaded();
      const curTeam = $("team-poster-select")?.value || activeTeamId;
      const loadedAth = populateTeamPosterAthleteSelect(curTeam);
      if (!modal.hidden) renderTeamPosterCard(curTeam, loadedAth);
    } catch { /* ignore */ }
  }
}

function closeTeamPosterModal() {
  resetPosterExportPreview();
  if ($("team-poster-backdrop")) $("team-poster-backdrop").hidden = true;
  if ($("team-poster-modal")) $("team-poster-modal").hidden = true;
}

function setupTeamPosterModal() {
  $("team-poster-close")?.addEventListener("click", closeTeamPosterModal);
  $("team-poster-backdrop")?.addEventListener("click", closeTeamPosterModal);
  $("team-poster-select")?.addEventListener("change", (e) => {
    const tid = e.target.value;
    const defAth = populateTeamPosterAthleteSelect(tid);
    renderTeamPosterCard(tid, defAth);
  });
  $("team-poster-athlete-select")?.addEventListener("change", (e) => {
    const tid = $("team-poster-select")?.value || "waseda";
    renderTeamPosterCard(tid, e.target.value);
  });
  $("team-poster-export-back")?.addEventListener("click", resetPosterExportPreview);
  $("team-poster-share-btn")?.addEventListener("click", async () => {
    if (!_currentPosterFile || !navigator.canShare?.({ files: [_currentPosterFile] })) return;
    try {
      await navigator.share({
        files: [_currentPosterFile],
        title: `${_currentPosterMeta?.schoolName || "箱根驿传"} 战报纪念卡`,
      });
    } catch { /* user cancelled */ }
  });
  $("team-poster-save-btn")?.addEventListener("click", async () => {
    const btn = $("team-poster-save-btn");
    const status = $("team-poster-status");
    const prev = $("team-poster-export-preview");
    const card = $("team-poster-card");
    const imgEl = $("team-poster-export-img");
    const dlLink = $("team-poster-export-link");
    const shareBtn = $("team-poster-share-btn");
    if (!btn || !_currentPosterMeta) return;
    btn.disabled = true;
    const oldText = btn.textContent;
    btn.textContent = "⏳ 正在生成高清海报…";
    try {
      const blob = await renderTeamPosterToBlob(_currentPosterMeta);
      if (!blob) throw new Error("Canvas 导出失败");
      if (_currentPosterBlobUrl) URL.revokeObjectURL(_currentPosterBlobUrl);
      const url = URL.createObjectURL(blob);
      _currentPosterBlobUrl = url;
      const fname = `hakone-103-${_currentPosterMeta.teamId}-${_currentPosterMeta.starSlug}.png`;
      _currentPosterFile = typeof File === "function" ? new File([blob], fname, { type: "image/png" }) : null;
      const isMobile = /iPhone|iPad|iPod|Android|MicroMessenger/i.test(navigator.userAgent);
      if (isMobile && prev && imgEl && dlLink) {
        imgEl.src = url;
        dlLink.href = url;
        dlLink.download = fname;
        if (shareBtn) {
          shareBtn.hidden = !(_currentPosterFile && navigator.canShare?.({ files: [_currentPosterFile] }));
        }
        if (card) card.hidden = true;
        prev.hidden = false;
        btn.hidden = true;
        if (status) status.textContent = "长按图片可存相册，或点「下载 / 系统分享」";
      } else {
        const a = document.createElement("a");
        a.href = url;
        a.download = fname;
        document.body.appendChild(a);
        a.click();
        a.remove();
        if (status) status.textContent = `✅ 已下载高清海报：${fname}`;
      }
    } catch (err) {
      if (status) status.textContent = `生成失败（${err?.message || "请重试"}），也可暂时截屏保存`;
    } finally {
      btn.disabled = false;
      btn.textContent = oldText;
    }
  });
}

const CHEER_API = location.hostname === "live.zwtravel.lol"
  ? "https://hakone.zwtravel.lol/api/cheer"
  : "./api/cheer";

const CURATED_ATHLETES = [
  // 第103回箱根驿传 焦点与区间赏（18位）
  { targetId: "waseda::工藤慎作", teamId: "waseda", label: "工藤慎作", tag: "5区区间赏" },
  { targetId: "waseda::铃木琉胤", teamId: "waseda", label: "铃木琉胤", tag: "2区区间赏" },
  { targetId: "chuo::本间飒", teamId: "chuo", label: "本间飒", tag: "3区三连赏" },
  { targetId: "soka::山口翔辉", teamId: "soka", label: "山口翔辉", tag: "4区区间赏" },
  { targetId: "josai::桥本健市", teamId: "josai", label: "桥本健市", tag: "1区区间赏" },
  { targetId: "toyo::林柚杏", teamId: "toyo", label: "林柚杏", tag: "5区带伤完赛❤️" },
  { targetId: "aoyama::榅山一飒", teamId: "aoyama", label: "榅山一飒", tag: "青学1区#2" },
  { targetId: "aoyama::小河原阳琉", teamId: "aoyama", label: "小河原阳琉", tag: "青学3区#3" },
  { targetId: "aoyama::饭田翔大", teamId: "aoyama", label: "饭田翔大", tag: "青学2区" },
  { targetId: "kokugakuin::高石树", teamId: "kokugakuin", label: "高石树", tag: "国学院5区#2" },
  { targetId: "kokugakuin::辻原辉", teamId: "kokugakuin", label: "辻原辉", tag: "国学院3区" },
  { targetId: "chuo::冈田开成", teamId: "chuo", label: "冈田开成", tag: "中央4区#3" },
  { targetId: "chuo::长谷川大翔", teamId: "chuo", label: "长谷川大翔", tag: "中央5区#4" },
  { targetId: "juntendo::吉冈大翔", teamId: "juntendo", label: "吉冈大翔", tag: "顺天堂2区" },
  { targetId: "juntendo::小林侑世", teamId: "juntendo", label: "小林侑世", tag: "顺天堂5区#3" },
  { targetId: "teikyo::楠冈由浩", teamId: "teikyo", label: "楠冈由浩", tag: "帝京2区" },
  { targetId: "komazawa::安原海晴", teamId: "komazawa", label: "安原海晴", tag: "驹泽5区" },
  { targetId: "toyo::松井海斗", teamId: "toyo", label: "松井海斗", tag: "东洋1区" },
  // 2027 新年驿传 明星校友（8位，高清头像）
  { targetId: "newyear::黑田朝日", teamId: "newyear", label: "黑田朝日", tag: "新年5区赏 · 禁摩梗王", isNewYear: true, clubLabel: "GMO", clubColor: "#0066CC", photo: "./assets/ny-alumni/kuroda-asahi.jpg" },
  { targetId: "newyear::太田苍生", teamId: "newyear", label: "太田苍生", tag: "25届青学 · 新年1区", isNewYear: true, clubLabel: "GMO", clubColor: "#0066CC", photo: "./assets/ny-alumni/ota-aoi.jpg" },
  { targetId: "newyear::伊藤苍唯", teamId: "newyear", label: "伊藤苍唯", tag: "新年3区新纪录", isNewYear: true, clubLabel: "富士通", clubColor: "#C2185B", photo: "./assets/ny-alumni/ito-aoi.jpg" },
  { targetId: "newyear::平林清澄", teamId: "newyear", label: "平林清澄", tag: "25届国学院 · 新年2区", isNewYear: true, clubLabel: "Logisteed", clubColor: "#E65100", photo: "./assets/ny-alumni/hirabayashi-kiyoto.jpg" },
  { targetId: "newyear::山川拓马", teamId: "newyear", label: "山川拓马", tag: "26届驹泽 · 丰田5区", isNewYear: true, clubLabel: "丰田", clubColor: "#DC1428", photo: "./assets/ny-alumni/yamakawa-takuma.jpg" },
  { targetId: "newyear::山口智规", teamId: "newyear", label: "山口智规", tag: "26届早大 · SG5区", isNewYear: true, clubLabel: "SG控股", clubColor: "#007C91", photo: "./assets/ny-alumni/yamaguchi-tomonori.jpg" },
  { targetId: "newyear::盐出翔太", teamId: "newyear", label: "盐出翔太", tag: "26届青学 · 旭化成", isNewYear: true, clubLabel: "旭化成", clubColor: "#0B4F8A", photo: "./assets/ny-alumni/shiode-shota.jpg" },
  { targetId: "newyear::青木瑠郁", teamId: "newyear", label: "青木瑠郁", tag: "26届国学院 · 住友", isNewYear: true, clubLabel: "住友电工", clubColor: "#0055A4", photo: "./assets/ny-alumni/aoki-rui.jpg" },
];

let _supportersExpanded = false;
let _mapCheerCollapsed = window.innerWidth <= 640;
let _mapCheerExpandedList = false;
let _cheerTab = "team";
let _mapCheerTab = "team";
let _cheerTeamPick = "";
let _cheerAthPickTeam = "waseda";
let _cheerAthPickName = "";
let _cheerStaticData = { hint: "", items: [] };
let _cheerLiveCounts = { teams: {}, athletes: [], ok: false };
let _cheerToastText = "";
let _cheerToastTimer = null;

function findAthletePhotoUrl(teamId, label) {
  const curated = CURATED_ATHLETES.find((c) => c.targetId === `${teamId}::${label}` || (c.teamId === teamId && c.label === label));
  if (curated?.photo) return curated.photo;
  if (teamId === "newyear") return "";
  const list = state.athletes?.teams?.[teamId] || [];
  const norm = (s) => String(s || "").replace(/[\s　]+/g, "");
  const t = norm(label);
  const hit = list.find((a) => a.name === label || a.jpName === label || norm(a.name) === t || norm(a.jpName) === t);
  return hit?.photo || "";
}

const GENERIC_MOTO_MEMES = [
  "🏍️ 拧满油门冲上箱根山！+1",
  "💨 别查了，纯粹靠脚力超车 +1",
  "🔥 绶带已稳稳交接！冲冲冲 +1",
  "⛰️ 爬坡模式已启动，全速前进 +1",
];

const TEAM_MEMES = {
  aoyama: ["🏍️ 黑田式拧油门！箱根5区禁摩警告 +1", "💚 原晋「XX大作战」已加载！明天6区起飞 +1"],
  waseda: ["👓 山之名侦探推眼镜加速！查查骑摩托没 +1", "🏆 臙脂军团19年往路冠军！引擎全开 +1"],
  chuo: ["🔥 3区三连区间赏！C手势起飞 +1", "⚪ 白红快车驶入箱根！+1"],
  kokugakuin: ["💜 葡萄紫山神觉醒！连超5校不刹车 +1", "👑 新年强豪再冲总冠军！+1"],
  juntendo: ["🔵 顺大黑马涡轮启动！往路第4紧追 +1", "⚡ 小林5区#3！下坡稳住别超速 +1"],
  teikyo: ["🔥 帝京红军永不言弃！+1", "💪 楠冈2区狂飙，明天继续咬死前排 +1"],
  kanagawa: ["🌊 神奈川海风顺风加持！稳居前7 +1", "⛵ 湘南海岸主场 Buff 生效 +1"],
  josai: ["🟡 城西1区闪电出鞘！+1", "⚡ 山の妖精记忆还在燃烧 +1"],
  soka: ["🦁 创价4区蓝潮破风！区间赏加持 +1", "🔵 7人连超引擎轰鸣中 +1"],
  yamanashi: ["🏔️ 山梨留学生涡轮增压！+1", "💙 蓝白战车全速前进 +1"],
  nihon: ["🌸 日大樱花快车启动！+1", "🔥 明天复路再抢一个种子席 +1"],
  hosei: ["🟠 橙军复路反击战！+1", "⚡ 咬住集团，直冲大手町 +1"],
  daito: ["🟢 大东小钢炮加速中！+1", "🔥 绿衫山路老牌劲旅 +1"],
  komazawa: ["💜 大八木名言：男だろ！给我顶上去！+1", "🔥 紫军复路大反攻引擎启动 +1"],
  tokai: ["🌊 东海海神队蓄力中！+1", "💨 蓝白风暴再席卷箱根 +1"],
  chuogakuin: ["⚡ 中央学院稳定巡航！+1", "🔥 种子席保卫战开打 +1"],
  nodai: ["🌱 东农大「大根踊り」萝卜舞 Buff +1", "🥕 举起白萝卜全员加速 +1"],
  nittai: ["🏃 日体大传统铁军！连续出战记录续写中 +1", "💪 稳扎稳打冲回大手町 +1"],
  senshu: ["🟢 专修绿衫冲锋！每一棒都不放弃 +1", "🔥 逆风也要把绶带传递到底 +1"],
  "kanto-gakusei": ["🌟 关东学生联队：一个人的孤勇者！+1", "❤️ 不算总成绩，但每一步都算传奇 +1"],
  toyo: ["❤️ 铁绀魂！带伤把绶带送到芦之湖 +1", "💧 1秒都不浪费，东洋明天加油！+1"],
};

const HAKONE_FORTUNES = [
  { badge: "上上签", text: "你支持的主队明天 6 区下坡刹车极稳，至少连超 2 校！" },
  { badge: "禁摩签", text: "往路 5 区已收官，明天 6 区下山请勿超速骑摩托 🏍️" },
  { badge: "侦探签", text: "山之名侦探推眼镜 Buff 已生效，一眼看穿对手配速 👓" },
  { badge: "铁绀签", text: "铁绀魂永不熄灭，再难的坡咬牙也能送到大手町 ❤️" },
  { badge: "男儿签", text: "大八木监督喊话「男だろ！」，你的主队明天必然反击 💜" },
  { badge: "萝卜签", text: "东农大白萝卜摇摆加油生效，看比赛自带BGM 🌱" },
  { badge: "强风签", text: "你喜欢跑步吗？阿走和清濑正在大手町等你冲线 💧" },
  { badge: "C位签", text: "本间飒三连赏气运护体，明天三连超不是梦 🔥" },
  { badge: "种子签", text: "你押的队伍明早稳稳杀入前 10 种子线，明年免预选赛！" },
  { badge: "热饮签", text: "冬天看驿传别忘了喝杯热饮，顺手给主队点 +1 召唤小摩托 ☕" },
];

let _cheerFortune = null;
let _cheerComboCount = 0;
let _cheerAchieveShown = false;

function getCheerMemeText(kind, targetId, teamId, label) {
  const id = String(targetId || "");
  if (id.includes("黑田朝日")) return "🏍️ 黑田式拧油门！箱根5区禁摩警告 +1";
  if (id.includes("工藤慎作")) return "👓 山之名侦探推眼镜加速！查查骑摩托没 +1";
  if (id.includes("林柚杏")) return "❤️ 铁绀魂！带伤把绶带送到芦之湖 +1";
  if (id.includes("本间飒")) return "🔥 3区三连区间赏！C手势起飞 +1";
  if (id.includes("太田苍生")) return "⚡ 新年再起跑！黑田同款摩托借我骑骑 +1";
  if (id.includes("伊藤苍唯")) return "💨 富士通3区新纪录引擎点火！+1";
  if (id.includes("平林清澄")) return "🧡 25届国学院王牌，稳稳巡航 +1";
  const pool = TEAM_MEMES[teamId] || GENERIC_MOTO_MEMES;
  const pick = pool[Math.floor(Math.random() * pool.length)];
  return kind === "athlete" && label ? `${label} · ${pick}` : pick;
}

function showCheerAchieveBanner(text) {
  const el = document.createElement("div");
  el.className = "cheer-achieve-banner";
  el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3700);
}

let _motoParadeCooldown = 0;

function launchMotoParade(customText = "") {
  const now = Date.now();
  if (now - _motoParadeCooldown < 2400) return;
  _motoParadeCooldown = now;
  showCheerAchieveBanner(customText || "🚨 箱根交警播报：5区车队巡游出发！各位山神靠边熄火 🏍️💨");
  for (let i = 0; i < 5; i++) {
    setTimeout(() => {
      const m = document.createElement("div");
      m.className = "parade-moto";
      m.textContent = "🏍️";
      m.style.bottom = `${72 + (i % 3) * 34}px`;
      m.setAttribute("aria-hidden", "true");
      document.body.appendChild(m);
      setTimeout(() => m.remove(), 2200);
    }, i * 190);
  }
}

let _motoEggTaps = [];

function setupSealEasterEgg() {
  // 隐藏彩蛋入口已移至热度榜榜首进度条右侧的领跑小摩托（.sup-bar-moto 连点 3 下触发）
}

function handleLeadingMotoTap(el) {
  const now = Date.now();
  _motoEggTaps = _motoEggTaps.filter((t) => now - t < 2400);
  _motoEggTaps.push(now);
  if (_motoEggTaps.length >= 3) {
    _motoEggTaps = [];
    launchMotoParade("🚨 隐藏彩蛋：抓到你狂点领跑小摩托！车队巡游出发 🏍️💨");
    return;
  }
  const rect = el?.getBoundingClientRect?.();
  const pop = document.createElement("div");
  pop.className = "cheer-meme-pop";
  pop.textContent = _motoEggTaps.length === 1 ? "🏍️ 嘀嘀！箱根5区慢点按" : "🏍️ 油门拉满！再按一下试试";
  pop.style.left = `${Math.max(90, Math.min(window.innerWidth - 90, rect ? rect.left : window.innerWidth / 2))}px`;
  pop.style.top = `${Math.max(60, rect ? rect.top - 10 : window.innerHeight / 2)}px`;
  document.body.appendChild(pop);
  setTimeout(() => pop.remove(), 1400);
}

function triggerCheerMotoFx(anchorEl, kind, targetId, teamId, label) {
  try {
    _cheerComboCount += 1;
    if (_cheerComboCount >= 3 && !_cheerAchieveShown) {
      _cheerAchieveShown = true;
      setTimeout(() => {
        showCheerAchieveBanner("🚨 箱根交警通报：连飙 3 辆小摩托！解锁「箱根山车神」称号 🏍️💨");
      }, 450);
    }
    // Wait one tick so optimistic renderCheerBoards() completes before attaching zipping moto inside the new DOM track
    setTimeout(() => {
      try {
        const selector = `[data-cheer-id="${CSS.escape(targetId)}"], [data-mco-cheer-id="${CSS.escape(targetId)}"]`;
        const matches = document.querySelectorAll(selector);
        const targets = matches.length ? matches : (anchorEl ? [anchorEl] : []);
        for (const el of targets) {
          const track = el.closest(".sup-rank-row, .mco-row")?.querySelector(".sup-bar-track, .mco-bar");
          if (track) {
            const zip = document.createElement("span");
            zip.className = "cheer-moto-zip";
            zip.textContent = "🏍️";
            zip.setAttribute("aria-hidden", "true");
            track.appendChild(zip);
            setTimeout(() => zip.remove(), 950);
          }
        }
      } catch { /* ignore */ }
    }, 20);
    const rect = anchorEl?.getBoundingClientRect?.();
    const pop = document.createElement("div");
    pop.className = "cheer-meme-pop";
    pop.textContent = getCheerMemeText(kind, targetId, teamId, label);
    const left = rect ? Math.min(window.innerWidth - 155, Math.max(155, rect.left + rect.width / 2)) : window.innerWidth / 2;
    const top = rect ? Math.max(56, rect.top - 10) : window.innerHeight * 0.45;
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
    document.body.appendChild(pop);
    setTimeout(() => pop.remove(), 2200);
  } catch { /* ignore */ }
}

function getCheerCstDate() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}
function getCheerStore() {
  try {
    const raw = localStorage.getItem(`hakone2027_cheered_${getCheerCstDate()}`);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}
function hasCheeredToday(kind, targetId) {
  return Boolean(getCheerStore()[`${kind}:${targetId}`]);
}
function markCheeredToday(kind, targetId) {
  try {
    const key = `hakone2027_cheered_${getCheerCstDate()}`;
    const store = getCheerStore();
    store[`${kind}:${targetId}`] = 1;
    localStorage.setItem(key, JSON.stringify(store));
  } catch { /* ignore */ }
}
function getAthleteHeat(targetId) {
  const hit = (_cheerLiveCounts.athletes || []).find((a) => a.targetId === targetId);
  return hit ? Number(hit.votes) || 0 : 0;
}
function showCheerToast(msg) {
  _cheerToastText = msg;
  clearTimeout(_cheerToastTimer);
  renderCheerBoards();
  _cheerToastTimer = setTimeout(() => {
    _cheerToastText = "";
    renderCheerBoards();
  }, 3200);
}

function buildUnifiedTeamRows() {
  const coffeeMap = new Map();
  const getHeat = (it) => Number(it.heat ?? it.amount) || 0;
  for (const it of (_cheerStaticData.items || [])) {
    if (!it.teamId || !getHeat(it)) continue;
    const prev = coffeeMap.get(it.teamId) || { coffeeHeat: 0, handles: [], teamShort: it.teamShort || "" };
    prev.coffeeHeat += getHeat(it);
    if (it.name) prev.handles.push(it.name);
    if (!prev.teamShort && it.teamShort) prev.teamShort = it.teamShort;
    coffeeMap.set(it.teamId, prev);
  }
  const standings = Array.isArray(state.liveStatus?.standings) ? state.liveStatus.standings : [];
  const rankMap = new Map(standings.map((s) => [s.teamId, Number(s.rank) || 99]));
  const awardsMap = new Map();
  for (const aw of (state.liveStatus?.legAwards || [])) {
    if (!aw?.teamId) continue;
    const list = awardsMap.get(aw.teamId) || [];
    list.push(aw.leg);
    awardsMap.set(aw.teamId, list);
  }
  const allTeamIds = new Set([
    ...state.teams.map((t) => t.id),
    ...coffeeMap.keys(),
  ]);
  const rows = [];
  for (const tid of allTeamIds) {
    const tm = state.teamMap.get(tid);
    if (!tm) continue;
    const cf = coffeeMap.get(tid) || { coffeeHeat: 0, handles: [], teamShort: tm.shortName };
    const freeVotes = Number(_cheerLiveCounts.teams?.[tid]) || 0;
    const raceRank = rankMap.get(tid) || 99;
    const awardLegs = awardsMap.get(tid) || [];
    const raceBase = (raceRank <= 10 ? (11 - raceRank) * 10 : 0) + awardLegs.length * 20;
    const totalHeat = raceBase + cf.coffeeHeat + freeVotes;
    rows.push({
      teamId: tid,
      teamShort: tm.shortName || cf.teamShort || tid,
      color: tm.tasuki?.primary || "#D97706",
      fg: tm.tasuki?.textOnColor || "#FFFFFF",
      handleText: cf.handles.join(" / "),
      awardLegs,
      raceBase,
      coffeeHeat: cf.coffeeHeat,
      freeVotes,
      totalHeat,
      raceRank,
    });
  }
  rows.sort((a, b) => b.totalHeat - a.totalHeat || a.raceRank - b.raceRank);
  return rows;
}

function buildUnifiedAthleteRows() {
  const map = new Map();
  for (const item of CURATED_ATHLETES) {
    map.set(item.targetId, { ...item, votes: 0 });
  }
  for (const row of (_cheerLiveCounts.athletes || [])) {
    const prev = map.get(row.targetId);
    if (prev) {
      prev.votes = Number(row.votes) || 0;
      if (row.label) prev.label = row.label;
    } else {
      map.set(row.targetId, {
        targetId: row.targetId,
        teamId: row.teamId,
        label: row.label,
        tag: "",
        votes: Number(row.votes) || 0,
      });
    }
  }
  const arr = [...map.values()];
  const curatedOrder = new Map(CURATED_ATHLETES.map((c, i) => [c.targetId, i]));
  arr.sort((a, b) => {
    if (b.votes !== a.votes) return b.votes - a.votes;
    const ia = curatedOrder.has(a.targetId) ? curatedOrder.get(a.targetId) : 999;
    const ib = curatedOrder.has(b.targetId) ? curatedOrder.get(b.targetId) : 999;
    return ia - ib;
  });
  return arr;
}

let _cheerPulseKey = "";
let _cheerPulseTimer = null;

async function submitCheer(kind, targetId, label, teamId, opts = {}) {
  const { silent = false } = opts;
  if (!kind || !targetId || !teamId) return { ok: false };
  if (hasCheeredToday(kind, targetId)) {
    if (!silent) showCheerToast(`今日已为「${label}」打过 Call 啦`);
    return { ok: true, alreadyVoted: true };
  }
  markCheeredToday(kind, targetId);

  // Optimistic 0ms +1 update
  const prevTeams = { ...(_cheerLiveCounts.teams || {}) };
  const prevAthletes = Array.isArray(_cheerLiveCounts.athletes)
    ? _cheerLiveCounts.athletes.map((a) => ({ ...a }))
    : [];
  if (kind === "team") {
    _cheerLiveCounts.teams = {
      ...(_cheerLiveCounts.teams || {}),
      [targetId]: (Number(_cheerLiveCounts.teams?.[targetId]) || 0) + 1,
    };
  } else {
    const nextAths = prevAthletes.map((a) => ({ ...a }));
    const hit = nextAths.find((a) => a.targetId === targetId);
    if (hit) hit.votes = (Number(hit.votes) || 0) + 1;
    else nextAths.push({ targetId, label, teamId, votes: 1 });
    _cheerLiveCounts.athletes = nextAths;
  }
  _cheerPulseKey = `${kind}:${targetId}`;
  clearTimeout(_cheerPulseTimer);
  _cheerPulseTimer = setTimeout(() => { _cheerPulseKey = ""; }, 500);
  if (!silent) showCheerToast(`🔥 已为「${label}」+1 热度！`);
  else renderCheerBoards();

  try {
    const r = await fetch(CHEER_API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, targetId, label, teamId }),
    });
    if (!r.ok) {
      if (!silent) showCheerToast(`热度已本地 +1，云端同步稍后重试（${r.status}）`);
      return { ok: false };
    }
    const data = await r.json();
    if (data?.ok) {
      _cheerLiveCounts = {
        teams: data.teams || {},
        athletes: Array.isArray(data.athletes) ? data.athletes : [],
        ok: true,
      };
      if (!silent && data.alreadyVoted) {
        showCheerToast(`今日已为「${label}」助力过啦，已同步最新总热度`);
      } else {
        renderCheerBoards();
      }
      return data;
    }
    if (!silent) showCheerToast("暂未连上实时热度库，已保留本地 +1");
    return { ok: false };
  } catch {
    if (!silent) showCheerToast("暂未连上实时热度库，已保留本地 +1");
    return { ok: false };
  }
}

const CHEER_SQUAD_MEMES = {
  waseda: { flag: "W", sign: "禁摩", chant: "小摩托开道!" },
  aoyama: { flag: "青", sign: "王者", chant: "绿衫卫冕!" },
  chuo: { flag: "C", sign: "真红", chant: "高速冲刺!" },
  komazawa: { flag: "駒", sign: "逆袭", chant: "藤色反击!" },
  kokugakuin: { flag: "國", sign: "夺冠", chant: "紫白加速!" },
  juntendo: { flag: "順", sign: "冲!", chant: "红白向前!" },
  nodai: { flag: "農", sign: "萝卜", chant: "大根舞起!" },
  toyo: { flag: "鉄", sign: "1秒", chant: "铁绀坚持!" },
};

function renderCheerSquad(rankIdx, teamColor, teamId, opts = {}) {
  const count = rankIdx === 0 ? 3 : (rankIdx === 1 ? 2 : (rankIdx === 2 ? 1 : 0));
  if (count === 0) return "";
  const compact = Boolean(opts.compact);
  const col = escapeHtml(teamColor || "#D70016");
  const meta = CHEER_SQUAD_MEMES[teamId] || { flag: "冲", sign: "冲!", chant: "全员打Call!" };
  const flagTxt = escapeHtml(meta.flag);
  const signTxt = escapeHtml(meta.sign);

  const fanFlag = `<svg class="cheer-fan-svg is-flag" viewBox="0 0 32 34" aria-hidden="true">
    <line x1="25" y1="26" x2="27.5" y2="3.5" stroke="#78350F" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M27.3 4.2 L16.2 6.8 L17.6 13.8 L26.5 11.9 Z" fill="${col}" stroke="rgba(255,255,255,0.85)" stroke-width="0.9"/>
    <text x="21.6" y="10.8" text-anchor="middle" font-size="6.1" font-weight="900" fill="#FFFFFF" font-family="sans-serif">${flagTxt}</text>
    <circle cx="11.5" cy="14" r="5" fill="#FDE6C4" stroke="#78350F" stroke-width="0.8"/>
    <path d="M6.7 12.6 Q11.5 9.8 16.3 12.6" fill="none" stroke="${col}" stroke-width="2" stroke-linecap="round"/>
    <circle cx="9.8" cy="14.5" r="0.75" fill="#1F2937"/>
    <circle cx="13.2" cy="14.5" r="0.75" fill="#1F2937"/>
    <path d="M10.1 16.4 Q11.5 17.6 12.9 16.4" fill="none" stroke="#9A3412" stroke-width="0.8" stroke-linecap="round"/>
    <rect x="7.8" y="19.2" width="7.4" height="8.6" rx="3" fill="${col}" stroke="rgba(255,255,255,0.8)" stroke-width="0.8"/>
    <path d="M14.8 21 L25.6 19.6" stroke="#FDE6C4" stroke-width="2.1" stroke-linecap="round"/>
    <path d="M8.2 21.2 L4.8 24.4" stroke="#FDE6C4" stroke-width="2.1" stroke-linecap="round"/>
    <line x1="9.6" y1="27.8" x2="8.8" y2="32.2" stroke="#334155" stroke-width="2.1" stroke-linecap="round"/>
    <line x1="13.4" y1="27.8" x2="14.3" y2="32.2" stroke="#334155" stroke-width="2.1" stroke-linecap="round"/>
  </svg>`;

  const fanPom = `<svg class="cheer-fan-svg is-pom" viewBox="0 0 32 34" aria-hidden="true">
    <path d="M11 19 L5.6 11.4" stroke="#FDE6C4" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M21 19 L26.4 11.4" stroke="#FDE6C4" stroke-width="2.2" stroke-linecap="round"/>
    <circle cx="5.2" cy="9.4" r="4.2" fill="#F59E0B"/>
    <circle cx="5.2" cy="9.4" r="2.2" fill="#FEF3C7"/>
    <circle cx="26.8" cy="9.4" r="4.2" fill="${col}"/>
    <circle cx="26.8" cy="9.4" r="2.2" fill="rgba(255,255,255,0.75)"/>
    <circle cx="16" cy="13.4" r="5" fill="#FDE6C4" stroke="#78350F" stroke-width="0.8"/>
    <path d="M11.2 12.1 Q16 9.3 20.8 12.1" fill="none" stroke="${col}" stroke-width="1.9" stroke-linecap="round"/>
    <path d="M13.6 13.7 L14.8 13.1" stroke="#1F2937" stroke-width="0.9" stroke-linecap="round"/>
    <path d="M17.2 13.1 L18.4 13.7" stroke="#1F2937" stroke-width="0.9" stroke-linecap="round"/>
    <path d="M14.5 15.7 Q16 17.3 17.5 15.7" fill="none" stroke="#B91C1C" stroke-width="0.9" stroke-linecap="round"/>
    <rect x="12.1" y="18.6" width="7.8" height="8.4" rx="3" fill="${col}" stroke="rgba(255,255,255,0.8)" stroke-width="0.8"/>
    <line x1="14.1" y1="27" x2="12.2" y2="31.5" stroke="#334155" stroke-width="2.1" stroke-linecap="round"/>
    <line x1="17.9" y1="27" x2="19.8" y2="31.5" stroke="#334155" stroke-width="2.1" stroke-linecap="round"/>
  </svg>`;

  const fanSign = `<svg class="cheer-fan-svg is-sign" viewBox="0 0 32 34" aria-hidden="true">
    <circle cx="4.5" cy="4.2" r="1.1" fill="#F59E0B"/>
    <circle cx="27.5" cy="4.6" r="1.1" fill="#F59E0B"/>
    <rect x="5" y="1.8" width="22" height="10.4" rx="2.6" fill="#FFFDF5" stroke="#D97706" stroke-width="1.3"/>
    <text x="16" y="9.1" text-anchor="middle" font-size="6.8" font-weight="900" fill="#1F2937" font-family="sans-serif">${signTxt}</text>
    <line x1="10.5" y1="12.2" x2="11.2" y2="19.2" stroke="#FDE6C4" stroke-width="2" stroke-linecap="round"/>
    <line x1="21.5" y1="12.2" x2="20.8" y2="19.2" stroke="#FDE6C4" stroke-width="2" stroke-linecap="round"/>
    <circle cx="16" cy="17.2" r="4.4" fill="#FDE6C4" stroke="#78350F" stroke-width="0.75"/>
    <circle cx="14.5" cy="17.6" r="0.65" fill="#1F2937"/>
    <circle cx="17.5" cy="17.6" r="0.65" fill="#1F2937"/>
    <path d="M14.9 19.2 Q16 20.1 17.1 19.2" fill="none" stroke="#9A3412" stroke-width="0.75" stroke-linecap="round"/>
    <rect x="12.4" y="21.4" width="7.2" height="6.8" rx="2.6" fill="${col}" stroke="rgba(255,255,255,0.8)" stroke-width="0.75"/>
    <line x1="14.2" y1="28.2" x2="13.4" y2="32.2" stroke="#334155" stroke-width="2" stroke-linecap="round"/>
    <line x1="17.8" y1="28.2" x2="18.6" y2="32.2" stroke="#334155" stroke-width="2" stroke-linecap="round"/>
  </svg>`;

  const fans = [fanFlag, fanPom, fanSign].slice(0, count).join("");
  if (compact) {
    return `<div class="mco-cheer-stage is-rank-${rankIdx + 1}" aria-hidden="true">${fans}</div>`;
  }
  return `<div class="sup-cheer-stage is-rank-${rankIdx + 1}" aria-hidden="true">
    <div class="sup-cheer-fans">${fans}</div>
    <span class="sup-cheer-chant">📣 ${escapeHtml(meta.chant)}</span>
  </div>`;
}

function renderCheerBoards() {
  const wall = $("supporters-wall");
  const mini = $("live-lb-supporters-mini");
  const overlay = $("map-cheer-overlay");
  if (!wall && !mini && !overlay) return;

  const teamRows = buildUnifiedTeamRows();
  const athRows = buildUnifiedAthleteRows();
  const others = (_cheerStaticData.items || []).filter((it) => !(it.teamShort && Number(it.heat ?? it.amount) > 0));
  const medalOf = (idx) => (idx === 0 ? "🥇" : (idx === 1 ? "🥈" : (idx === 2 ? "🥉" : String(idx + 1))));

  if (wall) {
    const maxTeamHeat = Math.max(1, teamRows[0]?.totalHeat || 1);
    const maxAthHeat = Math.max(1, athRows[0]?.votes || 1);
    let listHtml = "";
    let extraBarHtml = "";

    if (_cheerTab === "team") {
      const limit = _supportersExpanded ? teamRows.length : 6;
      const visible = teamRows.slice(0, limit);
      const rows = visible.map((it, idx) => {
        const tm = state.teamMap.get(it.teamId);
        const iconHtml = tm ? renderUniformSvg(tm, { size: "xs", showTasuki: false }) : "";
        const pct = it.totalHeat > 0 ? Math.max(12, Math.round((it.totalHeat / maxTeamHeat) * 100)) : 4;
        const cheered = hasCheeredToday("team", it.teamId);
        const awardTxt = it.awardLegs?.length ? `${it.awardLegs.join("/")}区赏` : "";
        const rankTxt = it.raceRank < 99 ? `往路第${it.raceRank}` : "";
        const subParts = [it.handleText, [rankTxt, awardTxt].filter(Boolean).join("·")].filter(Boolean);
        const subLabel = subParts[0] || "";
        const cheerStageHtml = it.totalHeat > 0 ? renderCheerSquad(idx, it.color, it.teamId) : "";
        return `
          <div class="sup-rank-row ${idx === 0 && it.totalHeat > 0 ? "is-top1" : ""}">
            <div class="sup-rank-top">
              <span class="sup-rank-medal">${it.totalHeat > 0 ? medalOf(idx) : idx + 1}</span>
              ${iconHtml}
              <span class="supporter-team-pill" style="background:${escapeHtml(it.color)};color:${escapeHtml(it.fg)}">${escapeHtml(it.teamShort)}</span>
              <span class="sup-rank-handle">${escapeHtml(subLabel)}</span>
              <span class="sup-rank-heat ${_cheerPulseKey === `team:${it.teamId}` ? "is-pulsing" : ""}">${it.totalHeat} 热度</span>
              <button type="button" class="sup-cheer-btn ${cheered ? "is-cheered" : ""}" data-cheer-kind="team" data-cheer-id="${escapeHtml(it.teamId)}" data-cheer-team="${escapeHtml(it.teamId)}" data-cheer-label="${escapeHtml(it.teamShort)}" ${cheered ? "disabled" : ""}>${cheered ? "✓ 已顶" : "🔥 +1"}</button>
            </div>
            ${cheerStageHtml}
            <div class="sup-bar-track" aria-hidden="true">
              <div class="sup-bar-fill" style="width:${pct}%;background:${escapeHtml(it.color)}">${idx === 0 && it.totalHeat > 0 ? `<span class="sup-bar-moto">🏍️</span>` : ""}</div>
            </div>
          </div>
        `;
      }).join("");
      const moreBtn = teamRows.length > 6
        ? `<button type="button" class="supporters-more-btn" data-toggle-supporters>${_supportersExpanded ? "收起 ▴" : `展开全部 ${teamRows.length} 校 ▾`}</button>`
        : "";
      listHtml = rows + moreBtn;

      const activeTeamPick = _cheerTeamPick && state.teamMap.has(_cheerTeamPick)
        ? _cheerTeamPick
        : (state.myTeamId && state.teamMap.has(state.myTeamId) ? state.myTeamId : (state.teams[0]?.id || "waseda"));
      _cheerTeamPick = activeTeamPick;
      const pickTeamCheered = hasCheeredToday("team", activeTeamPick);
      const teamOpts = [...state.teams].map((t) => `<option value="${escapeHtml(t.id)}" ${t.id === activeTeamPick ? "selected" : ""}>${escapeHtml(t.name)}</option>`).join("");
      extraBarHtml = `
        <div class="sup-add-bar">
          <select id="sup-team-select" aria-label="选择要应援的大学">${teamOpts}</select>
          <button type="button" id="sup-team-submit" class="sup-add-submit ${pickTeamCheered ? "is-cheered" : ""}" ${pickTeamCheered ? "disabled" : ""}>${pickTeamCheered ? "✓ 今日已顶" : "🔥 顶TA +1"}</button>
        </div>
      `;
    } else {
      const limit = _supportersExpanded ? athRows.length : 6;
      const visible = athRows.slice(0, limit);
      const rows = visible.map((it, idx) => {
        const isNY = Boolean(it.isNewYear || it.teamId === "newyear");
        const tm = !isNY ? state.teamMap.get(it.teamId) : null;
        const col = it.clubColor || tm?.tasuki?.primary || "#334155";
        const fg = tm?.tasuki?.textOnColor || "#FFFFFF";
        const pillText = it.clubLabel || tm?.shortName || it.teamId;
        const photoUrl = findAthletePhotoUrl(it.teamId, it.label);
        const avatarHtml = photoUrl
          ? `<img class="sup-ath-avatar" src="${escapeHtml(photoUrl)}" alt="${escapeHtml(it.label)}" style="border-color:${escapeHtml(col)}" loading="lazy" />`
          : `<span class="sup-ath-avatar-fallback" style="background:${escapeHtml(col)}">${escapeHtml(String(it.label || "").slice(0, 1))}</span>`;
        const pct = it.votes > 0 ? Math.max(12, Math.round((it.votes / maxAthHeat) * 100)) : 4;
        const cheered = hasCheeredToday("athlete", it.targetId);
        const nameHtml = isNY
          ? `<span class="sup-runner-link" style="cursor:default;text-decoration:none">${escapeHtml(it.label)}</span>`
          : `<button type="button" class="sup-runner-link" data-open-cheer-ath-team="${escapeHtml(it.teamId)}" data-open-cheer-ath-name="${escapeHtml(it.label)}">${escapeHtml(it.label)}</button>`;
        const badgeHtml = isNY
          ? `<span class="sup-club-pill" style="background:${escapeHtml(col)}">${escapeHtml(pillText)}</span>`
          : `<span class="supporter-team-pill" style="background:${escapeHtml(col)};color:${escapeHtml(fg)}">${escapeHtml(pillText)}</span>`;
        const cheerStageHtml = it.votes > 0 ? renderCheerSquad(idx, col, it.teamId) : "";
        return `
          <div class="sup-rank-row ${idx === 0 && it.votes > 0 ? "is-top1" : ""}">
            <div class="sup-rank-top">
              <span class="sup-rank-medal">${it.votes > 0 ? medalOf(idx) : "·"}</span>
              ${avatarHtml}
              ${nameHtml}
              ${badgeHtml}
              <span class="sup-runner-tag">${escapeHtml(it.tag || "")}</span>
              <span class="sup-rank-heat ${_cheerPulseKey === `athlete:${it.targetId}` ? "is-pulsing" : ""}">${it.votes} 热度</span>
              <button type="button" class="sup-cheer-btn ${cheered ? "is-cheered" : ""}" data-cheer-kind="athlete" data-cheer-id="${escapeHtml(it.targetId)}" data-cheer-team="${escapeHtml(it.teamId)}" data-cheer-label="${escapeHtml(it.label)}" ${cheered ? "disabled" : ""}>${cheered ? "✓ 已顶" : "🔥 +1"}</button>
            </div>
            ${cheerStageHtml}
            <div class="sup-bar-track" aria-hidden="true">
              <div class="sup-bar-fill" style="width:${pct}%;background:${escapeHtml(col)}">${idx === 0 && it.votes > 0 ? `<span class="sup-bar-moto">🏍️</span>` : ""}</div>
            </div>
          </div>
        `;
      }).join("");
      const moreBtn = athRows.length > 6
        ? `<button type="button" class="supporters-more-btn" data-toggle-supporters>${_supportersExpanded ? "收起 ▴" : `展开全部 ${athRows.length} 位明星选手 ▾`}</button>`
        : "";
      listHtml = rows + moreBtn;

      const pickTeamOpts = [...state.teams].map((t) => `<option value="${escapeHtml(t.id)}" ${t.id === _cheerAthPickTeam ? "selected" : ""}>${escapeHtml(t.shortName)}</option>`).join("");
      const pickList = state.athletes?.teams?.[_cheerAthPickTeam] || [];
      const activeAthName = pickList.some((a) => a.name === _cheerAthPickName)
        ? _cheerAthPickName
        : (pickList[0]?.name || "");
      _cheerAthPickName = activeAthName;
      const pickAthCheered = activeAthName ? hasCheeredToday("athlete", `${_cheerAthPickTeam}::${activeAthName}`) : false;
      const pickAthOpts = pickList.length
        ? pickList.map((a) => `<option value="${escapeHtml(a.name)}" ${a.name === activeAthName ? "selected" : ""}>${escapeHtml(`${a.role === "starter" && a.leg ? `${a.leg}区 ` : ""}${a.name}`)}</option>`).join("")
        : `<option value="">加载名单中…</option>`;
      extraBarHtml = `
        <div class="sup-add-bar sup-add-bar-ath">
          <select id="sup-ath-team-select" aria-label="选择大学">${pickTeamOpts}</select>
          <select id="sup-ath-name-select" aria-label="选择任意参赛选手">${pickAthOpts}</select>
          <button type="button" id="sup-ath-submit" class="sup-add-submit ${pickAthCheered ? "is-cheered" : ""}" ${(!activeAthName || pickAthCheered) ? "disabled" : ""}>${pickAthCheered ? "✓ 已顶" : "🔥 顶TA"}</button>
        </div>
      `;
    }

    const othersHtml = others.length && _cheerTab === "team"
      ? `<div class="sup-others">${others.map((it) => `<div class="supporter-chip"><span class="supporter-name">${escapeHtml(it.name || "热心跑友")}</span>${it.note ? `<span class="supporter-note">${escapeHtml(it.note)}</span>` : ""}</div>`).join("")}</div>`
      : "";

    wall.innerHTML = `
      <div class="supporters-head">
        <div class="sup-tabs-wrap" role="tablist" aria-label="应援热度榜单切换">
          <button type="button" class="sup-tab-btn ${_cheerTab === "team" ? "is-active" : ""}" data-sup-tab="team" role="tab" aria-selected="${_cheerTab === "team"}">🏫 大学热度榜</button>
          <button type="button" class="sup-tab-btn ${_cheerTab === "athlete" ? "is-active" : ""}" data-sup-tab="athlete" role="tab" aria-selected="${_cheerTab === "athlete"}">🏃 明星选手榜</button>
        </div>
        <button class="tip-inline-btn" type="button" data-open-tip="supporters-wall" aria-haspopup="dialog" aria-controls="tip-modal">☕ 热咖啡助力 →</button>
      </div>
      <div class="sup-moto-hint"><span>点 +1 召唤箱根山小摩托 🏍️ · 每日每校/每人免费 +1</span></div>
      <div class="sup-rank-list">${listHtml}</div>
      ${extraBarHtml}
      <div class="sup-fortune-row">
        <button type="button" class="sup-fortune-btn" id="sup-fortune-btn">🎲 ${_cheerFortune ? "再抽一签" : "顺手抽一签（明日复路玄学）"}</button>
        ${_cheerFortune ? `<div class="sup-fortune-card"><span class="sup-fortune-badge">${escapeHtml(_cheerFortune.badge)}</span><span class="sup-fortune-text">${escapeHtml(_cheerFortune.text)}</span></div>` : ""}
      </div>
      ${_cheerToastText ? `<div class="sup-toast" role="status">${escapeHtml(_cheerToastText)}</div>` : ""}
      ${othersHtml}
      ${_cheerStaticData.hint ? `<div class="supporters-hint">${escapeHtml(_cheerStaticData.hint)}</div>` : ""}
    `;
    wall.querySelectorAll("[data-sup-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        _cheerTab = btn.dataset.supTab;
        _supportersExpanded = false;
        renderCheerBoards();
      });
    });
    wall.querySelector("[data-toggle-supporters]")?.addEventListener("click", () => {
      _supportersExpanded = !_supportersExpanded;
      renderCheerBoards();
    });
    wall.querySelectorAll("[data-cheer-kind]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.disabled) return;
        triggerCheerMotoFx(btn, btn.dataset.cheerKind, btn.dataset.cheerId, btn.dataset.cheerTeam, btn.dataset.cheerLabel);
        submitCheer(btn.dataset.cheerKind, btn.dataset.cheerId, btn.dataset.cheerLabel, btn.dataset.cheerTeam);
      });
    });
    wall.querySelectorAll("[data-open-cheer-ath-name]").forEach((btn) => {
      btn.addEventListener("click", () => {
        openAthleteModal(btn.dataset.openCheerAthTeam, btn.dataset.openCheerAthName);
      });
    });
    wall.querySelector("#sup-team-select")?.addEventListener("change", (e) => {
      _cheerTeamPick = e.target.value;
      const btn = wall.querySelector("#sup-team-submit");
      if (btn) {
        const done = hasCheeredToday("team", _cheerTeamPick);
        btn.disabled = done;
        btn.classList.toggle("is-cheered", done);
        btn.textContent = done ? "✓ 今日已顶" : "🔥 顶TA +1";
      }
    });
    wall.querySelector("#sup-team-submit")?.addEventListener("click", (e) => {
      const sel = wall.querySelector("#sup-team-select");
      const tid = sel?.value;
      const tm = state.teamMap.get(tid);
      if (!tid || !tm || hasCheeredToday("team", tid)) return;
      _cheerTeamPick = tid;
      triggerCheerMotoFx(e.currentTarget, "team", tid, tid, tm.shortName);
      submitCheer("team", tid, tm.shortName, tid);
    });
    wall.querySelector("#sup-ath-team-select")?.addEventListener("change", (e) => {
      _cheerAthPickTeam = e.target.value;
      _cheerAthPickName = "";
      renderCheerBoards();
    });
    wall.querySelector("#sup-ath-name-select")?.addEventListener("change", (e) => {
      _cheerAthPickName = e.target.value;
      const btn = wall.querySelector("#sup-ath-submit");
      if (btn) {
        const done = _cheerAthPickName ? hasCheeredToday("athlete", `${_cheerAthPickTeam}::${_cheerAthPickName}`) : true;
        btn.disabled = done;
        btn.classList.toggle("is-cheered", Boolean(_cheerAthPickName) && done);
        btn.textContent = done && _cheerAthPickName ? "✓ 已顶" : "🔥 顶TA";
      }
    });
    wall.querySelector("#sup-ath-submit")?.addEventListener("click", (e) => {
      const nameSel = wall.querySelector("#sup-ath-name-select");
      const nm = nameSel?.value;
      if (!nm) return;
      const targetId = `${_cheerAthPickTeam}::${nm}`;
      if (hasCheeredToday("athlete", targetId)) return;
      _cheerAthPickName = nm;
      triggerCheerMotoFx(e.currentTarget, "athlete", targetId, _cheerAthPickTeam, nm);
      submitCheer("athlete", targetId, nm, _cheerAthPickTeam);
    });
    wall.querySelectorAll(".sup-bar-moto").forEach((m) => {
      m.addEventListener("click", (e) => {
        e.stopPropagation();
        handleLeadingMotoTap(e.currentTarget);
      });
    });
    wall.querySelector("#sup-fortune-btn")?.addEventListener("click", () => {
      let next = HAKONE_FORTUNES[Math.floor(Math.random() * HAKONE_FORTUNES.length)];
      if (_cheerFortune && HAKONE_FORTUNES.length > 1) {
        while (next.text === _cheerFortune.text) {
          next = HAKONE_FORTUNES[Math.floor(Math.random() * HAKONE_FORTUNES.length)];
        }
      }
      _cheerFortune = next;
      renderCheerBoards();
    });
    wall.hidden = false;
  }

  if (mini) {
    const topTeams = teamRows.slice(0, 3);
    if (topTeams.length) {
      const miniHtml = topTeams.map((it) => `<span class="lb-sup-item"><span class="lb-sup-dot" style="background:${escapeHtml(it.color)}"></span>${escapeHtml(it.teamShort)} ${it.totalHeat}</span>`).join(" · ");
      mini.innerHTML = `<span class="lb-sup-items"><span>🔥 应援热度：</span>${miniHtml}</span><button type="button" class="lb-sup-cta" data-open-tip="lb-supporters" aria-haspopup="dialog" aria-controls="tip-modal">顶主队 →</button>`;
      mini.hidden = false;
    } else {
      mini.hidden = true;
    }
  }

  if (overlay) {
    const ovLimit = _mapCheerExpandedList ? (_mapCheerTab === "team" ? teamRows.length : athRows.length) : 3;
    const topTeams = teamRows.slice(0, ovLimit);
    const topAths = athRows.slice(0, ovLimit);
    const totalAvail = _mapCheerTab === "team" ? teamRows.length : athRows.length;
    if (!topTeams.length && !topAths.length) {
      overlay.hidden = true;
    } else {
      overlay.classList.toggle("is-collapsed", _mapCheerCollapsed);
      if (_mapCheerCollapsed) {
        const t1 = topTeams[0];
        overlay.innerHTML = `<button type="button" class="mco-head" data-toggle-mco aria-expanded="false"><span>🔥 应援榜 TOP1 ${escapeHtml(t1 ? `${t1.teamShort} ${t1.totalHeat}` : "打Call")}</span><span aria-hidden="true">▾</span></button>`;
      } else {
        let rowsHtml = "";
        if (_mapCheerTab === "team") {
          const maxH = Math.max(1, topTeams[0]?.totalHeat || 1);
          rowsHtml = topTeams.map((it, idx) => {
            const tm = state.teamMap.get(it.teamId);
            const iconHtml = tm ? renderUniformSvg(tm, { size: "xs", showTasuki: false }) : "";
            const pct = it.totalHeat > 0 ? Math.max(14, Math.round((it.totalHeat / maxH) * 100)) : 5;
            const cheered = hasCheeredToday("team", it.teamId);
            const mcoFans = (it.totalHeat > 0 && idx < 3) ? renderCheerSquad(idx, it.color, it.teamId, { compact: true }) : "";
            return `
              <div class="mco-row">
                <div class="mco-row-top">
                  <span class="mco-medal">${it.totalHeat > 0 ? medalOf(idx) : idx + 1}</span>
                  ${iconHtml}
                  <span class="mco-team">${escapeHtml(it.teamShort)}</span>
                  <span class="mco-name">${escapeHtml(it.handleText || "")}</span>
                  <span class="mco-heat ${_cheerPulseKey === `team:${it.teamId}` ? "is-pulsing" : ""}">${it.totalHeat}</span>
                  <button type="button" class="mco-cheer-btn ${cheered ? "is-cheered" : ""}" data-mco-cheer-kind="team" data-mco-cheer-id="${escapeHtml(it.teamId)}" data-mco-cheer-team="${escapeHtml(it.teamId)}" data-mco-cheer-label="${escapeHtml(it.teamShort)}" ${cheered ? "disabled" : ""}>${cheered ? "✓" : "🔥+1"}</button>
                </div>
                ${mcoFans}
                <div class="mco-bar"><div class="mco-bar-fill" style="width:${pct}%;background:${escapeHtml(it.color)}"></div></div>
              </div>
            `;
          }).join("");
        } else {
          const maxH = Math.max(1, topAths[0]?.votes || 1);
          rowsHtml = topAths.map((it, idx) => {
            const tm = state.teamMap.get(it.teamId);
            const col = it.clubColor || tm?.tasuki?.primary || "#F59E0B";
            const subLabel = it.clubLabel || tm?.shortName || "";
            const photoUrl = findAthletePhotoUrl(it.teamId, it.label);
            const avatarHtml = photoUrl
              ? `<img class="mco-ath-avatar" src="${escapeHtml(photoUrl)}" alt="" loading="lazy" />`
              : `<span class="mco-ath-avatar-fallback" style="background:${escapeHtml(col)}">${escapeHtml(String(it.label || "").slice(0, 1))}</span>`;
            const pct = it.votes > 0 ? Math.max(14, Math.round((it.votes / maxH) * 100)) : 5;
            const cheered = hasCheeredToday("athlete", it.targetId);
            const mcoFans = (it.votes > 0 && idx < 3) ? renderCheerSquad(idx, col, it.teamId, { compact: true }) : "";
            return `
              <div class="mco-row">
                <div class="mco-row-top">
                  <span class="mco-medal">${it.votes > 0 ? medalOf(idx) : "·"}</span>
                  ${avatarHtml}
                  <span class="mco-team">${escapeHtml(it.label)}</span>
                  <span class="mco-name">${escapeHtml(subLabel)}</span>
                  <span class="mco-heat ${_cheerPulseKey === `athlete:${it.targetId}` ? "is-pulsing" : ""}">${it.votes}</span>
                  <button type="button" class="mco-cheer-btn ${cheered ? "is-cheered" : ""}" data-mco-cheer-kind="athlete" data-mco-cheer-id="${escapeHtml(it.targetId)}" data-mco-cheer-team="${escapeHtml(it.teamId)}" data-mco-cheer-label="${escapeHtml(it.label)}" ${cheered ? "disabled" : ""}>${cheered ? "✓" : "🔥+1"}</button>
                </div>
                ${mcoFans}
                <div class="mco-bar"><div class="mco-bar-fill" style="width:${pct}%;background:${escapeHtml(col)}"></div></div>
              </div>
            `;
          }).join("");
        }
        const moreListBtn = totalAvail > 3
          ? `<button type="button" class="mco-more-btn" data-toggle-mco-list>${_mapCheerExpandedList ? "收起前3 ▴" : (_mapCheerTab === "team" ? `展开全部 ${totalAvail} 校 ▾` : `展开全部 ${totalAvail} 位 ▾`)}</button>`
          : "";
        overlay.innerHTML = `
          <div class="mco-head-bar">
            <button type="button" class="mco-head" data-toggle-mco aria-expanded="true"><span>🔥 热度榜</span><span aria-hidden="true">▴</span></button>
            <div class="mco-tabs" role="tablist" aria-label="地图悬浮热度榜切换">
              <button type="button" class="mco-tab-btn ${_mapCheerTab === "team" ? "is-active" : ""}" data-mco-tab="team">大学</button>
              <button type="button" class="mco-tab-btn ${_mapCheerTab === "athlete" ? "is-active" : ""}" data-mco-tab="athlete">选手</button>
            </div>
          </div>
          <div class="mco-list ${_mapCheerExpandedList ? "is-expanded" : ""}">${rowsHtml}</div>
          ${moreListBtn}
          <button type="button" class="mco-cta" data-open-tip="map-cheer" aria-haspopup="dialog" aria-controls="tip-modal">☕ 顶我的主队 →</button>
        `;
        overlay.querySelectorAll("[data-mco-tab]").forEach((btn) => {
          btn.addEventListener("click", (e) => {
            e.stopPropagation();
            _mapCheerTab = btn.dataset.mcoTab;
            renderCheerBoards();
          });
        });
        overlay.querySelector("[data-toggle-mco-list]")?.addEventListener("click", (e) => {
          e.stopPropagation();
          _mapCheerExpandedList = !_mapCheerExpandedList;
          renderCheerBoards();
        });
        overlay.querySelectorAll("[data-mco-cheer-kind]").forEach((btn) => {
          btn.addEventListener("click", (e) => {
            e.stopPropagation();
            if (btn.disabled) return;
            triggerCheerMotoFx(btn, btn.dataset.mcoCheerKind, btn.dataset.mcoCheerId, btn.dataset.mcoCheerTeam, btn.dataset.mcoCheerLabel);
            submitCheer(btn.dataset.mcoCheerKind, btn.dataset.mcoCheerId, btn.dataset.mcoCheerLabel, btn.dataset.mcoCheerTeam);
          });
        });
      }
      overlay.querySelector("[data-toggle-mco]")?.addEventListener("click", () => {
        _mapCheerCollapsed = !_mapCheerCollapsed;
        renderCheerBoards();
      });
      overlay.hidden = false;
    }
  }
}

async function loadAndRenderSupporters() {
  const wall = $("supporters-wall");
  const mini = $("live-lb-supporters-mini");
  const overlay = $("map-cheer-overlay");
  if (!wall && !mini && !overlay) return;
  try {
    const r = await fetch(`./data/supporters.json?t=${Math.floor(Date.now() / 60000)}`);
    if (r.ok) {
      const data = await r.json();
      _cheerStaticData = {
        hint: data?.hint || "",
        items: Array.isArray(data?.items) ? data.items : [],
      };
    }
  } catch { /* ignore */ }
  renderCheerBoards();
  ensureAthletesLoaded().then(() => renderCheerBoards()).catch(() => {});
  try {
    const lr = await fetch(`${CHEER_API}?t=${Math.floor(Date.now() / 15000)}`);
    if (lr.ok) {
      const live = await lr.json();
      if (live?.ok) {
        _cheerLiveCounts = {
          teams: live.teams || {},
          athletes: Array.isArray(live.athletes) ? live.athletes : [],
          ok: true,
        };
        renderCheerBoards();
      }
    }
  } catch { /* ignore */ }
}

async function loadAndRenderSponsor() {
  const slot = $("live-sponsor-slot");
  if (!slot) return;
  try {
    const r = await fetch(`./data/sponsor.json?t=${Math.floor(Date.now() / 60000)}`);
    if (!r.ok) return;
    const data = await r.json();
    if (!data?.enabled || !data?.text) {
      slot.hidden = true;
      slot.innerHTML = "";
      return;
    }
    const cta = data.url
      ? `<a class="live-sponsor-cta" href="${escapeHtml(data.url)}" target="_blank" rel="noopener noreferrer sponsored">${escapeHtml(data.ctaLabel || "去看看 ↗")}</a>`
      : "";
    slot.innerHTML = `
      <div class="live-sponsor-left">
        <span class="live-sponsor-badge">${escapeHtml(data.badge || "特别支持")}</span>
        <span class="live-sponsor-text">${escapeHtml(data.text)}</span>
      </div>
      ${cta}
    `;
    slot.hidden = false;
  } catch { /* ignore */ }
}

async function pollLive(force = false) {
  if (!force && document.hidden) return;
  if (!force && state.liveStatus?.mode === "finished") {
    const day = state.liveStatus.day;
    if (day === "inbound" || (day === "outbound" && Date.now() < Date.parse("2027-01-03T06:45:00+08:00"))) {
      return;
    }
  }
  state._lastPollMs = Date.now();
  const bust = force ? Date.now() : Math.floor(Date.now() / 30000);
  const fetchOpts = force ? { cache: "no-store" } : {};
  const [liveR, rankR] = await Promise.all([
    fetch(`./data/live-status.json?t=${bust}`, fetchOpts).catch(() => null),
    fetch(`./data/rankings.json?t=${bust}`, fetchOpts).catch(() => null),
  ]);
  if (liveR?.ok) {
    try {
      const nextLive = await liveR.json();
      const legResSig = Object.entries(nextLive.legResults || {}).map(([k, v]) => `${k}:${v.length}`).join(",");
      const nextSig = `${nextLive.timestamp || ""}|${nextLive.km ?? ""}|${nextLive.checkpoint || ""}|${nextLive.mode || ""}|${nextLive.leg || ""}|${legResSig}`;
      const changed = nextSig !== state._lastLivePollSig;
      state._lastLivePollSig = nextSig;
      state.liveStatus = nextLive;
      renderHakoneChampionUI();
      if (state._renderedTabs.has("guide")) renderInboundHub();
      if (state.liveStatus.mode === "live" && !state.userOverrodeMode && state.viewMode !== "live") {
        state.day = state.liveStatus.day || state.day;
        state.activeLegNum = Number(state.liveStatus.leg || state.activeLegNum);
        syncDayTabs();
        setViewMode("live", false);
      } else if ((force || changed) && (force || state.viewMode === "live") && state.activeTab === "map") {
        updateRunnersAndTicker({ fast: false });
      }
    } catch { /* ignore */ }
  }
  if (rankR?.ok) {
    try {
      state.rankings = await rankR.json();
      if (state.activeTab === "rankings" || force) {
        if (state.rankEdition === "103") {
          const nLen = state.rankings?.edition103?.nodes?.length || 5;
          state.rankRevealCount = Math.max(state.rankRevealCount, nLen);
        }
        if (state._renderedTabs.has("rankings") || state.activeTab === "rankings") {
          renderRankingsTeamChips();
          renderRankingsChart();
        }
      }
    } catch { /* ignore */ }
  }
  checkNewYearLiveBanner();
}

async function init() {
  try {
    const bust = Math.floor(Date.now() / 30000);
    const [courseR, teamsR, liveR, rankR, entriesR] = await Promise.all([
      fetch("./data/course.json"),
      fetch("./data/teams.json"),
      fetch(`./data/live-status.json?t=${bust}`),
      fetch(`./data/rankings.json?t=${bust}`),
      fetch(`./data/entries.json?t=${bust}`),
    ]);
    if (!courseR.ok || !teamsR.ok || !liveR.ok || !rankR.ok || !entriesR.ok) throw new Error("部分数据文件读取失败");
    state.course = await courseR.json();
    state.teams = (await teamsR.json()).teams || [];
    state.teamMap = new Map(state.teams.map((t) => [t.id, t]));
    state.liveStatus = await liveR.json();
    state._lastLivePollSig = `${state.liveStatus.timestamp || ""}|${state.liveStatus.km ?? ""}|${state.liveStatus.checkpoint || ""}|${state.liveStatus.mode || ""}|${state.liveStatus.leg || ""}|${Object.entries(state.liveStatus.legResults || {}).map(([k, v]) => `${k}:${v.length}`).join(",")}`;
    state._lastPollMs = Date.now();
    state.rankings = await rankR.json();
    state.entries = await entriesR.json();

    if (state.liveStatus.mode === "live" || state.liveStatus.mode === "finished") {
      state.viewMode = "live"; state.day = state.liveStatus.day || "outbound"; state.activeLegNum = state.liveStatus.leg || 1;
    }

    $("hero-runner-slot").innerHTML = renderRunningIconSvg();
    syncMyTeamUI();
    updateCountdown();
    renderHakoneChampionUI();
    renderNtvBand();
    renderStrongWindLinks();
    renderQuizQuestions();
    renderQuizResult();
    renderMapSvgBadges();
    renderLegPillsAndDetail();
    renderElevationChart(0);
    bindEvents();
    setViewMode(state.viewMode, false);

    const params = new URLSearchParams(window.location.search);
    if (params.get("admin") === "1") {
      populateAdmin();
      $("admin-panel").hidden = false;
    }
    if (params.get("poster") === "1") { state.posterMode = true; document.body.classList.add("poster-mode"); $("toggle-poster-btn")?.setAttribute("aria-pressed", "true"); }
    const h = window.location.hash.replace("#", "");
    if (["overview", "map", "rankings", "teams", "guide", "newyear", "shoes"].includes(h)) switchTab(h, false);
    bindShoeGlobalEvents();

    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 150));
    idle(() => {
      ensureTabRendered("rankings");
      ensureTabRendered("teams");
      ensureTabRendered("guide");
      populateAdmin();
      ensureShoesCatalog();
      mountHomeShoesPreview($("home-shoes-preview"));
      loadAndRenderSupporters();
      loadAndRenderSponsor();
      setupSealEasterEgg();
    });

    state.countdownTimer = setInterval(updateCountdown, 1000);
    state.pollTimer = setInterval(() => pollLive(false), 60000);
    state.liveTickTimer = setInterval(() => {
      if (document.hidden) return;
      if (state.viewMode === "live" && state.activeTab === "map" && currentRunnerState().raceMode === "live") {
        updateRunnersAndTicker({ fast: false });
      }
    }, 10000);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && state.activeTab === "overview") updateCountdown(true);
      if (!document.hidden && Date.now() - (state._lastPollMs || 0) >= 45000) {
        pollLive(false);
      }
    });
    checkNewYearLiveBanner();
  } catch (err) {
    $("data-error-banner").hidden = false;
    $("data-error-banner").textContent = `加载数据失败：${err.message}。请通过 HTTP 服务器访问。`;
  }
}

init();
