/* =====================================================================
   unsigned 中转站 · unsigned.js — 运行时(合并产物) v1.0.0 (2026-07-18)
   生成: build/tools/merge.py 合并 parts/{00-runtime,10-auth-edu,
   20-wallet-handoff}.js;完整注释见 parts/(此处剥离整行注释省预算)。
   纪律: 单一 IIFE + 总体 try/catch;零外部请求;不碰 fetch/XHR;
   不改表单提交;history 仅由 00-runtime 模块 patch 一次。
   ===================================================================== */
(function () {
  'use strict';
  function __unFail(mod, e) {
    try {
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('[unsigned] module disabled:', mod, e);
      }
    } catch (_) { /* 彻底静默 */ }
  }
  try {
  /* ---- module: 00-runtime.js ---- */
  try {
(function () {
  'use strict';
  var W = window;
  var D = document;
  if (W.__unsigned) return; // 防重复注入
  var BRAND_NAME = 'unsigned 中转站';
  var DEFAULT_NAME = 'New API'; // status.system_name 数据值,非 i18n key
  var LOGO_MARK = '/theme/logo-mark.png';
  var api = {
    version: '1.0.0',
    route: null, // { path, tag, classes } 最近一次 syncRoute 结果
    stars: null, // 星光控制器 { start, stop, rebuild, canvas }
    syncRoute: null,
    rebrand: null,
    errors: [] // 各子系统捕获的异常摘要(调试用)
  };
  function guard(name, fn) {
    try {
      return fn();
    } catch (e) {
      try {
        api.errors.push(name + ': ' + (e && e.message ? e.message : String(e)));
      } catch (_) { /* noop */ }
    }
  }
  function forceDark() {
    var html = D.documentElement;
    try {
      D.cookie = 'vite-ui-theme=dark;path=/;max-age=31536000;SameSite=Lax';
    } catch (e) { /* cookie 被禁时 CSS :root 同值兜底 */ }
    if (!html.classList.contains('dark')) html.classList.add('dark');
    if (html.classList.contains('light')) html.classList.remove('light');
    var mo = new MutationObserver(function () {
      if (!html.classList.contains('dark')) html.classList.add('dark');
      if (html.classList.contains('light')) html.classList.remove('light');
    });
    mo.observe(html, { attributes: true, attributeFilter: ['class'] });
    setMetaThemeColor();
  }
  function setMetaThemeColor() {
    var meta = D.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = D.createElement('meta');
      meta.setAttribute('name', 'theme-color');
      if (D.head) D.head.appendChild(meta);
    }
    if (meta.getAttribute('content') !== '#0A0A0B') {
      meta.setAttribute('content', '#0A0A0B');
    }
  }
  var AXIS_ATTRS = [
    'data-theme-preset',
    'data-theme-radius',
    'data-theme-scale',
    'data-theme-font'
  ];
  function stripThemeAxes() {
    var i;
    var cookies = ['theme_preset', 'theme_radius', 'theme_scale', 'theme_font'];
    for (i = 0; i < cookies.length; i++) {
      try {
        D.cookie = cookies[i] + '=;path=/;max-age=0';
      } catch (e) { /* noop */ }
    }
    var body = D.body;
    var strip = function () {
      for (var k = 0; k < AXIS_ATTRS.length; k++) {
        if (body.hasAttribute(AXIS_ATTRS[k])) body.removeAttribute(AXIS_ATTRS[k]);
      }
    };
    strip();
    new MutationObserver(strip).observe(body, {
      attributes: true,
      attributeFilter: AXIS_ATTRS
    });
    body.setAttribute('data-unsigned', '1');
  }
  var AUTH_ROUTES = [
    '/sign-in',
    '/sign-up',
    '/register', // 跳转壳,冗余保留;真实注册页 = /sign-up
    '/forgot-password',
    '/otp',
    '/reset',
    '/user/reset',
    '/oauth'
  ];
  var CONSOLE_ROUTES = [
    '/dashboard',
    '/keys',
    '/profile',
    '/usage-logs',
    '/models',
    '/playground',
    '/chat',
    '/chat2link',
    '/channels',
    '/users',
    '/system-settings',
    '/system-info',
    '/console'
  ];
  var ALL_ROUTE_CLASSES = [
    'un-route-auth',
    'un-route-console',
    'un-route-wallet',
    'un-route-subs',
    'un-route-pricing',
    'un-route-home'
  ];
  function startsWithRoute(path, base) {
    return path === base || path.indexOf(base + '/') === 0;
  }
  function matchAny(path, list) {
    for (var i = 0; i < list.length; i++) {
      if (startsWithRoute(path, list[i])) return true;
    }
    return false;
  }
  function classifyRoute(path) {
    if (matchAny(path, AUTH_ROUTES)) {
      return { tag: 'auth', classes: ['un-route-auth'] };
    }
    if (startsWithRoute(path, '/wallet') || startsWithRoute(path, '/console/topup')) {
      return { tag: 'topup', classes: ['un-route-console', 'un-route-wallet'] };
    }
    if (
      startsWithRoute(path, '/subscriptions') ||
      startsWithRoute(path, '/redemption-codes')
    ) {
      return { tag: 'subs', classes: ['un-route-console', 'un-route-subs'] };
    }
    if (startsWithRoute(path, '/pricing')) {
      return { tag: 'pricing', classes: ['un-route-pricing'] };
    }
    if (matchAny(path, CONSOLE_ROUTES)) {
      return { tag: 'console', classes: ['un-route-console'] };
    }
    if (path === '/' || startsWithRoute(path, '/about') || startsWithRoute(path, '/rankings')) {
      return { tag: 'home', classes: ['un-route-home'] };
    }
    return { tag: 'other', classes: [] };
  }
  var lastPath = null;
  function syncRoute(force) {
    var path = W.location.pathname;
    if (!force && path === lastPath) return; // 早退纪律(observer 兜底高频触发)
    lastPath = path;
    var r = classifyRoute(path);
    api.route = { path: path, tag: r.tag, classes: r.classes };
    if (D.body) D.body.setAttribute('data-un-route', r.tag);
    var html = D.documentElement;
    for (var i = 0; i < ALL_ROUTE_CLASSES.length; i++) {
      var cls = ALL_ROUTE_CLASSES[i];
      var want = r.classes.indexOf(cls) !== -1;
      if (want && !html.classList.contains(cls)) html.classList.add(cls);
      else if (!want && html.classList.contains(cls)) html.classList.remove(cls);
    }
    updateStars();
  }
  function patchHistory() {
    var methods = ['pushState', 'replaceState'];
    for (var i = 0; i < methods.length; i++) {
      (function (m) {
        var orig = W.history[m];
        if (typeof orig !== 'function') return;
        W.history[m] = function () {
          var ret = orig.apply(this, arguments); // 参数/行为原样透传,仅展示层附挂
          try {
            syncRoute(false);
          } catch (e) { /* 展示层失败不影响导航 */ }
          return ret;
        };
      })(methods[i]);
    }
    W.addEventListener('popstate', function () {
      guard('popstate', function () {
        syncRoute(false);
      });
    });
  }
  function createStars() {
    var canvas = D.createElement('canvas');
    canvas.id = 'un-stars';
    canvas.setAttribute('aria-hidden', 'true');
    var st = canvas.style;
    st.position = 'fixed';
    st.top = '0';
    st.left = '0';
    st.width = '100%';
    st.height = '100%';
    st.zIndex = '0';
    st.pointerEvents = 'none';
    st.display = 'none';
    D.body.insertBefore(canvas, D.body.firstChild);
    var ctx = canvas.getContext('2d');
    var stars = [];
    var running = false;
    var rafId = 0;
    var lastDraw = 0;
    var reduced = false;
    try {
      var mq = W.matchMedia('(prefers-reduced-motion: reduce)');
      reduced = mq.matches;
      var onMq = function () {
        reduced = mq.matches;
        guard('stars.mq', function () {
          if (canvas.style.display !== 'none') {
            stopLoop();
            show();
          }
        });
      };
      if (mq.addEventListener) mq.addEventListener('change', onMq);
      else if (mq.addListener) mq.addListener(onMq);
    } catch (e) { /* 视为无 reduce 偏好 */ }
    function dpr() {
      return Math.min(W.devicePixelRatio || 1, 2);
    }
    function nowSec() {
      return (W.performance && W.performance.now ? W.performance.now() : Date.now()) / 1000;
    }
    function rebuild() {
      var w = W.innerWidth;
      var h = W.innerHeight;
      var d = dpr();
      canvas.width = Math.max(1, Math.round(w * d));
      canvas.height = Math.max(1, Math.round(h * d));
      var count = Math.min(Math.floor((w * h) / 10000), 280);
      stars = [];
      for (var i = 0; i < count; i++) {
        var bright = Math.random() < 0.06;
        var base = bright
          ? 0.15 + Math.random() * 0.35 // bright 星,上限 0.5
          : 0.08 + 0.27 * Math.pow(Math.random(), 2); // 平方偏置,多数≈0.1
        stars.push({
          x: Math.random() * w,
          y: Math.random() * h,
          r: 0.5 + Math.random() * 1.0,
          a: base,
          T: 4 + Math.random() * 5, // 周期 4-9s
          p: Math.random() * Math.PI * 2
        });
      }
    }
    function draw(tSec) {
      var d = dpr();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#EDEDF2';
      for (var i = 0; i < stars.length; i++) {
        var s = stars[i];
        var alpha = reduced
          ? s.a
          : s.a * (0.6 + 0.4 * Math.sin((Math.PI * 2 * tSec) / s.T + s.p));
        if (alpha <= 0) continue;
        ctx.globalAlpha = alpha;
        var size = s.r * d;
        ctx.fillRect(s.x * d, s.y * d, size, size); // ≤1.5px 尺度方点即星点,快于 arc
      }
      ctx.globalAlpha = 1;
    }
    function loop(ts) {
      rafId = 0;
      if (!running) return;
      if (ts - lastDraw >= 66) { // 15fps 节流(周期 4-9s 视觉无损,CPU<1.5%)
        lastDraw = ts;
        draw(ts / 1000);
      }
      rafId = W.requestAnimationFrame(loop);
    }
    function stopLoop() {
      running = false;
      if (rafId) {
        W.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }
    function show() {
      canvas.style.display = 'block';
      if (!stars.length) rebuild();
      if (reduced) {
        stopLoop();
        draw(nowSec()); // 静态一帧,不启动循环
        return;
      }
      if (running) return;
      running = true;
      lastDraw = 0;
      rafId = W.requestAnimationFrame(loop);
    }
    function hide() {
      stopLoop();
      canvas.style.display = 'none';
    }
    D.addEventListener('visibilitychange', function () {
      guard('stars.visibility', function () {
        if (D.hidden) {
          stopLoop(); // 标签页隐藏 → 0 CPU
        } else if (api.route && api.route.tag === 'auth') {
          show();
        }
      });
    });
    var resizeTimer = 0;
    W.addEventListener('resize', function () {
      if (resizeTimer) W.clearTimeout(resizeTimer);
      resizeTimer = W.setTimeout(function () {
        resizeTimer = 0;
        guard('stars.resize', function () {
          if (canvas.style.display === 'none') {
            stars = []; // 下次 show() 时按新尺寸重建
            return;
          }
          rebuild(); // 兼含 DPR 变化(跨屏拖动)
          if (reduced || !running) draw(nowSec());
        });
      }, 200);
    });
    return { start: show, stop: hide, rebuild: rebuild, canvas: canvas };
  }
  function updateStars() {
    if (!api.stars) return;
    var isAuth = api.route && api.route.tag === 'auth';
    if (isAuth && !D.hidden) api.stars.start();
    else api.stars.stop();
  }
  function applyTitle() {
    var t = D.title;
    if (!t) {
      D.title = BRAND_NAME;
      return;
    }
    if (t.indexOf(DEFAULT_NAME) !== -1) {
      D.title = t.split(DEFAULT_NAME).join(BRAND_NAME); // 幂等: 替换后不再含源串
    }
  }
  function applyMetaTitle() {
    var meta = D.querySelector('meta[name="title"]');
    if (!meta) return;
    var c = meta.getAttribute('content') || '';
    if (c.indexOf(DEFAULT_NAME) !== -1) {
      meta.setAttribute('content', c.split(DEFAULT_NAME).join(BRAND_NAME));
    }
  }
  function ensureFavicon() {
    var links = D.querySelectorAll('link[rel~="icon"]');
    var ok = false;
    for (var i = 0; i < links.length; i++) {
      var href = links[i].getAttribute('href') || '';
      if (href === LOGO_MARK) {
        if (ok && links[i].parentNode) links[i].parentNode.removeChild(links[i]); // 去重
        else ok = true;
      } else if (links[i].parentNode) {
        links[i].parentNode.removeChild(links[i]);
      }
    }
    if (!ok && D.head) {
      var l = D.createElement('link');
      l.setAttribute('rel', 'icon');
      l.setAttribute('type', 'image/png');
      l.setAttribute('href', LOGO_MARK);
      D.head.appendChild(l);
    }
  }
  function observeHead() {
    applyTitle();
    applyMetaTitle();
    ensureFavicon();
    if (!D.head) return;
    var scheduled = false;
    var mo = new MutationObserver(function () {
      if (scheduled) return;
      scheduled = true;
      W.setTimeout(function () {
        scheduled = false;
        guard('brand.title', applyTitle);
        guard('brand.metaTitle', applyMetaTitle);
        guard('brand.favicon', ensureFavicon);
        guard('brand.themeColor', setMetaThemeColor);
      }, 100);
    });
    mo.observe(D.head, { childList: true, subtree: true, characterData: true });
  }
  var TEXT_WHITELIST_SELECTOR = 'h1, a[href="/"] span';
  function rebrandDom() {
    var root = D.getElementById('root');
    if (!root) return;
    var els = root.querySelectorAll(TEXT_WHITELIST_SELECTOR);
    var i, j;
    for (i = 0; i < els.length; i++) {
      var nodes = els[i].childNodes;
      for (j = 0; j < nodes.length; j++) {
        var n = nodes[j];
        if (n.nodeType === 3 && n.nodeValue && n.nodeValue.indexOf(DEFAULT_NAME) !== -1) {
          n.nodeValue = n.nodeValue.split(DEFAULT_NAME).join(BRAND_NAME);
        }
      }
    }
    var imgs = root.querySelectorAll('img[src="/logo.png"], img[src$="/logo.png"]');
    for (i = 0; i < imgs.length; i++) {
      if (imgs[i].getAttribute('src') !== LOGO_MARK) imgs[i].src = LOGO_MARK;
    }
    var docLinks = root.querySelectorAll('a[href*="docs.newapi.pro"]');
    for (i = 0; i < docLinks.length; i++) {
      if (docLinks[i].getAttribute('href') !== '/docs') {
        docLinks[i].setAttribute('href', '/docs');
        docLinks[i].setAttribute('target', '_self');
        docLinks[i].removeAttribute('rel');
      }
    }
  }
  function observeRoot() {
    var root = D.getElementById('root');
    if (!root) {
      W.setTimeout(function () {
        guard('observeRoot.retry', observeRoot);
      }, 50); // SPA 挂载点未就绪,稍后重试
      return;
    }
    var scheduled = false;
    var mo = new MutationObserver(function () {
      if (scheduled) return; // 100ms 节流
      scheduled = true;
      W.setTimeout(function () {
        scheduled = false;
        guard('root.syncRoute', function () {
          syncRoute(false); // pathname 未变时函数内早退,不做任何查询
        });
        guard('root.rebrand', rebrandDom);
      }, 100);
    });
    mo.observe(root, { childList: true, subtree: true });
    rebrandDom();
  }
  function createAura() {
    if (D.getElementById('un-aura')) return;
    var aura = D.createElement('div');
    aura.id = 'un-aura';
    aura.setAttribute('aria-hidden', 'true');
    aura.appendChild(D.createElement('span')); // .un-aura-halo(CSS)
    aura.appendChild(D.createElement('span')); // .un-aura-grain(CSS)
    D.body.insertBefore(aura, D.body.firstChild);
  }
  function boot() {
    guard('stripThemeAxes', stripThemeAxes);
    guard('aura.create', createAura);
    guard('stars.create', function () {
      api.stars = createStars();
    });
    guard('route.init', function () {
      patchHistory();
      syncRoute(true);
    });
    guard('brand.head', observeHead);
    guard('brand.root', observeRoot);
  }
  guard('forceDark', forceDark); // 越早越好,不等 body
  if (D.body) {
    boot();
  } else {
    D.addEventListener('DOMContentLoaded', function () {
      guard('boot', boot);
    });
  }
  api.syncRoute = function () {
    guard('api.syncRoute', function () {
      syncRoute(true);
    });
  };
  api.rebrand = function () {
    guard('api.rebrand', rebrandDom);
  };
  W.__unsigned = api;
})();
  } catch (e) { __unFail('00-runtime', e); }

  /* ---- module: 10-auth-edu.js ---- */
  try {
(function () {
  'use strict';
  var W = window;
  var D = document;
  if (W.__unsignedEdu) return; // 防重复注入
  try {
  var api = { version: '1.0.0', errors: [] };
  function guard(name, fn) {
    try {
      return fn();
    } catch (e) {
      try {
        api.errors.push(name + ': ' + (e && e.message ? e.message : String(e)));
      } catch (_) { /* noop */ }
    }
  }
  var EDU_RE = /\.edu(\.cn)?$/i;
  function isEduValue(v) {
    if (!v) return false;
    v = String(v).trim();
    var at = v.lastIndexOf('@');
    if (at <= 0 || at === v.length - 1) return false;
    return EDU_RE.test(v.slice(at + 1));
  }
  function buildBadge() {
    var wrap = D.createElement('span');
    wrap.className = 'un-edu';
    wrap.setAttribute('data-un-edu', '1');
    wrap.setAttribute('role', 'status');
    wrap.setAttribute('aria-live', 'polite');
    var badge = D.createElement('span');
    badge.className = 'un-edu-badge';
    var en = D.createElement('span');
    en.className = 'un-edu-badge-en';
    en.textContent = 'EDU';
    badge.appendChild(en);
    badge.appendChild(D.createTextNode('校园身份'));
    var note = D.createElement('span');
    note.className = 'un-edu-note';
    note.textContent = '校园邮箱注册，享学生权益';
    wrap.appendChild(badge);
    wrap.appendChild(note);
    return wrap;
  }
  function evaluateInput(input) {
    if (!input || !input.isConnected) return;
    var host =
      (input.closest && input.closest('[data-slot="form-item"]')) ||
      input.parentElement;
    if (!host) return;
    var existing = host.querySelector('[data-un-edu]');
    if (isEduValue(input.value)) {
      if (!existing) host.appendChild(buildBadge());
    } else if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }
  }
  var bound = new WeakSet();
  function bindEmailInput(input) {
    if (!input || bound.has(input)) return;
    bound.add(input);
    var timer = 0;
    var handler = function () {
      if (timer) W.clearTimeout(timer);
      timer = W.setTimeout(function () {
        timer = 0;
        guard('edu.evaluate', function () {
          evaluateInput(input);
        });
      }, 300);
    };
    input.addEventListener('input', handler, { passive: true });
    input.addEventListener('change', handler, { passive: true });
    guard('edu.initialEval', function () {
      evaluateInput(input);
    });
  }
  function scanForEmailInputs(node) {
    if (!node || node.nodeType !== 1) return;
    if (node.matches && node.matches('input[type="email"]')) {
      bindEmailInput(node);
    }
    if (node.querySelectorAll) {
      var list = node.querySelectorAll('input[type="email"]');
      for (var i = 0; i < list.length; i++) bindEmailInput(list[i]);
    }
  }
  var HINT_ATTR = 'data-un-edu-hint';
  function ensureSignupHint() {
    var existing = D.querySelector('[' + HINT_ATTR + ']');
    if (W.location.pathname !== '/sign-up') {
      if (existing && existing.parentNode) {
        existing.parentNode.removeChild(existing);
      }
      return;
    }
    if (existing && existing.isConnected) return; // 已就位
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }
    var root = D.getElementById('root');
    if (!root) return;
    var form = null;
    var forms = root.querySelectorAll('form');
    for (var i = 0; i < forms.length; i++) {
      if (forms[i].querySelector('input[name="username"]')) {
        form = forms[i];
        break;
      }
    }
    if (!form) return; // React 尚未渲染完,#root observer 稍后重试
    var p = D.createElement('p');
    p.setAttribute(HINT_ATTR, '1');
    p.className = 'un-edu-hint';
    p.textContent = '推荐使用校园邮箱注册';
    form.appendChild(p);
  }
  var hintScheduled = false;
  function scheduleHint() {
    if (hintScheduled) return;
    hintScheduled = true;
    W.setTimeout(function () {
      hintScheduled = false;
      guard('edu.hint', ensureSignupHint);
    }, 100);
  }
  function observeBodyRoute() {
    if (!D.body) return;
    var mo = new MutationObserver(function () {
      scheduleHint();
    });
    mo.observe(D.body, {
      attributes: true,
      attributeFilter: ['data-un-route']
    });
  }
  function observeRoot() {
    var root = D.getElementById('root');
    if (!root) {
      W.setTimeout(function () {
        guard('edu.observeRoot.retry', observeRoot);
      }, 50); // SPA 挂载点未就绪,稍后重试
      return;
    }
    var mo = new MutationObserver(function (records) {
      for (var i = 0; i < records.length; i++) {
        var added = records[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          guard('edu.scan', function () {
            scanForEmailInputs(added[j]);
          });
        }
      }
      if (W.location.pathname === '/sign-up') scheduleHint(); // 早退纪律
    });
    mo.observe(root, { childList: true, subtree: true });
    guard('edu.initialScan', function () {
      scanForEmailInputs(root);
    });
    scheduleHint();
  }
  function boot() {
    guard('edu.bodyRoute', observeBodyRoute);
    guard('edu.root', observeRoot);
  }
  if (D.body) {
    boot();
  } else {
    D.addEventListener('DOMContentLoaded', function () {
      guard('edu.boot', boot);
    });
  }
  W.__unsignedEdu = api;
  } catch (e) {
  }
})();
  } catch (e) { __unFail('10-auth-edu', e); }

  /* ---- module: 20-wallet-handoff.js ---- */
  try {
(function () {
  'use strict';
  var W = window;
  var D = document;
  if (W.__unsignedWalletHandoff) return; // 防重复注入
  var api = { version: '1.0.0', active: false, errors: [] };
  W.__unsignedWalletHandoff = api;
  function guard(name, fn) {
    try {
      return fn();
    } catch (e) {
      try {
        api.errors.push(name + ': ' + (e && e.message ? e.message : String(e)));
      } catch (_) { /* noop */ }
    }
  }
  var ROUTE_ATTR = 'data-un-route';
  var WALLET_TAG = 'topup'; // PAGE-MAP 口径: 钱包=topup
  var THROTTLE_MS = 200;
  var SHOW_MS = 3500; // 展示 3.5s 后自动淡出
  var FADE_MS = 320; // 与 CSS 300ms 过渡对齐(+20ms 余量)
  var FIND_INTERVAL_MS = 400; // 路由级异步 chunk/骨架屏期间轮询找容器
  var FIND_MAX_TRIES = 75; // ~30s 后放弃(静默)
  var active = false; // 当前处于钱包路由
  var container = null; // 统计条 div.grid.grid-cols-3.divide-x
  var mo = null; // 容器 observer
  var findTimer = 0;
  var findTries = 0;
  var throttled = false;
  var lastText = null; // 余额文本基线
  var lastVal = null; // 余额数值基线
  var bar = null; // 交接条单例
  var fadeTimer = 0;
  var removeTimer = 0;
  function parseAmount(text) {
    if (text == null) return null;
    var t = String(text).replace(/[\s ,，]/g, '');
    var m = t.match(/-?\d+(?:\.\d+)?/);
    if (!m) return null;
    var v = parseFloat(m[0]);
    if (!isFinite(v)) return null;
    var suf = t.slice(m.index + m[0].length).charAt(0).toUpperCase();
    if (suf === 'K') v *= 1e3;
    else if (suf === 'M') v *= 1e6;
    else if (suf === 'B') v *= 1e9;
    return v;
  }
  function trimNum(v, dec) {
    var s = v.toFixed(dec);
    if (s.indexOf('.') !== -1) {
      s = s.replace(/0+$/, '');
      s = s.replace(/\.$/, '');
    }
    return s;
  }
  function fmtDelta(v) {
    var abs = Math.abs(v);
    if (abs >= 1e9) return trimNum(v / 1e9, 1) + 'B';
    if (abs >= 1e6) return trimNum(v / 1e6, 1) + 'M';
    if (abs >= 1e4) return trimNum(v / 1e3, 1) + 'K';
    return trimNum(v, 2);
  }
  function currencySymbol(text) {
    var m = String(text).match(/^([^0-9+\-.\sA-Za-z])\s*\d/);
    return m ? m[1] : '';
  }
  function getContainer() {
    var scope =
      D.querySelector('main[data-slot="sidebar-inset"]') ||
      D.getElementById('root') ||
      D;
    return scope.querySelector('.grid.grid-cols-3.divide-x');
  }
  function readBalanceText() {
    if (!container || !container.children || !container.children[0]) {
      return null;
    }
    var el = container.children[0].querySelector('.font-mono.tabular-nums');
    if (!el) return null;
    var t = el.textContent;
    if (t == null) return null;
    t = t.replace(/^\s+|\s+$/g, '');
    return t === '' ? null : t;
  }
  function mkSpan(cls, text) {
    var s = D.createElement('span');
    s.className = cls;
    s.textContent = text; // 仅 textContent,永不 innerHTML
    return s;
  }
  function clearBarTimers() {
    if (fadeTimer) {
      W.clearTimeout(fadeTimer);
      fadeTimer = 0;
    }
    if (removeTimer) {
      W.clearTimeout(removeTimer);
      removeTimer = 0;
    }
  }
  function removeBar() {
    clearBarTimers();
    if (bar && bar.parentNode) bar.parentNode.removeChild(bar);
    bar = null;
  }
  function showBar(oldText, newText, delta) {
    var cell = container && container.children && container.children[0];
    if (!cell) return;
    var sym = currencySymbol(newText);
    var deltaText = '(+' + sym + fmtDelta(delta) + ')';
    if (bar && bar.isConnected) {
      var spans = { 'un-old': oldText, 'un-new': newText, 'un-delta': deltaText };
      for (var k in spans) {
        if (Object.prototype.hasOwnProperty.call(spans, k)) {
          var el = bar.querySelector('.' + k);
          if (el) el.textContent = spans[k];
        }
      }
      bar.classList.add('un-in');
    } else {
      var stale = cell.querySelectorAll('[data-un-handoff]');
      for (var i = 0; i < stale.length; i++) {
        if (stale[i].parentNode) stale[i].parentNode.removeChild(stale[i]);
      }
      bar = D.createElement('div');
      bar.className = 'un-balance-handoff';
      bar.setAttribute('data-un-handoff', '1');
      bar.setAttribute('role', 'status');
      bar.setAttribute('aria-live', 'polite');
      bar.appendChild(mkSpan('un-old', oldText));
      bar.appendChild(mkSpan('un-arrow', '→'));
      bar.appendChild(mkSpan('un-new', newText));
      bar.appendChild(mkSpan('un-delta', deltaText));
      cell.appendChild(bar);
      W.requestAnimationFrame(function () {
        W.requestAnimationFrame(function () {
          guard('bar.enter', function () {
            if (bar) bar.classList.add('un-in');
          });
        });
      });
    }
    clearBarTimers();
    fadeTimer = W.setTimeout(function () {
      guard('bar.fade', function () {
        if (bar) bar.classList.remove('un-in');
      });
    }, SHOW_MS);
    removeTimer = W.setTimeout(function () {
      guard('bar.remove', removeBar);
    }, SHOW_MS + FADE_MS);
  }
  function check() {
    if (!active) return;
    if (container && !container.isConnected) {
      teardownObserver();
      container = null;
      startFinding();
      return;
    }
    var text = readBalanceText();
    if (text == null || text === lastText) return; // 含交接条自身插入触发的空转
    var v = parseAmount(text);
    if (v == null) return; // 解析失败: 静默,保留基线
    var prevText = lastText;
    var prevVal = lastVal;
    lastText = text;
    lastVal = v;
    if (prevVal == null) return; // 首读仅建基线(骨架→数值不弹条)
    var delta = v - prevVal;
    if (!(delta > 0)) return; // 仅正增量(兑换/转入到账);扣费下降只重建基线
    showBar(prevText, text, delta);
  }
  function teardownObserver() {
    if (mo) {
      mo.disconnect();
      mo = null;
    }
  }
  function attachObserver() {
    teardownObserver();
    mo = new MutationObserver(function () {
      if (throttled) return; // 200ms 节流
      throttled = true;
      W.setTimeout(function () {
        throttled = false;
        guard('check', check);
      }, THROTTLE_MS);
    });
    mo.observe(container, {
      childList: true,
      subtree: true,
      characterData: true
    });
  }
  function stopFinding() {
    if (findTimer) {
      W.clearInterval(findTimer);
      findTimer = 0;
    }
  }
  function tryFind() {
    if (!active) {
      stopFinding();
      return;
    }
    var c = getContainer();
    if (c) {
      stopFinding();
      container = c;
      lastText = null;
      lastVal = null;
      attachObserver();
      guard('baseline', check); // 立即读一次建基线
      return;
    }
    findTries++;
    if (findTries >= FIND_MAX_TRIES) stopFinding(); // 放弃,静默
  }
  function startFinding() {
    stopFinding();
    findTries = 0;
    guard('find.first', tryFind);
    if (!container && active) {
      findTimer = W.setInterval(function () {
        guard('find.tick', tryFind);
      }, FIND_INTERVAL_MS);
    }
  }
  function enterWallet() {
    if (active) return;
    active = true;
    api.active = true;
    startFinding();
  }
  function leaveWallet() {
    if (!active) return;
    active = false;
    api.active = false;
    stopFinding();
    teardownObserver();
    container = null;
    lastText = null;
    lastVal = null;
    removeBar();
  }
  function currentTag() {
    var b = D.body;
    if (!b) return null;
    var t = b.getAttribute(ROUTE_ATTR);
    if (t) return t;
    var p = W.location.pathname;
    if (
      p === '/wallet' ||
      p.indexOf('/wallet/') === 0 ||
      p === '/console/topup' ||
      p.indexOf('/console/topup/') === 0
    ) {
      return WALLET_TAG;
    }
    return 'other';
  }
  function evalRoute() {
    if (currentTag() === WALLET_TAG) enterWallet();
    else leaveWallet();
  }
  function watchRoute() {
    var b = D.body;
    if (!b) return;
    new MutationObserver(function () {
      guard('route.attr', evalRoute);
    }).observe(b, { attributes: true, attributeFilter: [ROUTE_ATTR] });
    evalRoute();
    if (!b.hasAttribute(ROUTE_ATTR)) {
      W.setInterval(function () {
        guard('route.poll', function () {
          if (!D.body || D.body.hasAttribute(ROUTE_ATTR)) return;
          evalRoute();
        });
      }, 2000);
    }
  }
  if (D.body) {
    guard('watchRoute', watchRoute);
  } else {
    D.addEventListener('DOMContentLoaded', function () {
      guard('watchRoute.late', watchRoute);
    });
  }
})();
  } catch (e) { __unFail('20-wallet-handoff', e); }

  /* ---- module: 60-motion.js ---- */
  try {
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
    try {
      if (!docEl.classList.contains('un-motion')) docEl.classList.add('un-motion');
    } catch (e) { /* noop */ }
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
      on(D, 'mouseleave', function () { clearCard(); clearCta(); });
      on(W, 'blur', function () { clearCard(); clearCta(); });
    }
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
    function startWatched(el) {
      var t0 = el.textContent;
      var spec0 = parseNum(t0);
      if (!spec0) return;
      W.requestAnimationFrame(function () {
        if (el.textContent !== t0) {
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
        if (!spec || spec.num === 0) {
          try { el.setAttribute('data-un-count', 'native'); } catch (e) { /* noop */ }
          continue;
        }
        try { el.setAttribute('data-un-count', 'watch'); } catch (e) { continue; }
        ensureCountObs();
        if (countObs) countObs.observe(el);
        else { el.setAttribute('data-un-count', 'native'); }
      }
    }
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
        if (s.querySelector('[class*="sticky"], [class*="fixed"]')) continue;
        try {
          s.classList.add('un-reveal');
          revealObs.observe(s);
        } catch (e) { /* noop */ }
      }
    }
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
  } catch (e) { __unFail('60-motion', e); }
  } catch (e) {
    __unFail('shell', e);
  }
})();
