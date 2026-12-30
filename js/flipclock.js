/**
 * 复古机场 / 车站机械式翻页钟组件（Split-Flap Display）
 * 零外部依赖；仅在数字实际变化时触发上半片下落 + 下半片展开的 3D 翻页动画。
 */

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const FLIP_DURATION_MS = 480;

const flapStateMap = new WeakMap();

function ensureMarkup(el, val) {
  el.classList.add("sf-card");
  el.setAttribute("aria-label", String(val));
  el.innerHTML = `
    <span class="sf-half sf-top" aria-hidden="true"><span class="sf-glyph">${val}</span></span>
    <span class="sf-half sf-bottom" aria-hidden="true"><span class="sf-glyph">${val}</span></span>
    <span class="sf-half sf-flap-top" aria-hidden="true"><span class="sf-glyph">${val}</span></span>
    <span class="sf-half sf-flap-bottom" aria-hidden="true"><span class="sf-glyph">${val}</span></span>
    <span class="sf-hinge" aria-hidden="true"></span>
  `;
  const state = {
    value: val,
    timer: null,
    topGlyph: el.querySelector(".sf-top .sf-glyph"),
    bottomGlyph: el.querySelector(".sf-bottom .sf-glyph"),
    flapTopGlyph: el.querySelector(".sf-flap-top .sf-glyph"),
    flapBottomGlyph: el.querySelector(".sf-flap-bottom .sf-glyph"),
  };
  flapStateMap.set(el, state);
  return state;
}

export function initSplitFlap(el, initialVal) {
  if (!el) return;
  const val = String(initialVal ?? "00");
  const prev = flapStateMap.get(el);
  if (prev?.timer) {
    clearTimeout(prev.timer);
    prev.timer = null;
  }
  ensureMarkup(el, val);
}

export function setSplitFlap(el, nextVal) {
  if (!el) return;
  const val = String(nextVal ?? "00");
  let state = flapStateMap.get(el);
  if (!state) {
    ensureMarkup(el, val);
    return;
  }
  if (state.value === val) return;

  const prefersReduced =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia(REDUCED_MOTION_QUERY).matches;

  if (state.timer) {
    clearTimeout(state.timer);
    state.timer = null;
    el.classList.remove("is-flipping");
    state.bottomGlyph.textContent = state.value;
    state.flapTopGlyph.textContent = state.value;
  }

  const prevVal = state.value;
  state.value = val;
  el.setAttribute("aria-label", val);

  if (prefersReduced) {
    state.topGlyph.textContent = val;
    state.bottomGlyph.textContent = val;
    state.flapTopGlyph.textContent = val;
    state.flapBottomGlyph.textContent = val;
    return;
  }

  // 翻页前：静态上半 & 翻页下半先切为新值；静态下半 & 翻页上半保持旧值
  state.topGlyph.textContent = val;
  state.flapBottomGlyph.textContent = val;
  state.bottomGlyph.textContent = prevVal;
  state.flapTopGlyph.textContent = prevVal;

  el.classList.remove("is-flipping");
  // 强制重排以重新触发 CSS keyframe 动画
  void el.offsetWidth;
  el.classList.add("is-flipping");

  state.timer = setTimeout(() => {
    state.bottomGlyph.textContent = state.value;
    state.flapTopGlyph.textContent = state.value;
    el.classList.remove("is-flipping");
    state.timer = null;
  }, FLIP_DURATION_MS);
}
