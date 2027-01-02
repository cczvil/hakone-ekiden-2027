/**
 * 21 校定制田径背心 + 运动短裤 + 竖排汉字绶带（襷）SVG 渲染器
 * 参考箱根驿传官网 / 读卖新闻 / 日テレ NTV 视觉规范，零外部图片依赖。
 */

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

let _uniformGradSeq = 0;

/**
 * 渲染一所大学的完整队服（背心 + 短裤）与右侧竖排校名绶带（襷）。
 * @param {object} team - teams.json 中的学校对象
 * @param {object} opts - { size: "md" | "sm" | "lg", showTasuki: boolean }
 */
export function renderUniformSvg(team, opts = {}) {
  const u = team.uniform || {};
  const singlet = u.singlet || team.tasuki?.primary || "#1A242B";
  const accent = u.singletAccent || "#FFFFFF";
  const shorts = u.shorts || "#1A242B";
  const mark = u.mark || team.shortName.slice(0, 2);
  const markColor = u.markColor || "#FFFFFF";
  const tasukiBg = u.tasukiBg || team.tasuki?.primary || "#D70016";
  const tasukiBorder = u.tasukiBorder || "#1A1D21";
  const tasukiText = u.tasukiText || "#FFFFFF";
  const showTasuki = opts.showTasuki !== false;
  const vbWidth = showTasuki ? 108 : 74;

  // 不同学校的背心装饰变化
  let patternOverlay = "";
  if (team.id === "kokugakuin") {
    const gid = `g-koku-${++_uniformGradSeq}`;
    patternOverlay = `
      <defs>
        <linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#111113"/>
          <stop offset="48%" stop-color="#C81E2B"/>
          <stop offset="100%" stop-color="#111113"/>
        </linearGradient>
      </defs>
      <path d="M16 8 H28 Q37 22 46 8 H58 L58 24 C50 28 50 42 58 46 V54 H16 V46 C24 42 24 28 16 24 Z" fill="url(#${gid})" stroke="#1A1D21" stroke-width="1.4"/>
    `;
  } else if (team.id === "soka") {
    patternOverlay = `
      <rect x="26" y="10" width="22" height="44" fill="${esc(accent)}" opacity="0.9"/>
    `;
  } else if (team.id === "chuogakuin") {
    patternOverlay = `
      <path d="M16 36 L58 22 V30 L16 44 Z" fill="#18181B" opacity="0.18"/>
    `;
  } else if (team.id === "senshu" || team.id === "chuo" || team.id === "komazawa" || team.id === "teikyo" || team.id === "nittai" || team.id === "kanagawa") {
    patternOverlay = `
      <rect x="16" y="8" width="4" height="46" fill="${esc(accent)}" opacity="0.92"/>
      <rect x="54" y="8" width="4" height="46" fill="${esc(accent)}" opacity="0.92"/>
    `;
  } else {
    patternOverlay = `
      <path d="M16 14 L23 14 L23 54 L16 54 Z M51 14 L58 14 L58 54 L51 54 Z" fill="${esc(accent)}" opacity="0.24"/>
    `;
  }

  // 胸前文字或圆徽
  let chestMark = "";
  if (u.markType === "circle") {
    chestMark = `
      <circle cx="37" cy="33" r="10.5" fill="none" stroke="${esc(markColor)}" stroke-width="2.2"/>
      <text x="37" y="37.5" text-anchor="middle" font-size="11.5" font-weight="800" fill="${esc(markColor)}" font-family="serif">${esc(mark)}</text>
    `;
  } else if (u.markType === "bold") {
    chestMark = `
      <text x="37" y="40" text-anchor="middle" font-size="22" font-weight="900" fill="${esc(markColor)}" font-family="Georgia, Arial, sans-serif">${esc(mark)}</text>
    `;
  } else {
    const fsize = mark.length >= 3 ? 9.5 : 11.5;
    chestMark = `
      <text x="37" y="37" text-anchor="middle" font-size="${fsize}" font-weight="800" fill="${esc(markColor)}" letter-spacing="0.5">${esc(mark)}</text>
    `;
  }

  // 竖排绶带校名（截取简洁汉字避免溢出）
  const vName = (team.jpName || team.name).replace(/大学|大學/g, "").slice(0, 4);
  const vFont = vName.length >= 4 ? 10 : 11.5;
  const tasukiSvg = showTasuki
    ? `
      <g transform="translate(76, 6)">
        <rect x="0" y="0" width="22" height="88" rx="2" fill="${esc(tasukiBorder)}" />
        <rect x="3" y="2" width="16" height="84" rx="1" fill="${esc(tasukiBg)}" />
        <text x="11" y="46" text-anchor="middle" dominant-baseline="central" font-size="${vFont}" font-weight="800"
          fill="${esc(tasukiText)}" writing-mode="tb" glyph-orientation-vertical="0" letter-spacing="1.5" font-family="serif">${esc(vName)}</text>
      </g>
    `
    : "";

  return `
    <svg class="uniform-svg uniform-${opts.size || "md"}" viewBox="0 0 ${vbWidth} 100" aria-hidden="true">
      <!-- 背心主体 -->
      <path d="M16 8 H28 Q37 22 46 8 H58 L58 24 C50 28 50 42 58 46 V54 H16 V46 C24 42 24 28 16 24 Z"
        fill="${esc(singlet)}" stroke="#1A1D21" stroke-width="1.5" stroke-linejoin="round"/>
      ${patternOverlay}
      ${chestMark}
      <!-- 短裤主体 -->
      <path d="M17 58 H57 V82 L41 92 L37 83 L33 92 L17 82 Z"
        fill="${esc(shorts)}" stroke="#1A1D21" stroke-width="1.5" stroke-linejoin="round"/>
      <line x1="17" y1="62" x2="57" y2="62" stroke="${esc(accent)}" stroke-width="2" opacity="0.85"/>
      <line x1="37" y1="62" x2="37" y2="83" stroke="#1A1D21" stroke-width="0.9" opacity="0.35"/>
      ${tasukiSvg}
    </svg>
  `;
}

/**
 * 渲染日テレ NTV 风深炭横廊里的竖排彩色绶带卡。
 */
export function renderVerticalTasukiCard(team, isMyTeam = false) {
  const u = team.uniform || {};
  const bg = u.tasukiBg || team.tasuki?.primary || "#D70016";
  const border = u.tasukiBorder || "rgba(255,255,255,0.22)";
  const textColor = u.tasukiText || "#FFFFFF";
  const displayName = (team.jpName || team.name).slice(0, 6);
  return `
    <button class="ntv-tasuki-card ${isMyTeam ? "is-my-team" : ""}" data-open-team="${esc(team.id)}" type="button"
      style="--tasuki-bg:${esc(bg)};--tasuki-border:${esc(border)};--tasuki-text:${esc(textColor)}"
      aria-label="查看${esc(team.name)}档案">
      <span class="ntv-tasuki-name">${esc(displayName)}</span>
      ${isMyTeam ? `<span class="ntv-tasuki-star" aria-label="我的主队">★</span>` : ""}
    </button>
  `;
}

/**
 * 渲染读卖新闻风带循环摆臂迈腿动画的奔跑小人 SVG（放在鲜红 CTA 胶囊按钮右侧）。
 */
export function renderRunningIconSvg() {
  return `
    <svg class="cta-runner-svg" viewBox="0 0 42 46" aria-hidden="true">
      <g class="runner-bob">
        <!-- 头 -->
        <circle cx="24" cy="9" r="5" fill="#1A1D21"/>
        <!-- 后腿 -->
        <path class="runner-leg-back" d="M21 28 L13 36 L7 39" fill="none" stroke="#F6C8A9" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
        <!-- 后臂 -->
        <path class="runner-arm-back" d="M22 18 L14 23 L10 19" fill="none" stroke="#F6C8A9" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
        <!-- 背心躯干 -->
        <path d="M19 15 L27 15 L25 29 L17 28 Z" fill="#2563EB" stroke="#FFFFFF" stroke-width="1"/>
        <!-- 绶带 -->
        <line x1="25" y1="15" x2="18" y2="27" stroke="#FACC15" stroke-width="2"/>
        <!-- 短裤 -->
        <path d="M17 27 L25 27 L26 32 L16 32 Z" fill="#FFFFFF"/>
        <!-- 前腿 -->
        <path class="runner-leg-front" d="M23 29 L30 34 L34 42" fill="none" stroke="#F6C8A9" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
        <!-- 前臂 -->
        <path class="runner-arm-front" d="M24 18 L32 22 L35 16" fill="none" stroke="#F6C8A9" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
    </svg>
  `;
}
