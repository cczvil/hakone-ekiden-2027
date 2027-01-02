/**
 * 驿传选手战靴橱窗与返佣跳转模块（京东联盟 + 淘宝联盟）。
 * - 数据源：./data/shoes-catalog.json（填入真实京粉/淘宝联盟短链与淘口令后零改代码生效）
 * - 自带独立样式注入（#shoes-styles），不干扰主站原有未提交 CSS 改动。
 */

const CATALOG_URL = "./data/shoes-catalog.json?v=20270103c";
const STYLE_ID = "shoes-styles";

let _catalog = null;
let _catalogPromise = null;
let _activeCategory = "战靴";
let _activeRaceZone = "all"; // all | hakone | newyear
let _activeBrand = "全部";
let _toastTimer = null;

function esc(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normName(name) {
  return String(name || "").replace(/[\s　・·]/g, "");
}

function isWeChat() {
  return /MicroMessenger/i.test(navigator.userAgent || "");
}

function isDesktopNonWeChat() {
  return !/Mobi|Android|iPhone|iPad|MicroMessenger/i.test(navigator.userAgent || "");
}

function ensureStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
/* ========== 战靴图鉴主视觉与入口条 ========== */
.shoe-entry-strip {
  display: flex; align-items: center; gap: 12px; width: 100%;
  margin-top: 10px; padding: 11px 16px; border-radius: 14px;
  border: 1px solid #EBD07C; background: linear-gradient(90deg, #1E1315 0%, #3E0B12 60%, #1C1917 100%);
  color: #FAF5EC; font-size: 13.5px; text-align: left; cursor: pointer;
  box-shadow: 0 6px 18px rgba(30, 12, 16, 0.14); transition: transform .15s ease, box-shadow .15s ease;
}
.shoe-entry-strip:hover { transform: translateY(-1px); box-shadow: 0 10px 22px rgba(30, 12, 16, 0.22); }
.shoe-entry-badge {
  flex-shrink: 0; padding: 3px 9px; border-radius: 999px;
  background: linear-gradient(90deg, #F6D884, #D99F38); color: #1F090B;
  font-size: 11px; font-weight: 900; letter-spacing: .5px;
}
.shoe-entry-text { flex: 1; min-width: 0; line-height: 1.4; color: #F5EFE4; font-weight: 600; }
.shoe-entry-arrow { flex-shrink: 0; color: #F3CC6F; font-weight: 900; font-size: 16px; }

.shoes-head {
  display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-end; gap: 14px;
  margin-bottom: 18px; padding-bottom: 14px; border-bottom: 1px solid #E5E7EB;
}
.shoes-kicker {
  display: inline-flex; align-items: center; gap: 6px;
  font-size: 12px; font-weight: 800; letter-spacing: 1px; color: #B91C1C; text-transform: uppercase;
}
.shoes-kicker .dot { width: 7px; height: 7px; border-radius: 50%; background: #D70016; }
.shoes-title { margin: 4px 0 4px; font-size: clamp(22px, 3vw, 30px); font-weight: 900; color: #111827; letter-spacing: -.3px; }
.shoes-sub { margin: 0; font-size: 13.5px; color: #525B66; line-height: 1.5; }
.shoes-filter-row {
  display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 18px;
}
.shoe-filter-btn {
  padding: 7px 14px; border-radius: 999px; border: 1px solid #D1D5DB;
  background: #FFFFFF; color: #374151; font-size: 13px; font-weight: 700; cursor: pointer;
  transition: all .15s ease; white-space: nowrap;
}
.shoe-filter-btn:hover { border-color: #111827; color: #111827; }
.shoe-filter-btn.active { background: #141416; border-color: #141416; color: #F5D278; }

.shoes-grid {
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px;
}
@media (max-width: 1020px) { .shoes-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; } }
@media (max-width: 640px) { .shoes-grid { grid-template-columns: minmax(0, 1fr); gap: 14px; } }

.shoe-card {
  display: flex; flex-direction: column; border-radius: 18px; overflow: hidden;
  background: #FFFFFF; border: 1px solid #E5E7EB;
  box-shadow: 0 6px 20px rgba(15, 23, 42, 0.06);
  transition: transform .16s ease, box-shadow .16s ease;
}
.shoe-card:hover { transform: translateY(-2px); box-shadow: 0 12px 28px rgba(15, 23, 42, 0.11); }
.shoe-card-stage {
  position: relative; height: 180px; display: flex; align-items: center; justify-content: center;
  padding: 18px; overflow: hidden;
  background: radial-gradient(220px 100px at 50% 56%, rgba(243,204,111,0.18), rgba(155,17,30,0.22) 55%, transparent 82%),
              linear-gradient(148deg, #3D0A11 0%, #1B090C 72%, #111318 100%);
}
.shoe-card-stage img {
  max-width: 92%; max-height: 146px; width: auto; height: auto; object-fit: contain;
  filter: drop-shadow(0 14px 16px rgba(0,0,0,0.65));
}
.shoe-card-brand {
  position: absolute; top: 12px; left: 12px; padding: 3px 9px; border-radius: 6px;
  font-size: 11px; font-weight: 900; letter-spacing: .6px; color: #FFFFFF;
  border: 1px solid rgba(255,255,255,0.22);
}
.shoe-card-status {
  position: absolute; top: 12px; right: 12px; padding: 3px 9px; border-radius: 999px;
  font-size: 11px; font-weight: 800; background: rgba(255,255,255,0.92); color: #1F2937;
}
.shoe-card-status.is-alt { background: #FEF3C7; color: #92400E; }

.shoe-card-body { display: flex; flex-direction: column; gap: 8px; padding: 14px 15px 15px; flex: 1; }
.shoe-card-name { margin: 0; font-size: 16.5px; font-weight: 900; color: #111827; line-height: 1.25; }
.shoe-card-color { font-size: 12.5px; color: #6B7280; }
.shoe-card-hl { font-size: 12.5px; color: #374151; line-height: 1.48; margin: 2px 0; }
.shoe-card-runners { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 2px; }
.shoe-runner-pill {
  font-size: 11.5px; font-weight: 700; padding: 2px 8px; border-radius: 999px;
  background: #F3F4F6; color: #1F2937; border: 1px solid #E5E7EB;
}
.shoe-buy-meta {
  margin-top: auto; padding-top: 10px; border-top: 1px dashed #E5E7EB;
  font-size: 12px; color: #4B5563; line-height: 1.4;
}
.shoe-buy-meta strong { color: #111827; }
.shoe-buy-actions {
  display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px;
}
.shoe-buy-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 5px;
  padding: 9px 10px; border-radius: 10px; font-size: 13px; font-weight: 800;
  border: none; cursor: pointer; text-decoration: none; transition: opacity .15s ease, transform .12s ease;
  white-space: nowrap;
}
.shoe-buy-btn:hover { opacity: .92; transform: translateY(-1px); }
.shoe-buy-btn.is-jd { background: #E1251B; color: #FFFFFF; }
.shoe-buy-btn.is-tb { background: #FF5000; color: #FFFFFF; }

/* ========== 选手战靴卡片头像 & 总览视觉速览条 & 手机底部 6 Tab ========== */
.shoe-runner-pill {
  display: inline-flex; align-items: center; gap: 5px;
  font-size: 11.5px; font-weight: 700; padding: 2px 9px 2px 2px; border-radius: 999px;
  background: #F3F4F6; color: #1F2937; border: 1px solid #E5E7EB;
  cursor: pointer; transition: border-color .15s ease, background .15s ease, transform .12s ease;
}
.shoe-runner-pill:hover { background: #FEF3C7; border-color: #D99F38; transform: translateY(-1px); }
.shoe-runner-ava {
  border-radius: 50%; object-fit: cover; object-position: center 18%;
  border: 1.5px solid rgba(217, 159, 56, 0.7); background: #2D0B10; flex-shrink: 0; display: block;
}
.shoe-buy-actions.is-3col { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.shoe-buy-actions.is-3col .shoe-buy-btn { font-size: 11.5px; padding: 9px 5px; }
.shoe-buy-btn { position: relative; }
.shoe-buy-btn.is-pdd { background: #D91B42; color: #FFFFFF; }
.shoe-buy-btn.is-lowest {
  box-shadow: 0 0 0 2px #F5D278, 0 6px 14px rgba(185, 28, 28, 0.2);
}
.shoe-low-pill {
  position: absolute; top: -8px; right: 6px;
  padding: 1px 6px; border-radius: 999px;
  background: linear-gradient(90deg, #FFE49B, #F3B73B); color: #241008;
  font-size: 9.5px; font-weight: 900; letter-spacing: .2px; line-height: 1.3;
  box-shadow: 0 2px 5px rgba(0,0,0,0.22);
}
.shoe-price-sort-note {
  margin-top: 6px; font-size: 11px; color: #6B7280; text-align: center;
}

/* ========== 驿传同款服饰 & 跑友装备区 ========== */
.gear-section { margin-top: 32px; padding-top: 24px; border-top: 2px solid #E5E7EB; }
.gear-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
@media (max-width: 1020px) { .gear-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 640px) { .gear-grid { grid-template-columns: minmax(0, 1fr); } }
.gear-card {
  display: flex; flex-direction: column; border-radius: 16px; overflow: hidden;
  background: #FFFFFF; border: 1px solid #E5E7EB; box-shadow: 0 6px 18px rgba(15,23,42,0.06);
  transition: transform .15s ease, box-shadow .15s ease;
}
.gear-card:hover { transform: translateY(-2px); box-shadow: 0 12px 24px rgba(15,23,42,0.11); }
.gear-stage {
  position: relative; height: 168px; display: flex; align-items: center; justify-content: center;
  padding: 14px; overflow: hidden;
  background: radial-gradient(220px 110px at 50% 55%, #FFFFFF 0%, #F4F1EC 100%);
  border-bottom: 1px solid #EFECE6;
}
.gear-stage.is-dark {
  background: radial-gradient(200px 110px at 50% 55%, #1E2124 0%, #050506 100%);
  border-bottom-color: #1F1F23;
}
.gear-stage img {
  max-width: 90%; max-height: 142px; width: auto; height: auto; object-fit: contain;
  border-radius: 8px;
}
.gear-stage-brand {
  position: absolute; top: 10px; left: 10px; padding: 3px 8px; border-radius: 6px;
  font-size: 10.5px; font-weight: 900; color: #FFF; letter-spacing: .4px;
}
.gear-stage-badge {
  position: absolute; top: 10px; right: 10px; padding: 3px 8px; border-radius: 999px;
  font-size: 10.5px; font-weight: 800; background: #FEF3C7; color: #92400E;
  box-shadow: 0 2px 6px rgba(0,0,0,0.1);
}
.gear-body { display: flex; flex-direction: column; gap: 7px; padding: 13px 14px 14px; flex: 1; }
.gear-name { margin: 0; font-size: 15px; font-weight: 900; color: #111827; line-height: 1.3; }
.gear-sub { margin: 0; font-size: 12px; color: #4B5563; line-height: 1.45; }
.gear-buy-meta { margin-top: auto; padding-top: 9px; border-top: 1px dashed #E5E7EB; font-size: 11.5px; color: #6B7280; }

/* ========== 观赛服务 & 商务合作区 ========== */
.services-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
@media (max-width: 720px) { .services-grid { grid-template-columns: minmax(0, 1fr); } }
.srv-card {
  display: flex; flex-direction: column; gap: 9px; padding: 16px; border-radius: 16px;
  background: linear-gradient(148deg, #2A0A0F 0%, #171419 72%);
  border: 1px solid rgba(235, 208, 124, 0.42); color: #FAF5EC;
  box-shadow: 0 8px 22px rgba(24, 8, 12, 0.14);
}
.srv-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.srv-icon {
  width: 40px; height: 40px; border-radius: 11px; display: flex; align-items: center; justify-content: center;
  font-size: 20px; background: rgba(245,210,120,0.14); border: 1px solid rgba(245,210,120,0.4);
}
.srv-badge {
  font-size: 10.5px; font-weight: 800; padding: 3px 9px; border-radius: 999px;
  background: linear-gradient(90deg, #FFE49B, #D99F38); color: #1F090B;
}
.srv-title { margin: 0; font-size: 16px; font-weight: 900; color: #FFFDF8; line-height: 1.3; }
.srv-desc { margin: 0; font-size: 12.5px; color: #E2D2C3; line-height: 1.5; }
.srv-tags { display: flex; flex-wrap: wrap; gap: 6px; }
.srv-tag {
  font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px;
  background: rgba(255,255,255,0.08); color: #F5D278; border: 1px solid rgba(255,255,255,0.14);
}
.srv-cta {
  margin-top: auto; padding: 9px 12px; border-radius: 10px; border: none; cursor: pointer;
  background: linear-gradient(90deg, #F6D884, #D99F38); color: #1F090B;
  font-size: 13px; font-weight: 900; transition: opacity .15s ease;
}
.srv-cta:hover { opacity: .92; }
.srv-qr-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 12px; }
.srv-qr-box { text-align: center; padding: 10px; border-radius: 12px; background: #F8FAFC; border: 1px solid #E2E8F0; }
.srv-qr-box img { width: 100%; max-width: 150px; border-radius: 8px; display: block; margin: 0 auto 6px; }
.srv-qr-box span { font-size: 11.5px; font-weight: 800; color: #334155; }

/* ========== 支付宝免保存一键直达打赏按钮 ========== */
.tip-alipay-direct {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  width: 100%; margin-top: 10px; padding: 11px 14px; border-radius: 12px;
  background: #1677FF; color: #FFFFFF !important; text-decoration: none;
  font-size: 13.5px; font-weight: 800; box-shadow: 0 6px 16px rgba(22, 119, 255, 0.28);
  transition: opacity .15s ease, transform .12s ease;
}
.tip-alipay-direct:hover { opacity: .94; transform: translateY(-1px); }
.tip-alipay-direct[hidden] { display: none !important; }

/* ========== 一级装备分类栏 & 双赛事明星分区 ========== */
.equip-cat-bar {
  display: flex; flex-wrap: wrap; gap: 8px; padding: 2px 0 12px; margin-bottom: 12px;
  border-bottom: 1px solid #E5E7EB; scroll-margin-top: 84px;
}
.equip-cat-btn {
  flex: 0 0 auto; display: inline-flex; align-items: center; gap: 5px;
  padding: 7px 13px; border-radius: 999px; border: 1px solid #D1D5DB;
  background: #FFFFFF; color: #1F2937; font-size: 13px; font-weight: 800; cursor: pointer;
  white-space: nowrap; transition: all .15s ease;
}
@media (max-width: 640px) {
  .equip-cat-bar { gap: 6px; padding-bottom: 10px; }
  .equip-cat-btn { padding: 6px 10px; font-size: 12px; gap: 4px; }
}
.equip-cat-btn:hover { border-color: #991B1B; color: #991B1B; }
.equip-cat-btn.active {
  background: linear-gradient(135deg, #7F1D1D 0%, #1F1214 100%);
  border-color: #D99F38; color: #FFE7A3; box-shadow: 0 4px 12px rgba(127, 29, 29, 0.22);
}
.equip-cat-cnt { font-size: 11px; opacity: .8; font-weight: 700; }

.race-zone-bar {
  display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px;
}
.race-zone-btn {
  padding: 7px 14px; border-radius: 10px; border: 1px solid #E5E7EB;
  background: #F8FAFC; color: #334155; font-size: 12.5px; font-weight: 800; cursor: pointer;
  transition: all .15s ease;
}
.race-zone-btn.active {
  background: #141416; border-color: #F5D278; color: #F5D278;
}

.star-zone-wrap {
  margin-bottom: 20px; padding: 14px; border-radius: 16px;
  background: linear-gradient(148deg, #2A0A0F 0%, #151418 75%);
  border: 1px solid rgba(235, 208, 124, 0.42); color: #FAF5EC;
}
.star-zone-head {
  display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 6px;
  margin-bottom: 12px;
}
.star-zone-title { margin: 0; font-size: 16px; font-weight: 900; color: #FFE7A3; }
.star-zone-sub { font-size: 11.5px; color: #D7C3B0; }
.star-zone-grid {
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px;
}
@media (max-width: 980px) { .star-zone-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 600px) { .star-zone-grid { grid-template-columns: minmax(0, 1fr); } }
.star-zone-card {
  display: flex; align-items: center; gap: 10px; padding: 10px; border-radius: 12px;
  background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.12);
  color: inherit; cursor: pointer; text-align: left; width: 100%;
  transition: transform .14s ease, border-color .14s ease, background .14s ease;
}
.star-zone-card:hover { transform: translateY(-1px); border-color: rgba(245,210,120,0.65); background: rgba(255,255,255,0.1); }
.star-zone-ava {
  width: 44px; height: 44px; border-radius: 50%; object-fit: cover; object-position: center 18%;
  border: 2px solid #D99F38; flex-shrink: 0; background: #2D0B10;
}
.star-zone-info { flex: 1; min-width: 0; }
.star-zone-name { font-size: 13.5px; font-weight: 900; color: #FFFFFF; line-height: 1.2; }
.star-zone-ev { font-size: 11px; color: #F5D278; margin-top: 2px; font-weight: 700; }
.star-zone-shoe { font-size: 11.5px; color: #E5E7EB; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.star-zone-thumb { width: 64px; height: 42px; object-fit: contain; flex-shrink: 0; filter: drop-shadow(0 5px 7px rgba(0,0,0,0.65)); }
.gear-cat-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.gear-brand { font-size: 10.5px; font-weight: 900; padding: 2px 7px; border-radius: 5px; color: #FFF; }
.gear-badge { font-size: 10.5px; font-weight: 800; padding: 2px 7px; border-radius: 999px; background: #FEF3C7; color: #92400E; }
.gear-name { margin: 0; font-size: 14.5px; font-weight: 900; color: #111827; line-height: 1.3; }
.gear-sub { margin: 0; font-size: 12px; color: #4B5563; line-height: 1.45; }
.gear-buy-meta { margin-top: auto; padding-top: 8px; border-top: 1px dashed #E5E7EB; font-size: 11.5px; color: #6B7280; }

.team-gear-card {
  margin: 14px 0 6px; padding: 12px 13px; border-radius: 14px;
  background: linear-gradient(135deg, #2D0B10 0%, #16171C 100%);
  border: 1px solid rgba(243,204,111,0.45); color: #FAF5EC;
}
.team-gear-k { font-size: 10.5px; font-weight: 800; color: #F5D278; letter-spacing: .5px; }
.team-gear-title { font-size: 13.5px; font-weight: 900; color: #FFFDF8; margin: 3px 0 2px; }
.team-gear-sub { font-size: 11.5px; color: #D7C3B0; line-height: 1.4; margin: 0 0 8px; }
.team-gear-btns { display: flex; flex-wrap: wrap; gap: 7px; }
.team-gear-btn {
  padding: 6px 11px; border-radius: 9px; font-size: 12px; font-weight: 800; cursor: pointer;
  border: 1px solid rgba(243,204,111,0.55); background: rgba(243,204,111,0.16); color: #FFE49B;
  text-decoration: none; display: inline-flex; align-items: center; gap: 4px;
}
.team-gear-btn.is-primary { background: #E1251B; border-color: #E1251B; color: #FFFFFF; }

.home-shoes-preview {
  margin: 14px 0 8px; padding: 16px 16px 14px; border-radius: 18px;
  background: linear-gradient(148deg, #2A0A0F 0%, #171316 58%, #141418 100%);
  border: 1px solid rgba(235, 208, 124, 0.45);
  box-shadow: 0 10px 26px rgba(24, 8, 12, 0.18);
  color: #FAF5EC;
}
.hsp-head {
  display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; margin-bottom: 12px;
}
.hsp-kicker {
  display: inline-flex; align-items: center; gap: 6px;
  font-size: 11px; font-weight: 800; letter-spacing: .8px; color: #F5D278;
}
.hsp-title { margin: 2px 0 0; font-size: clamp(17px, 2.2vw, 21px); font-weight: 900; color: #FFFDF8; line-height: 1.25; }
.hsp-more-btn {
  flex-shrink: 0; padding: 7px 13px; border-radius: 999px;
  border: 1px solid rgba(245, 210, 120, 0.65); background: rgba(245, 210, 120, 0.14);
  color: #FFE7A3; font-size: 12.5px; font-weight: 800; cursor: pointer; white-space: nowrap;
  transition: background .15s ease, transform .12s ease;
}
.hsp-more-btn:hover { background: rgba(245, 210, 120, 0.26); transform: translateY(-1px); }
.hsp-track {
  display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 11px;
}
@media (max-width: 1080px) {
  .hsp-track {
    display: flex; overflow-x: auto; scroll-snap-type: x mandatory; gap: 10px;
    padding-bottom: 6px; -webkit-overflow-scrolling: touch; scrollbar-width: thin;
  }
  .hsp-card { flex: 0 0 168px; scroll-snap-align: start; }
}
.hsp-card {
  display: flex; flex-direction: column; border-radius: 14px; overflow: hidden;
  background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.12);
  cursor: pointer; text-align: left; padding: 0; color: inherit;
  transition: transform .15s ease, border-color .15s ease, background .15s ease;
}
.hsp-card:hover { transform: translateY(-2px); border-color: rgba(245, 210, 120, 0.65); background: rgba(255, 255, 255, 0.1); }
.hsp-stage {
  height: 112px; display: flex; align-items: center; justify-content: center; padding: 10px; position: relative;
  background: radial-gradient(120px 60px at 50% 60%, rgba(243,204,111,0.22), rgba(185,28,28,0.24) 60%, transparent 85%);
}
.hsp-stage.is-light {
  background: radial-gradient(130px 70px at 50% 55%, #FFFFFF 0%, #F1ECE3 100%);
  padding: 8px;
}
.hsp-stage img { max-width: 92%; max-height: 92px; object-fit: contain; filter: drop-shadow(0 10px 12px rgba(0,0,0,0.68)); }
.hsp-stage.is-light img { max-width: 88%; max-height: 94px; border-radius: 6px; filter: none; }
.hsp-tag {
  position: absolute; top: 7px; left: 7px; z-index: 2; padding: 2px 7px; border-radius: 6px;
  font-size: 9.5px; font-weight: 800; background: rgba(0,0,0,0.72); color: #FDE68A;
  border: 1px solid rgba(245,210,120,0.42); max-width: calc(100% - 14px);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.hsp-body { padding: 9px 10px 10px; display: flex; flex-direction: column; gap: 4px; flex: 1; }
.hsp-runner-row { display: flex; align-items: center; gap: 6px; min-width: 0; }
.hsp-runner-name { font-size: 11.5px; font-weight: 800; color: #F5D278; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.hsp-shoe-name {
  font-size: 12.5px; font-weight: 900; color: #FFFFFF; line-height: 1.28;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.hsp-meta { margin-top: auto; display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 11px; color: #F5D278; font-weight: 700; }

.shoe-modal-runner {
  display: inline-flex; align-items: center; gap: 8px;
  font-size: 12.5px; font-weight: 800; color: #B91C1C; margin-bottom: 6px;
}
.shoe-modal-wearers { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }

@media (max-width: 900px) {
  .mobile-bottom-nav { grid-template-columns: repeat(6, 1fr) !important; }
  .mobile-bottom-nav .mb-tab { font-size: 10.5px; padding: 4px 2px; }
}

.shoes-disclaimer {
  margin-top: 18px; padding: 11px 14px; border-radius: 12px;
  background: #F8FAFC; border: 1px solid #E2E8F0; color: #64748B;
  font-size: 12px; line-height: 1.5; text-align: center;
}

/* ========== 选手行 / 档案弹窗内的轻量战靴芯片与卡片 ========== */
.shoe-inline-chip {
  display: inline-flex; align-items: center; gap: 3px;
  margin-left: 6px; padding: 1.5px 7px; border-radius: 999px;
  border: 1px solid #EBD07C; background: #FFFDF5; color: #7C2D12;
  font-size: 10.5px; font-weight: 800; cursor: pointer; white-space: nowrap;
  max-width: 100%; overflow: hidden; text-overflow: ellipsis;
  vertical-align: middle; transition: background .15s ease, transform .12s ease;
}
.shoe-inline-chip:hover { background: #FEF3C7; transform: translateY(-1px); }
.shoe-inline-chip.is-block { margin-left: 0; margin-top: 7px; padding: 3px 9px; font-size: 11.5px; }

@media (max-width: 480px) {
  .shoe-buy-actions.is-3col { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .shoe-buy-actions.is-3col > :first-child { grid-column: 1 / -1; font-size: 13px; padding: 10px 8px; }
  .shoe-buy-actions .shoe-buy-btn { min-width: 0; padding: 9px 6px; font-size: 12px; white-space: normal; text-align: center; line-height: 1.25; }
  .ath-shoe-card { flex-wrap: wrap; gap: 10px; }
  .ath-shoe-thumb { width: 76px; height: 52px; }
  .ath-shoe-cta { width: 100%; text-align: center; }
  .team-gear-btns { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; }
  .team-gear-btn { justify-content: center; text-align: center; font-size: 11.5px; padding: 7px 6px; }
}

.ath-shoe-card {
  display: flex; align-items: center; gap: 12px;
  margin: 14px 0; padding: 12px; border-radius: 14px;
  background: linear-gradient(125deg, #2D0B10 0%, #15171C 100%);
  border: 1px solid rgba(243, 204, 111, 0.45); color: #FAF5EC;
}
.ath-shoe-thumb {
  width: 96px; height: 64px; flex-shrink: 0; display: flex; align-items: center; justify-content: center;
  background: radial-gradient(60px 30px at 50% 55%, rgba(255,240,210,.18), transparent 78%);
}
.ath-shoe-thumb img { max-width: 100%; max-height: 58px; object-fit: contain; filter: drop-shadow(0 6px 8px rgba(0,0,0,.6)); }
.ath-shoe-info { flex: 1; min-width: 0; }
.ath-shoe-k { font-size: 10.5px; color: #F3CC6F; font-weight: 800; letter-spacing: .5px; }
.ath-shoe-name { font-size: 14px; font-weight: 900; color: #FAF5EC; margin-top: 2px; line-height: 1.25; }
.ath-shoe-sub { font-size: 11.5px; color: #D7C3B0; margin-top: 2px; }
.ath-shoe-cta {
  flex-shrink: 0; padding: 7px 11px; border-radius: 9px; border: 1px solid rgba(243,204,111,0.55);
  background: rgba(243,204,111,0.16); color: #FFE49B; font-size: 12px; font-weight: 800; cursor: pointer;
}

/* ========== 统一战靴详情弹窗 ========== */
.shoe-backdrop { z-index: 1220; }
.shoe-modal {
  position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%);
  width: min(460px, calc(100vw - 24px)); max-height: calc(100vh - 36px); overflow-y: auto;
  border-radius: 20px; background: #FFFFFF; color: #111827;
  box-shadow: 0 24px 60px rgba(0,0,0,0.42); z-index: 1230;
}
.shoe-modal[hidden], .shoe-backdrop[hidden] { display: none !important; }
.shoe-modal-close {
  position: absolute; top: 12px; right: 12px; z-index: 5;
  width: 34px; height: 34px; border-radius: 50%; border: 1px solid rgba(255,255,255,0.28);
  background: rgba(15,15,18,0.68); color: #FFFFFF; font-size: 15px; cursor: pointer;
}
.shoe-modal-stage {
  position: relative; padding: 28px 20px 22px; text-align: center;
  background: radial-gradient(240px 110px at 50% 56%, rgba(243,204,111,0.22), transparent 76%),
              linear-gradient(148deg, #6E0D17 0%, #2C070C 68%, #150709 100%);
}
.shoe-modal-stage img {
  max-width: 88%; max-height: 175px; object-fit: contain;
  filter: drop-shadow(0 18px 20px rgba(0,0,0,0.7));
}
.shoe-modal-body { padding: 18px 18px 16px; }
.shoe-modal-runner { font-size: 12px; font-weight: 800; color: #B91C1C; margin-bottom: 4px; }
.shoe-modal-title { margin: 0; font-size: 21px; font-weight: 900; color: #111827; line-height: 1.25; }
.shoe-modal-sub { font-size: 13px; color: #6B7280; margin-top: 4px; }
.shoe-modal-hl {
  margin: 12px 0; padding: 10px 12px; border-radius: 10px;
  background: #F8FAFC; border: 1px solid #E2E8F0; font-size: 13px; color: #334155; line-height: 1.5;
}
.shoe-modal-retail { font-size: 13px; color: #111827; margin-bottom: 8px; line-height: 1.45; }
.shoe-modal-note { margin-top: 10px; font-size: 11.5px; color: #64748B; text-align: center; line-height: 1.45; }

/* ========== 轻量 Toast ========== */
.shoe-toast {
  position: fixed; left: 50%; bottom: 84px; transform: translateX(-50%);
  max-width: calc(100vw - 32px); padding: 10px 16px; border-radius: 999px;
  background: rgba(17, 24, 39, 0.94); color: #F9FAFB; font-size: 13px; font-weight: 700;
  box-shadow: 0 10px 26px rgba(0,0,0,0.28); z-index: 1500; text-align: center;
  opacity: 0; pointer-events: none; transition: opacity .2s ease;
}
.shoe-toast.show { opacity: 1; }
  `;
  document.head.appendChild(style);
}

function showToast(msg) {
  ensureStyles();
  let el = document.getElementById("shoe-toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "shoe-toast";
    el.className = "shoe-toast";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
}

async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export async function ensureShoesCatalog() {
  ensureStyles();
  if (_catalog) return _catalog;
  if (!_catalogPromise) {
    _catalogPromise = fetch(CATALOG_URL)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return null;
        _catalog = data;
        _catalog._shoeById = new Map((data.shoes || []).map((s) => [s.shoeId, s]));
        _catalog._runnerIdx = new Map();
        for (const [k, v] of Object.entries(data.runnerMap || {})) {
          _catalog._runnerIdx.set(normName(k), { ...v, runnerName: k });
        }
        return _catalog;
      })
      .catch(() => null);
  }
  return _catalogPromise;
}

export function getCatalogSync() {
  return _catalog;
}

export function getRunnerShoe(name) {
  if (!_catalog) return null;
  const hit = _catalog._runnerIdx.get(normName(name));
  if (!hit) return null;
  const shoe = _catalog._shoeById.get(hit.shoeId);
  if (!shoe) return null;
  return { ...hit, shoe };
}

export function getRunnerAvatar(name) {
  if (!_catalog) return "";
  return _catalog._runnerIdx.get(normName(name))?.avatar || "";
}

export function renderRunnerAvatar(name, size = 22) {
  const src = getRunnerAvatar(name);
  if (!src) return "";
  return `<img class="shoe-runner-ava" src="${esc(src)}" alt="${esc(name)}" width="${size}" height="${size}" loading="lazy" />`;
}

export function renderShoeInlineChip(name, { block = false } = {}) {
  const hit = getRunnerShoe(name);
  if (!hit) return "";
  const cls = block ? "shoe-inline-chip is-block" : "shoe-inline-chip";
  return `<button type="button" class="${cls}" data-open-shoe="${esc(hit.shoe.shoeId)}" data-shoe-runner="${esc(name)}" title="查看 ${esc(name)} 上脚战靴与购买渠道">${renderRunnerAvatar(name, 16)}👟 ${esc(hit.shoe.shortName)}</button>`;
}

export function renderAthleteShoeBlock(name) {
  const hit = getRunnerShoe(name);
  if (!hit) return "";
  const { shoe } = hit;
  return `
    <div class="ath-shoe-card">
      <div class="ath-shoe-thumb"><img src="${esc(shoe.image)}" alt="${esc(shoe.name)}" loading="lazy" /></div>
      <div class="ath-shoe-info">
        <div class="ath-shoe-k">赛场战靴 · ${esc(hit.event || "")}</div>
        <div class="ath-shoe-name">${esc(shoe.brand)} ${esc(shoe.shortName)}</div>
        <div class="ath-shoe-sub">${esc(hit.note || shoe.colorway)}</div>
      </div>
      <button type="button" class="ath-shoe-cta" data-open-shoe="${esc(shoe.shoeId)}" data-shoe-runner="${esc(name)}">查看/同款 →</button>
    </div>`;
}

function renderBuyButtons(shoe, { isGear = false } = {}) {
  const b = shoe.buy || {};
  const itemIdAttr = isGear ? `data-gear-id="${esc(shoe.gearId)}"` : `data-shoe-id="${esc(shoe.shoeId)}"`;
  const offers = [];

  const jdPrice = Number(b.jdPrice) > 0 ? Number(b.jdPrice) : null;
  const tbPrice = Number(b.tbPrice) > 0 ? Number(b.tbPrice) : null;
  const pddPrice = Number(b.pddPrice) > 0 ? Number(b.pddPrice) : null;

  const hasJdUrl = Boolean(b.jdUrl && b.jdUrl.trim());
  offers.push({
    key: "jd",
    hasLive: hasJdUrl,
    price: jdPrice,
    store: b.jdStore || "",
    render(badgeHtml, isLowest) {
      const cls = `shoe-buy-btn is-jd ${isLowest ? "is-lowest" : ""}`;
      if (hasJdUrl) {
        const tag = b.jdTag ? `·${b.jdTag}` : "";
        const lbl = jdPrice ? `京东${tag} ¥${Math.round(jdPrice)}` : (b.jdLabel || "京东查看 ↗");
        return `<a class="${cls}" href="${esc(b.jdUrl)}" target="_blank" rel="noopener noreferrer sponsored" title="${esc(b.jdStore || "京东")}">${badgeHtml}${esc(lbl)}</a>`;
      }
      return `<button type="button" class="${cls}" data-shoe-buy="jd" ${itemIdAttr}>${badgeHtml}京东搜同款</button>`;
    },
  });

  const hasTbUrl = Boolean(b.tbUrl && b.tbUrl.trim());
  const hasTbTkl = Boolean(b.tbTkl && b.tbTkl.trim());
  offers.push({
    key: "tb",
    hasLive: hasTbUrl || hasTbTkl,
    price: tbPrice,
    store: b.tbStore || "",
    render(badgeHtml, isLowest) {
      const cls = `shoe-buy-btn is-tb ${isLowest ? "is-lowest" : ""}`;
      const tag = b.tbTag ? `·${b.tbTag}` : "";
      const pTxt = tbPrice ? ` ¥${Math.round(tbPrice)}` : "";
      if (hasTbUrl && !isWeChat()) {
        return `<a class="${cls}" href="${esc(b.tbUrl)}" target="_blank" rel="noopener noreferrer sponsored" title="${esc(b.tbStore || "淘宝/天猫")}">${badgeHtml}淘宝${esc(tag)}${esc(pTxt || "查看 ↗")}</a>`;
      }
      if (hasTbTkl) {
        return `<button type="button" class="${cls}" data-shoe-buy="tb" ${itemIdAttr}>${badgeHtml}口令${esc(tag)}${esc(pTxt)}</button>`;
      }
      return `<button type="button" class="${cls}" data-shoe-buy="tb" ${itemIdAttr}>${badgeHtml}淘宝搜同款</button>`;
    },
  });

  const hasPddUrl = Boolean(b.pddUrl && b.pddUrl.trim());
  if (hasPddUrl) {
    offers.push({
      key: "pdd",
      hasLive: true,
      price: pddPrice,
      store: b.pddStore || "",
      render(badgeHtml, isLowest) {
        const cls = `shoe-buy-btn is-pdd ${isLowest ? "is-lowest" : ""}`;
        const tag = b.pddTag ? `·${b.pddTag}` : "";
        const lbl = pddPrice ? `拼多多${tag} ¥${Math.round(pddPrice)}` : (b.pddLabel || "拼多多 ↗");
        return `<a class="${cls}" href="${esc(b.pddUrl)}" target="_blank" rel="noopener noreferrer sponsored" title="${esc(b.pddStore || "拼多多")}">${badgeHtml}${esc(lbl)}</a>`;
      },
    });
  }

  // Sort: live links first, then ascending numeric price!
  offers.sort((a, b2) => {
    if (a.hasLive !== b2.hasLive) return a.hasLive ? -1 : 1;
    const ap = a.price ?? Infinity;
    const bp = b2.price ?? Infinity;
    return ap - bp;
  });

  const pricedLive = offers.filter((o) => o.hasLive && o.price != null);
  const minPrice = pricedLive.length ? Math.min(...pricedLive.map((o) => o.price)) : null;
  const allEqual = pricedLive.length >= 2 && pricedLive.every((o) => o.price === minPrice);

  const buttonsHtml = offers.map((o, idx) => {
    let badgeHtml = "";
    let isLowest = false;
    if (pricedLive.length >= 2 && o.hasLive && o.price === minPrice) {
      badgeHtml = `<span class="shoe-low-pill">${allEqual ? "同价" : "最低价"}</span>`;
      isLowest = !allEqual;
    } else if (pricedLive.length === 1 && idx === 0 && o.hasLive && o.price != null) {
      badgeHtml = `<span class="shoe-low-pill">直达</span>`;
    }
    return o.render(badgeHtml, isLowest);
  }).join("");

  const noteHtml = pricedLive.length >= 2
    ? `<div class="shoe-price-sort-note">已按券后参考价从低到高排序 · 实时价以平台为准</div>`
    : "";

  return `<div class="shoe-buy-actions ${offers.length === 3 ? "is-3col" : ""}">${buttonsHtml}</div>${noteHtml}`;
}

function renderShoeCard(shoe) {
  const isAlt = String(shoe.retailStatus || "").includes("alt");
  const runnersHtml = (shoe.runners || [])
    .slice(0, 6)
    .map((n) => `<button type="button" class="shoe-runner-pill" data-open-shoe="${esc(shoe.shoeId)}" data-shoe-runner="${esc(n)}" title="查看 ${esc(n)} 上脚记录">${renderRunnerAvatar(n, 22)}<span>${esc(n)}</span></button>`)
    .join("");
  const b = shoe.buy || {};
  return `
    <article class="shoe-card">
      <div class="shoe-card-stage">
        <span class="shoe-card-brand" style="background:${esc(shoe.brandColor || "#111827")}">${esc(shoe.brand)}</span>
        <span class="shoe-card-status ${isAlt ? "is-alt" : ""}">${esc(shoe.statusBadge || "市售参考")}</span>
        <img src="${esc(shoe.image)}" alt="${esc(shoe.brand)} ${esc(shoe.name)}" loading="lazy" />
      </div>
      <div class="shoe-card-body">
        <h3 class="shoe-card-name">${esc(shoe.name)}</h3>
        <div class="shoe-card-color">${esc(shoe.colorway)}${shoe.sku ? ` · ${esc(shoe.sku)}` : ""}</div>
        <p class="shoe-card-hl">${esc(shoe.highlight || "")}</p>
        ${runnersHtml ? `<div class="shoe-card-runners">${runnersHtml}</div>` : ""}
        <div class="shoe-buy-meta">
          <div>推荐市售款：<strong>${esc(b.retailModel || shoe.name)}</strong></div>
          ${b.priceRef ? `<div style="margin-top:2px;color:#6B7280;">${esc(b.priceRef)}</div>` : ""}
          ${renderBuyButtons(shoe)}
        </div>
      </div>
    </article>`;
}

function renderGearCard(g) {
  const b = g.buy || {};
  const mediaHtml = g.image
    ? `<img src="${esc(g.image)}" alt="${esc(g.name)}" loading="lazy" />`
    : `<span style="font-size:48px;" aria-hidden="true">${esc(g.emoji || "🎽")}</span>`;
  return `
    <article class="gear-card">
      <div class="gear-stage ${g.stageDark ? "is-dark" : ""}">
        <span class="gear-stage-brand" style="background:${esc(g.brandColor || "#111827")}">${esc(g.brand)}</span>
        <span class="gear-stage-badge">${esc(g.badge || g.category)}</span>
        ${mediaHtml}
      </div>
      <div class="gear-body">
        <h4 class="gear-name">${esc(g.name)}</h4>
        <p class="gear-sub">${esc(g.subtitle || "")}</p>
        <div class="gear-buy-meta">
          ${b.priceRef ? `<div style="margin-bottom:6px;">${esc(b.priceRef)}</div>` : ""}
          ${renderBuyButtons(g, { isGear: true })}
        </div>
      </div>
    </article>`;
}

function renderServiceCard(srv) {
  const tagsHtml = (srv.tags || []).map((t) => `<span class="srv-tag">${esc(t)}</span>`).join("");
  return `
    <article class="srv-card">
      <div class="srv-top">
        <div class="srv-icon" aria-hidden="true">${esc(srv.icon || "🛎️")}</div>
        <span class="srv-badge">${esc(srv.badge || "观赛服务")}</span>
      </div>
      <h4 class="srv-title">${esc(srv.title)}</h4>
      <p class="srv-desc">${esc(srv.desc)}</p>
      ${tagsHtml ? `<div class="srv-tags">${tagsHtml}</div>` : ""}
      <button type="button" class="srv-cta" data-open-service="${esc(srv.serviceId)}">${esc(srv.cta || "联系咨询")} →</button>
    </article>`;
}

function openServiceModal(srv) {
  const modal = document.getElementById("shoe-modal");
  const backdrop = document.getElementById("shoe-modal-backdrop");
  const body = document.getElementById("shoe-modal-body");
  if (!modal || !backdrop || !body) return;
  body.innerHTML = `
    <div class="shoe-modal-stage" style="padding:24px 18px 18px;">
      <button id="shoe-modal-close-inner" class="shoe-modal-close" type="button" aria-label="关闭弹窗">✕</button>
      <div style="font-size:38px;margin-bottom:6px;">${esc(srv.icon || "🛎️")}</div>
      <div style="color:#FFE7A3;font-size:12px;font-weight:800;letter-spacing:.6px;">${esc(srv.badge || "观赛服务")}</div>
    </div>
    <div class="shoe-modal-body">
      <h3 class="shoe-modal-title">${esc(srv.title)}</h3>
      <div class="shoe-modal-hl">${esc(srv.desc)}</div>
      <p style="font-size:12.5px;color:#475569;margin:0 0 4px;">直接添加站长 <strong>Zev 个人微信</strong> 或扫码进 <strong>2027 观赛交流群</strong> 备注需求：</p>
      <div class="srv-qr-grid">
        <div class="srv-qr-box"><img src="./assets/wechat-zev-personal.jpg" alt="站长 Zev 个人微信二维码" loading="lazy" decoding="async" /><span>站长 Zev 个人微信</span></div>
        <div class="srv-qr-box"><img src="./assets/group-qr-2027.jpg" alt="观赛交流群二维码" loading="lazy" decoding="async" /><span>2027 观赛交流群</span></div>
      </div>
    </div>
  `;
  body.querySelector("#shoe-modal-close-inner")?.addEventListener("click", closeShoeModal);
  backdrop.hidden = false;
  modal.hidden = false;
}

export function renderTeamGearBlock(teamId) {
  if (!_catalog) return "";
  const allGear = _catalog.gear || [];
  const gearList = allGear.filter((g) => (g.teams || []).includes(teamId));
  const shoeId = teamId === "aoyama" || teamId === "kokugakuin"
    ? "adidas-adios-pro-evo-3"
    : (teamId === "waseda" ? "asics-metaspeed-tokyo" : "");
  const shoe = shoeId ? _catalog._shoeById.get(shoeId) : null;
  let g = gearList[0] || null;
  let isFallbackPick = false;
  if (!g && !shoe) {
    const fallbackIds = ["gear-our-hakone-book", "gear-decathlon-gloves", "gear-kaze-book", "gear-energy-gel", "gear-keep-belt", "gear-lining-calf"];
    const sum = String(teamId || "").split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    for (let i = 0; i < fallbackIds.length; i++) {
      const hit = allGear.find((item) => item.gearId === fallbackIds[(sum + i) % fallbackIds.length]);
      if (hit) { g = hit; isFallbackPick = true; break; }
    }
  }
  if (!g && !shoe) return "";
  const title = g ? (g.name.startsWith(g.brand) ? g.name : `${g.brand} ${g.name}`) : `${shoe.brand} ${shoe.shortName}`;
  const sub = g ? g.subtitle : shoe.highlight;
  const shoeMin = shoe ? Math.min(...[shoe.buy?.jdPrice, shoe.buy?.tbPrice, shoe.buy?.pddPrice].filter((x) => Number(x) > 0)) : null;
  const gearOffers = [];
  if (g?.buy) {
    const gb = g.buy;
    if (gb.jdUrl && gb.jdUrl.trim()) {
      gearOffers.push({ key: "jd", priority: 0, url: gb.jdUrl.trim(), price: Number(gb.jdPrice) > 0 ? Number(gb.jdPrice) : Infinity });
    }
    if (gb.pddUrl && gb.pddUrl.trim()) {
      gearOffers.push({ key: "pdd", priority: 1, url: gb.pddUrl.trim(), price: Number(gb.pddPrice) > 0 ? Number(gb.pddPrice) : Infinity });
    }
    if (gb.tbUrl && gb.tbUrl.trim() && !isWeChat()) {
      gearOffers.push({ key: "tb", priority: 2, url: gb.tbUrl.trim(), price: Number(gb.tbPrice) > 0 ? Number(gb.tbPrice) : Infinity });
    }
    gearOffers.sort((a, b) => (a.price !== b.price ? a.price - b.price : a.priority - b.priority));
  }
  const bestGearOffer = gearOffers[0] || null;
  const gearBestUrl = bestGearOffer?.url || "";
  const gearBestPrice = bestGearOffer && Number.isFinite(bestGearOffer.price)
    ? bestGearOffer.price
    : (g ? Math.min(...[g.buy?.jdPrice, g.buy?.tbPrice, g.buy?.pddPrice].filter((x) => Number(x) > 0)) : null);
  const priceTag = Number.isFinite(gearBestPrice)
    ? `（¥${Math.round(gearBestPrice * 10) / 10} 起）`
    : "";
  const isApparel = g?.category === "服饰";
  const isBook = g?.category === "书刊杂志";
  const directLabel = isApparel ? "看同系服饰" : (isBook ? "看本书正版" : "看跑友同款好物");
  const copyLabel = isApparel ? "复制同系服饰口令" : (isBook ? "复制本书淘口令" : "复制好物淘口令");
  const kicker = (shoe || isApparel) && !isFallbackPick
    ? "🎽 本校合作同系战靴 & 服饰"
    : "🔥 观赛 & 冬训人气好物";
  const gearHasTklFallback = !gearBestUrl && Boolean(g?.buy?.tbTkl && g.buy.tbTkl.trim());
  const gearBtnHtml = gearBestUrl
    ? `<a class="team-gear-btn${shoe ? "" : " is-primary"}" href="${esc(gearBestUrl)}" target="_blank" rel="noopener noreferrer sponsored">${esc(directLabel)}${priceTag || " ↗"}</a>`
    : (gearHasTklFallback
      ? `<button type="button" class="team-gear-btn${shoe ? "" : " is-primary"}" data-shoe-buy="tb" data-gear-id="${esc(g.gearId)}">${esc(copyLabel)}${priceTag}</button>`
      : "");
  return `
    <div class="team-gear-card">
      <div class="team-gear-k">${esc(kicker)}</div>
      <div class="team-gear-title">${esc(title)}</div>
      <p class="team-gear-sub">${esc(sub)}</p>
      <div class="team-gear-btns">
        ${shoe ? `<button type="button" class="team-gear-btn is-primary" data-open-shoe="${esc(shoe.shoeId)}">看同款战靴${Number.isFinite(shoeMin) ? `（低至 ¥${Math.round(shoeMin)}）` : ""}</button>` : ""}
        ${gearBtnHtml}
      </div>
    </div>`;
}

function renderStarZoneBlock(cat, zone) {
  const entries = Object.entries(cat.runnerMap || {}).filter(([, v]) => v.race === zone);
  if (!entries.length) return "";
  const isHakone = zone === "hakone";
  const title = isHakone
    ? "🏔️ 箱根 2027 明星选手战靴专区（1/2 开赛复核）"
    : "🎍 2027 新年驿传区间赏 & 明星战靴专区（22 人实拍/汇总）";
  const sub = isHakone
    ? "依据 2026 出云/全日本实穿与校队品牌合作整理，明日开赛后持续更新"
    : "点击任意选手卡直接打开战靴三平台最低价弹窗";

  const cardsHtml = entries.map(([name, info]) => {
    const shoe = cat._shoeById.get(info.shoeId);
    if (!shoe) return "";
    const minP = Math.min(...[shoe.buy?.jdPrice, shoe.buy?.tbPrice, shoe.buy?.pddPrice].filter((x) => Number(x) > 0));
    const evLine = [info.team, info.time || info.event].filter(Boolean).join(" · ");
    const avaHtml = info.avatar
      ? `<img class="star-zone-ava" src="${esc(info.avatar)}" alt="${esc(name)}" loading="lazy" />`
      : `<div class="star-zone-ava" style="display:flex;align-items:center;justify-content:center;font-weight:900;color:#FFE7A3;">${esc(name.slice(0, 1))}</div>`;
    return `
      <button type="button" class="star-zone-card" data-open-shoe="${esc(shoe.shoeId)}" data-shoe-runner="${esc(name)}">
        ${avaHtml}
        <div class="star-zone-info">
          <div class="star-zone-name">${esc(name)}</div>
          <div class="star-zone-ev">${esc(evLine)}</div>
          <div class="star-zone-shoe">${esc(shoe.brand)} ${esc(shoe.shortName)}${Number.isFinite(minP) ? ` · 低至 ¥${Math.round(minP)}` : ""}</div>
        </div>
        <img class="star-zone-thumb" src="${esc(shoe.image)}" alt="${esc(shoe.shortName)}" loading="lazy" />
      </button>`;
  }).join("");

  return `
    <section class="star-zone-wrap" aria-label="${esc(title)}">
      <div class="star-zone-head">
        <h3 class="star-zone-title">${esc(title)}</h3>
        <span class="star-zone-sub">${esc(sub)}</span>
      </div>
      <div class="star-zone-grid">${cardsHtml}</div>
    </section>`;
}

export async function mountShoesShowcase(containerEl, { compact = false } = {}) {
  if (!containerEl) return;
  const cat = await ensureShoesCatalog();
  if (!cat) {
    containerEl.innerHTML = `<div class="shoes-disclaimer">装备数据暂未加载，请刷新重试。</div>`;
    return;
  }
  const shoes = cat.shoes || [];
  const gear = cat.gear || [];
  const services = cat.services || [];

  const catDefs = [
    { key: "战靴", icon: "👟", label: "战靴", count: shoes.length },
    { key: "服饰", icon: "🎽", label: "服饰", count: gear.filter((g) => g.category === "服饰").length },
    { key: "跑表", icon: "⌚", label: "跑表", count: gear.filter((g) => g.category === "跑表").length },
    { key: "耳机", icon: "🎧", label: "耳机", count: gear.filter((g) => g.category === "耳机").length },
    { key: "康复", icon: "💆", label: "康复", count: gear.filter((g) => g.category === "康复").length },
    { key: "补给配件", icon: "⚡", label: "补给配件", count: gear.filter((g) => g.category === "补给配件").length },
    { key: "书刊杂志", icon: "📖", label: "书刊杂志", count: gear.filter((g) => g.category === "书刊杂志").length },
    { key: "观赛服务", icon: "🛎️", label: "观赛服务", count: services.length },
    { key: "全部", icon: "🔥", label: "全部", count: shoes.length + gear.length + services.length },
  ].filter((c) => c.count > 0);

  const headHtml = compact
    ? ""
    : `
      <div class="shoes-head">
        <div>
          <div class="shoes-kicker"><span class="dot"></span>Ekiden Gear Hub · 2027</div>
          <h2 class="shoes-title">2027 新年×箱根 · 选手同款装备库</h2>
          <p class="shoes-sub">战靴、队服背心、GPS 跑表、耳机、康复、补给与书刊杂志一站齐备；按钮按<strong>京东 / 淘宝 / 拼多多</strong>券后参考价最低优先排序。</p>
        </div>
      </div>`;

  const catBarHtml = compact
    ? ""
    : `<div class="equip-cat-bar" role="tablist" aria-label="装备大分类">${catDefs
        .map((c) => `<button type="button" class="equip-cat-btn ${_activeCategory === c.key ? "active" : ""}" data-equip-cat="${esc(c.key)}">${c.icon} ${esc(c.label)} <span class="equip-cat-cnt">${c.count}</span></button>`)
        .join("")}</div>`;

  let bodyHtml = "";
  const showShoes = compact || _activeCategory === "战靴" || _activeCategory === "全部";
  const showGear = !compact && _activeCategory !== "战靴" && _activeCategory !== "观赛服务";
  const showServices = !compact && (_activeCategory === "观赛服务" || _activeCategory === "全部") && services.length > 0;

  if (showShoes) {
    const hasAnyLiveLink = (item) => {
      const b = item?.buy || {};
      return Boolean((b.jdUrl && b.jdUrl.trim()) || (b.tbUrl && b.tbUrl.trim()) || (b.tbTkl && b.tbTkl.trim()) || (b.pddUrl && b.pddUrl.trim()));
    };
    const brands = ["全部", ...new Set(shoes.map((s) => s.brand))];
    const filteredShoes = (_activeBrand === "全部" ? shoes : shoes.filter((s) => s.brand === _activeBrand))
      .slice()
      .sort((a, b) => Number(hasAnyLiveLink(b)) - Number(hasAnyLiveLink(a)));
    const raceZoneBar = compact
      ? ""
      : `<div class="race-zone-bar" role="tablist" aria-label="赛事明星分区">
           <button type="button" class="race-zone-btn ${_activeRaceZone === "all" ? "active" : ""}" data-race-zone="all">全部战靴（${shoes.length}）</button>
           <button type="button" class="race-zone-btn ${_activeRaceZone === "hakone" ? "active" : ""}" data-race-zone="hakone">🏔️ 箱根 2027 明星区</button>
           <button type="button" class="race-zone-btn ${_activeRaceZone === "newyear" ? "active" : ""}" data-race-zone="newyear">🎍 新年驿传明星区</button>
         </div>`;
    const starZoneHtml = (!compact && _activeCategory === "战靴" && _activeRaceZone !== "all")
      ? renderStarZoneBlock(cat, _activeRaceZone)
      : "";
    const brandBar = `<div class="shoes-filter-row" role="tablist" aria-label="按品牌筛选跑鞋">${brands
      .map((br) => `<button type="button" class="shoe-filter-btn ${br === _activeBrand ? "active" : ""}" data-shoe-brand="${esc(br)}">${esc(br)}</button>`)
      .join("")}</div>`;

    bodyHtml += `
      ${raceZoneBar}
      ${starZoneHtml}
      ${brandBar}
      <div class="shoes-grid">${filteredShoes.map(renderShoeCard).join("")}</div>
    `;
  }

  if (showGear) {
    const hasAnyLiveLink = (item) => {
      const b = item?.buy || {};
      return Boolean((b.jdUrl && b.jdUrl.trim()) || (b.tbUrl && b.tbUrl.trim()) || (b.tbTkl && b.tbTkl.trim()) || (b.pddUrl && b.pddUrl.trim()));
    };
    const filteredGear = (_activeCategory === "全部" ? gear : gear.filter((g) => g.category === _activeCategory))
      .slice()
      .sort((a, b) => Number(hasAnyLiveLink(b)) - Number(hasAnyLiveLink(a)));
    const gHeading = _activeCategory === "全部"
      ? `<div class="shoes-head" style="margin-bottom:14px;"><div><div class="shoes-kicker"><span class="dot"></span>Apparel &amp; Running Gear</div><h3 class="shoes-title" style="font-size:clamp(19px,2.4vw,24px);">👕 服饰 · 跑表 · 耳机 · 康复 · 补给 · 书刊</h3></div></div>`
      : "";
    bodyHtml += `
      <section class="${_activeCategory === "全部" ? "gear-section" : ""}" id="shoes-gear-section" aria-label="同款装备列表">
        ${gHeading}
        <div class="gear-grid">${filteredGear.map(renderGearCard).join("")}</div>
      </section>`;
  }

  if (showServices) {
    const sHeading = _activeCategory === "全部"
      ? `<div class="shoes-head" style="margin-bottom:14px;"><div><div class="shoes-kicker"><span class="dot"></span>Services &amp; Partnerships</div><h3 class="shoes-title" style="font-size:clamp(19px,2.4vw,24px);">🛎️ 观赛服务 &amp; 商务合作</h3></div></div>`
      : "";
    bodyHtml += `
      <section class="${_activeCategory === "全部" ? "gear-section" : ""}" id="shoes-services-section" aria-label="观赛服务与商务合作">
        ${sHeading}
        <div class="services-grid">${services.map(renderServiceCard).join("")}</div>
      </section>`;
  }

  containerEl.innerHTML = `
    ${headHtml}
    ${catBarHtml}
    ${bodyHtml}
    <p class="shoes-disclaimer">说明：${esc(cat.disclaimer || "部分链接含推广返佣，不影响您的购买价格。")}</p>
  `;

  containerEl.querySelectorAll("[data-equip-cat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      _activeCategory = btn.dataset.equipCat;
      mountShoesShowcase(containerEl, { compact });
    });
  });
  containerEl.querySelectorAll("[data-race-zone]").forEach((btn) => {
    btn.addEventListener("click", () => {
      _activeRaceZone = btn.dataset.raceZone;
      mountShoesShowcase(containerEl, { compact });
    });
  });
  containerEl.querySelectorAll("[data-shoe-brand]").forEach((btn) => {
    btn.addEventListener("click", () => {
      _activeBrand = btn.dataset.shoeBrand;
      mountShoesShowcase(containerEl, { compact });
    });
  });
}

export async function mountHomeShoesPreview(containerEl) {
  if (!containerEl) return;
  const cat = await ensureShoesCatalog();
  if (!cat) return;
  const gearById = new Map((cat.gear || []).map((g) => [g.gearId, g]));
  const featured = [
    { kind: "shoe", id: "asics-metaspeed-tokyo", runner: "工藤慎作", tag: "箱根5区赏" },
    { kind: "shoe", id: "adidas-adios-pro-evo-3", runner: "黑田朝日", tag: "新年5区赏" },
    { kind: "gear", id: "gear-asics-ekiden", subLabel: "早稻田同系背心", tag: "队服同系" },
    { kind: "gear", id: "gear-kaze-jacket", subLabel: "清濑灰二风格", tag: "强风联名" },
    { kind: "gear", id: "gear-energy-gel", subLabel: "补给刚需", tag: "康比特官方" },
    { kind: "gear", id: "gear-decathlon-gloves", subLabel: "触屏防风保暖", tag: "冬跑必入" },
    { kind: "gear", id: "gear-decathlon-belt", subLabel: "胸腰两用轻便", tag: "迪卡侬" },
    { kind: "gear", id: "gear-sapporo-beer", subLabel: "103回限定包装", tag: "日本直邮" },
    { kind: "gear", id: "gear-kaze-book", subLabel: "三浦紫苑原作", tag: "正版小说" },
    { kind: "gear", id: "gear-our-hakone-book", subLabel: "池井户润长篇", tag: "官方正版" },
  ];

  const getMinPrice = (buy = {}) => {
    const nums = [buy.jdPrice, buy.tbPrice, buy.pddPrice].map(Number).filter((n) => n > 0);
    if (!nums.length) return "";
    const min = Math.min(...nums);
    return `¥${Number.isInteger(min) ? min : min.toFixed(1).replace(/\.0$/, "")} 起`;
  };

  const cardsHtml = featured.map((f) => {
    if (f.kind === "shoe") {
      const s = cat._shoeById.get(f.id);
      if (!s) return "";
      const pTxt = getMinPrice(s.buy) || "查价格";
      return `
        <button type="button" class="hsp-card" data-open-shoe="${esc(s.shoeId)}" data-shoe-runner="${esc(f.runner)}">
          <div class="hsp-stage">
            <span class="hsp-tag">${esc(f.tag)}</span>
            <img src="${esc(s.image)}" alt="${esc(s.brand)} ${esc(s.shortName)}" loading="lazy" />
          </div>
          <div class="hsp-body">
            <div class="hsp-runner-row">
              ${renderRunnerAvatar(f.runner, 20)}
              <span class="hsp-runner-name">${esc(f.runner)}</span>
            </div>
            <div class="hsp-shoe-name">${esc(s.brand)} ${esc(s.shortName)}</div>
            <div class="hsp-meta"><span>${esc(pTxt)}</span><span>比价 →</span></div>
          </div>
        </button>`;
    }
    const g = gearById.get(f.id);
    if (!g) return "";
    const pTxt = getMinPrice(g.buy) || "去看看";
    return `
      <button type="button" class="hsp-card" data-open-gear="${esc(g.gearId)}">
        <div class="hsp-stage is-light">
          <span class="hsp-tag">${esc(f.tag)}</span>
          <img src="${esc(g.image)}" alt="${esc(g.name)}" loading="lazy" />
        </div>
        <div class="hsp-body">
          <div class="hsp-runner-row">
            <span class="hsp-runner-name">${esc(f.subLabel || g.category)}</span>
          </div>
          <div class="hsp-shoe-name">${esc(g.name)}</div>
          <div class="hsp-meta"><span>${esc(pTxt)}</span><span>直达 →</span></div>
        </div>
      </button>`;
  }).join("");

  containerEl.innerHTML = `
    <div class="hsp-head">
      <div>
        <div class="hsp-kicker">🏔️ 箱根×新年 · 精选同款与人气好物</div>
        <h3 class="hsp-title">战靴 · 队服 · 冬训好物 · 必读书单</h3>
      </div>
      <button type="button" class="hsp-more-btn" data-go-tab="shoes">全部装备 →</button>
    </div>
    <div class="hsp-track">${cardsHtml}</div>
  `;
}

export async function openGearModal(gearId) {
  const cat = await ensureShoesCatalog();
  if (!cat) return;
  const g = (cat.gear || []).find((x) => x.gearId === gearId);
  if (!g) return;
  const modal = document.getElementById("shoe-modal");
  const backdrop = document.getElementById("shoe-modal-backdrop");
  const body = document.getElementById("shoe-modal-body");
  if (!modal || !backdrop || !body) return;
  const b = g.buy || {};
  body.innerHTML = `
    <div class="shoe-modal-stage" style="background:radial-gradient(240px 120px at 50% 55%, #FFFFFF 0%, #EFEAE0 100%);">
      <button id="shoe-modal-close-inner" class="shoe-modal-close" type="button" aria-label="关闭装备弹窗">✕</button>
      <img src="${esc(g.image)}" alt="${esc(g.name)}" loading="lazy" decoding="async" style="border-radius:10px;filter:drop-shadow(0 10px 18px rgba(15,23,42,0.18));" />
    </div>
    <div class="shoe-modal-body">
      <div class="shoe-modal-runner" style="color:#92400E;">${esc(g.brand)} · ${esc(g.badge || g.category)}</div>
      <h3 class="shoe-modal-title">${esc(g.name)}</h3>
      <div class="shoe-modal-hl">${esc(g.subtitle || "")}</div>
      ${b.priceRef ? `<div class="shoe-modal-retail">参考价格：<strong>${esc(b.priceRef)}</strong></div>` : ""}
      ${renderBuyButtons(g, { isGear: true })}
      <p class="shoe-modal-note">${esc(cat.disclaimer || "部分链接含推广返佣，不影响您的购买价格。")}</p>
    </div>
  `;
  body.querySelector("#shoe-modal-close-inner")?.addEventListener("click", closeShoeModal);
  backdrop.hidden = false;
  modal.hidden = false;
}

export async function openShoeModal(shoeId, runnerName = "") {
  const cat = await ensureShoesCatalog();
  if (!cat) return;
  const shoe = cat._shoeById.get(shoeId);
  if (!shoe) return;
  const modal = document.getElementById("shoe-modal");
  const backdrop = document.getElementById("shoe-modal-backdrop");
  const body = document.getElementById("shoe-modal-body");
  if (!modal || !backdrop || !body) return;

  const b = shoe.buy || {};
  const runnerHit = runnerName ? cat._runnerIdx.get(normName(runnerName)) : null;
  const runnerLineHtml = runnerName
    ? `<div class="shoe-modal-runner">${renderRunnerAvatar(runnerName, 28)}<span>${esc(runnerName)}${runnerHit?.event ? ` · ${esc(runnerHit.event)}` : ""}${runnerHit?.note ? `（${esc(runnerHit.note)}）` : ""}</span></div>`
    : `<div class="shoe-modal-wearers">${(shoe.runners || []).map((n) => `<span class="shoe-runner-pill" style="cursor:default">${renderRunnerAvatar(n, 22)}<span>${esc(n)}</span></span>`).join("")}</div>`;

  body.innerHTML = `
    <div class="shoe-modal-stage">
      <button id="shoe-modal-close-inner" class="shoe-modal-close" type="button" aria-label="关闭战靴弹窗">✕</button>
      <img src="${esc(shoe.image)}" alt="${esc(shoe.brand)} ${esc(shoe.name)}" loading="lazy" decoding="async" />
    </div>
    <div class="shoe-modal-body">
      ${runnerLineHtml}
      <h3 class="shoe-modal-title">${esc(shoe.brand)} ${esc(shoe.name)}</h3>
      <div class="shoe-modal-sub">${esc(shoe.colorway)}${shoe.sku ? ` · ${esc(shoe.sku)}` : ""}</div>
      <div class="shoe-modal-hl">${esc(shoe.highlight || "")}</div>
      <div class="shoe-modal-retail">推荐市售款：<strong>${esc(b.retailModel || shoe.name)}</strong>${b.priceRef ? `<br /><span style="color:#6B7280;font-size:12px;">${esc(b.priceRef)}</span>` : ""}</div>
      ${renderBuyButtons(shoe)}
      <p class="shoe-modal-note">${esc(cat.disclaimer || "部分链接含推广返佣，不影响您的购买价格。")}</p>
    </div>
  `;

  body.querySelector("#shoe-modal-close-inner")?.addEventListener("click", closeShoeModal);
  backdrop.hidden = false;
  modal.hidden = false;
}

export function closeShoeModal() {
  const modal = document.getElementById("shoe-modal");
  const backdrop = document.getElementById("shoe-modal-backdrop");
  if (modal) modal.hidden = true;
  if (backdrop) backdrop.hidden = true;
}

let _eventsBound = false;
export function bindShoeGlobalEvents() {
  if (_eventsBound) return;
  _eventsBound = true;
  ensureStyles();

  document.addEventListener("click", async (e) => {
    const openSrvBtn = e.target.closest("[data-open-service]");
    if (openSrvBtn) {
      e.preventDefault();
      const cat = await ensureShoesCatalog();
      const srv = (cat?.services || []).find((x) => x.serviceId === openSrvBtn.dataset.openService);
      if (srv) openServiceModal(srv);
      return;
    }
    const openGearBtn = e.target.closest("[data-open-gear]");
    if (openGearBtn) {
      e.preventDefault();
      e.stopPropagation();
      openGearModal(openGearBtn.dataset.openGear);
      return;
    }
    const openBtn = e.target.closest("[data-open-shoe]");
    if (openBtn) {
      e.preventDefault();
      e.stopPropagation();
      openShoeModal(openBtn.dataset.openShoe, openBtn.dataset.shoeRunner || "");
      return;
    }
    const buyBtn = e.target.closest("[data-shoe-buy]");
    if (buyBtn) {
      e.preventDefault();
      const cat = await ensureShoesCatalog();
      const isGear = Boolean(buyBtn.dataset.gearId);
      const item = isGear
        ? (cat?.gear || []).find((g) => g.gearId === buyBtn.dataset.gearId)
        : cat?._shoeById.get(buyBtn.dataset.shoeId);
      if (!item) return;
      const b = item.buy || {};
      const ch = buyBtn.dataset.shoeBuy;
      if (ch === "jd") {
        const kw = b.jdSearchKeyword || b.retailModel || item.name;
        await copyText(kw);
        showToast(`已复制「${kw}」，打开京东 App 粘贴即可搜同款`);
      } else {
        if (b.tbTkl) {
          await copyText(b.tbTkl);
          showToast("已复制淘口令，打开淘宝 App 自动弹出同款");
        } else {
          const kw = b.tbSearchKeyword || b.retailModel || item.name;
          await copyText(kw);
          showToast(`已复制「${kw}」，打开淘宝 App 粘贴即可搜同款`);
        }
      }
    }
  });

  document.getElementById("shoe-modal-backdrop")?.addEventListener("click", closeShoeModal);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeShoeModal();
  });
}
