/* =====================================================================
   unsigned 中转站 · 60-motion.js —— 富动态交互层运行时(合并序最后一件)
   ---------------------------------------------------------------------
   职责:
     a) 光标追踪: 悬停卡片写 --mx/--my(rAF 节流,离开清除)驱动聚光高光;
     b) 主 CTA 磁吸: 按光标偏移写 --un-mag-x/-y(≤4px 极小位移),离开回弹;
     c) count-up: 首页统计数字入视口从 0 滚到目标 —— 但页面自带原生 Counter
        已用 IntersectionObserver+rAF 从 "0+" 动到目标,本层严格【避让】: 首见
        即为 0 的数字判定为原生所有,永不接管(白名单 + data 防重),只对确属
        静态正值的数字兜底做 count-up,杜绝双重动画抖动;
     d) .un-reveal 的 IntersectionObserver 进场;
     e) 首页保守打标 reveal 容器(<section>,带 sticky/fixed 规避与兜底显现)。
   纪律:
     - 独立 <script> 亦安全: 自身 IIFE + 总 try/catch;并入 unsigned.js 外壳后
       会被 merge.py 再包一层 try/catch,双保险。
     - 零外部请求: 不触网、不碰表单值、不拦截事件(仅 passive 监听);
       不 patch history(路由重绑靠 #root 观察 + popstate,history 已由
       00-runtime 唯一 patch)。
     - DOM 观察锁 #root 最小作用域,150ms 节流;动画只写 transform/opacity 相关
       的 CSS 变量与 class;reduced-motion 下运动模块整体禁用。
   ===================================================================== */
(function () {
  'use strict';

  try {
    var W = window;
    var D = document;
    if (!W || !D || !D.documentElement) return;
    if (W.__unMotion) return;
    W.__unMotion = true;

    var docEl = D.documentElement;
    var EASE_DUR = 1500;

    var reduced = false;
    try {
      reduced = !!(W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) { reduced = false; }

    function on(target, type, fn) {
      try {
        target.addEventListener(type, fn, { passive: true });
      } catch (e) {
        try { target.addEventListener(type, fn, false); } catch (_) { /* noop */ }
      }
    }

    function clamp(v, lo, hi) {
      return v < lo ? lo : (v > hi ? hi : v);
    }

    /* 标记运动层已激活: reveal 的隐藏初始态挂在 html.un-motion 之下,
       本类未加 = JS 缺席 = 内容永远可见(安全门)。 */
    try {
      if (!docEl.classList.contains('un-motion')) docEl.classList.add('un-motion');
    } catch (e) { /* noop */ }

    /* ==================================================================
       a+b) 光标追踪聚光 + 主 CTA 磁吸(单一 mousemove 委托 + rAF 节流)
       仅在非 reduced 下启用(纯运动效果)。
       ================================================================== */
    var CARD_SEL = '[data-slot="card"], .group.rounded-xl.border';
    var CTA_SEL = 'button.bg-primary, a.bg-primary.inline-flex';

    function setupPointer() {
      var lastX = 0, lastY = 0, hasEv = false, frame = 0;
      var lastCard = null, lastCta = null;

      function clearCard() {
        if (lastCard) {
          try {
            lastCard.style.removeProperty('--mx');
            lastCard.style.removeProperty('--my');
          } catch (e) { /* noop */ }
          lastCard = null;
        }
      }
      function clearCta() {
        if (lastCta) {
          try {
            lastCta.style.removeProperty('--un-mag-x');
            lastCta.style.removeProperty('--un-mag-y');
          } catch (e) { /* noop */ }
          lastCta = null;
        }
      }

      function process() {
        frame = 0;
        if (!hasEv) return;
        var x = lastX, y = lastY;
        var node = D.elementFromPoint(x, y);
        if (!node) { clearCard(); clearCta(); return; }

        // 聚光: 定位光标相对卡片的像素坐标
        var card = node.closest ? node.closest(CARD_SEL) : null;
        if (card !== lastCard) clearCard();
        if (card) {
          var cr = card.getBoundingClientRect();
          try {
            card.style.setProperty('--mx', Math.round(x - cr.left) + 'px');
            card.style.setProperty('--my', Math.round(y - cr.top) + 'px');
          } catch (e) { /* noop */ }
          lastCard = card;
        }

        // 磁吸: 主 CTA 向光标极小位移(≤4px)
        var cta = node.closest ? node.closest(CTA_SEL) : null;
        if (cta !== lastCta) clearCta();
        if (cta) {
          var br = cta.getBoundingClientRect();
          var dx = x - (br.left + br.width / 2);
          var dy = y - (br.top + br.height / 2);
          try {
            cta.style.setProperty('--un-mag-x', clamp(dx * 0.16, -4, 4).toFixed(2) + 'px');
            cta.style.setProperty('--un-mag-y', clamp(dy * 0.16, -4, 4).toFixed(2) + 'px');
          } catch (e) { /* noop */ }
          lastCta = cta;
        }
      }

      on(D, 'mousemove', function (ev) {
        lastX = ev.clientX;
        lastY = ev.clientY;
        hasEv = true;
        if (!frame) frame = W.requestAnimationFrame(process);
      });
      // 指针离开窗口 → 全部回弹清除
      on(D, 'mouseleave', function () { clearCard(); clearCta(); });
      on(W, 'blur', function () { clearCard(); clearCta(); });
    }

    /* ==================================================================
       c) count-up(避让原生 Counter)
       ================================================================== */
    var COUNT_SEL = '[class~="tabular-nums"]';

    function parseNum(text) {
      if (text == null) return null;
      var m = String(text).trim().match(/^(\D*?)([\d.,]*\d)(\D*)$/);
      if (!m) return null;
      var raw = m[2].replace(/,/g, '');
      var val = parseFloat(raw);
      if (!isFinite(val)) return null;
      var decimals = 0;
      var dot = raw.indexOf('.');
      if (dot !== -1) decimals = raw.length - dot - 1;
      return { prefix: m[1], num: val, suffix: m[3], decimals: decimals };
    }

    function fmt(v, decimals) {
      if (decimals > 0) return v.toFixed(decimals);
      try { return Math.round(v).toLocaleString(); }
      catch (e) { return String(Math.round(v)); }
    }

    function runCount(el, spec) {
      var start = 0;
      try {
        start = (W.performance && W.performance.now) ? W.performance.now() : Date.now();
      } catch (e) { start = Date.now(); }
      function step(now) {
        var t = (now - start) / EASE_DUR;
        if (t < 0) t = 0;
        if (t > 1) t = 1;
        var eased = 1 - Math.pow(1 - t, 3);
        try {
          el.textContent = spec.prefix + fmt(eased * spec.num, spec.decimals) + spec.suffix;
        } catch (e) { return; }
        if (t < 1) W.requestAnimationFrame(step);
      }
      W.requestAnimationFrame(step);
    }

    var countObs = null;
    function ensureCountObs() {
      if (countObs || typeof W.IntersectionObserver !== 'function') return;
      countObs = new W.IntersectionObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) {
          var en = entries[i];
          if (!en.isIntersecting) continue;
          var el = en.target;
          if (el.getAttribute('data-un-count') !== 'watch') { countObs.unobserve(el); continue; }
          el.setAttribute('data-un-count', 'running');
          countObs.unobserve(el);
          startWatched(el);
        }
      }, { threshold: 0.5 });
    }

    // 对"首见为正值"的候选: 先隔帧校验是否静态(排除原生动画进行中),静态才接管
    function startWatched(el) {
      var t0 = el.textContent;
      var spec0 = parseNum(t0);
      if (!spec0) return;
      W.requestAnimationFrame(function () {
        if (el.textContent !== t0) {
          // 值在变 → 原生 Counter 正在跑,交还
          try { el.setAttribute('data-un-count', 'native'); } catch (e) { /* noop */ }
          return;
        }
        runCount(el, spec0);
      });
    }

    function scanCount() {
      if (reduced) return;
      if (!docEl.classList.contains('un-route-home')) return;
      var root = D.getElementById('root');
      if (!root) return;
      var els = root.querySelectorAll(COUNT_SEL);
      for (var i = 0; i < els.length; i++) {
        var el = els[i];
        if (el.getAttribute('data-un-count')) continue;
        var spec = parseNum(el.textContent);
        // 首见即为 0(或无法解析)→ 判为原生 Counter 静息态,永久避让
        if (!spec || spec.num === 0) {
          try { el.setAttribute('data-un-count', 'native'); } catch (e) { /* noop */ }
          continue;
        }
        // 首见为正值 → 疑似静态数字,入观察,进视口再隔帧确认后接管
        try { el.setAttribute('data-un-count', 'watch'); } catch (e) { continue; }
        ensureCountObs();
        if (countObs) countObs.observe(el);
        else { el.setAttribute('data-un-count', 'native'); }
      }
    }

    /* ==================================================================
       d+e) reveal 观察 + 首页保守打标
       ================================================================== */
    var revealObs = null;
    function ensureRevealObs() {
      if (revealObs || typeof W.IntersectionObserver !== 'function') return;
      revealObs = new W.IntersectionObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) {
          var en = entries[i];
          if (!en.isIntersecting) continue;
          try { en.target.classList.add('in'); } catch (e) { /* noop */ }
          revealObs.unobserve(en.target);
        }
      }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });
    }

    function revealAllNow() {
      var root = D.getElementById('root');
      if (!root) return;
      var els = root.querySelectorAll('.un-reveal');
      for (var i = 0; i < els.length; i++) {
        try { els[i].classList.add('in'); } catch (e) { /* noop */ }
      }
    }

    function tagReveal() {
      if (reduced) return; // 静止偏好: 不打标 → 内容常显
      if (!docEl.classList.contains('un-route-home')) return;
      var root = D.getElementById('root');
      if (!root) return;
      ensureRevealObs();
      if (!revealObs) return;
      var secs = root.querySelectorAll('section');
      for (var i = 0; i < secs.length; i++) {
        var s = secs[i];
        if (s.classList.contains('un-reveal')) continue;
        if (!s.firstElementChild) continue;
        // 规避: 内含 sticky/fixed 的容器(transform 会改变其定位基准)
        if (s.querySelector('[class*="sticky"], [class*="fixed"]')) continue;
        try {
          s.classList.add('un-reveal');
          revealObs.observe(s);
        } catch (e) { /* noop */ }
      }
    }

    /* ==================================================================
       扫描调度 + SPA 重绑(#root 观察 150ms 节流 + popstate;不 patch history)
       ================================================================== */
    var lastPath = null;
    function scan() {
      try { scanCount(); } catch (e) { /* noop */ }
      try { tagReveal(); } catch (e) { /* noop */ }
    }

    function onRouteMaybeChanged() {
      var p = W.location.pathname;
      if (p !== lastPath) lastPath = p;
      scan();
    }

    function observeRoot() {
      var root = D.getElementById('root');
      if (!root) {
        W.setTimeout(function () {
          try { observeRoot(); } catch (e) { /* noop */ }
        }, 60);
        return;
      }
      var scheduled = false;
      var mo = new MutationObserver(function () {
        if (scheduled) return;
        scheduled = true;
        W.setTimeout(function () {
          scheduled = false;
          try { onRouteMaybeChanged(); } catch (e) { /* noop */ }
        }, 150);
      });
      mo.observe(root, { childList: true, subtree: true });
      scan();
    }

    /* ==================================================================
       启动
       ================================================================== */
    function boot() {
      if (!reduced) {
        try { setupPointer(); } catch (e) { /* noop */ }
      }
      try { observeRoot(); } catch (e) { /* noop */ }
      on(W, 'popstate', function () {
        W.setTimeout(function () {
          try { onRouteMaybeChanged(); } catch (e) { /* noop */ }
        }, 60);
      });
      // 兜底: 任何 .un-reveal 若因观察器停摆未归位,1.6s 后强制显现,绝不吞内容
      W.setTimeout(function () {
        try { revealAllNow(); } catch (e) { /* noop */ }
      }, 1600);
    }

    if (D.body) {
      boot();
    } else {
      D.addEventListener('DOMContentLoaded', function () {
        try { boot(); } catch (e) { /* noop */ }
      });
    }
  } catch (e) {
    try {
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('[unsigned] motion layer disabled:', e);
      }
    } catch (_) { /* 彻底静默 */ }
  }
})();
