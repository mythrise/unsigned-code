/* =====================================================================
   unsigned 中转站 · 00-runtime.js —— 运行时骨架
   ---------------------------------------------------------------------
   职责: a) 强制深色唯一  b) 路由标记(html 类 + body data-un-route)
        c) 星光 canvas(仅认证族路由)  d) 品牌重写(title/favicon/文本/logo)
        e) window.__unsigned 调试出口
   纪律: IIFE + 分区 try/catch;零外部请求;不碰 fetch/XHR;不改表单行为/值;
        无 document 级 subtree observer(#root 与 <head> 为最小授权作用域);
        #root observer 回调 100ms 节流 + pathname 早退。
   事实依据: build/PAGE-MAP.md(§3 主题机制/§4 品牌渲染点/§8 路由表)、
            build/DESIGN-SPEC.md(§0.3/§0.4/§3 星光规格)。
   ===================================================================== */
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

  /* ==================================================================
     a) 强制深色唯一
     - cookie 'vite-ui-theme'(theme-provider.tsx 持久化键,是 cookie 而非
       localStorage —— PAGE-MAP §3 已核实)预置 dark,让 React 初始 state 即 dark;
     - 立即 add('dark'),覆盖首帧;
     - MutationObserver 盯 html[class]: theme-provider 的 effect 会先
       remove('light','dark') 再 add,存在 .dark 瞬时缺失窗口 → 兜底加回。
       回调幂等(先查再写),避免自触发递归。
     ================================================================== */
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
    // meta theme-color 钉在 unblack(ThemeSwitch 会写 #020817,head 观察兜底)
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

  /* ==================================================================
     a2) 主题轴属性剥离(与覆盖 CSS body 层 !important 构成双主机制)
     theme-customization-provider 按 cookie 在水合后往 <body> 回写
     data-theme-preset/-radius/-scale/-font → 过期其 cookie + 持续剥离属性,
     preset 块/语义桥/轴规则从根上不匹配。
     ================================================================== */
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
    // 幂等: 只在属性存在时移除,removeAttribute 之外不产生新变更 → 无递归
    new MutationObserver(strip).observe(body, {
      attributes: true,
      attributeFilter: AXIS_ATTRS
    });
    body.setAttribute('data-unsigned', '1');
  }

  /* ==================================================================
     b) 路由标记
     body[data-un-route] = auth|console|topup|subs|pricing|other(单值);
     html 类 = un-route-auth / un-route-console / un-route-wallet /
               un-route-subs / un-route-pricing(可叠加,wallet/subs 同时
               带 console,方便页面级 CSS 复用控制台通用规则)。
     触发: monkey-patch history.pushState/replaceState + popstate +
           #root MutationObserver 兜底(pathname 未变即早退)。
     ================================================================== */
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
    // 公开首页与营销页 → home(招牌光环在此展示,区别于 console 数据页)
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
      // 幂等写入(html[class] 上还有 dark 守护 observer,避免无谓触发)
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

  /* ==================================================================
     c) 星光 canvas(DESIGN-SPEC §3 规格)
     密度 floor(w*h/10000) 上限 280;r 0.5-1.5px;baseAlpha 0.08+0.27*rand²
     (6% bright 星上限 0.5);周期 4-9s 相位随机;
     alpha(t)=base*(0.6+0.4*sin(2πt/T+φ));rAF 节流 15fps;
     reduced-motion 静态一帧;隐藏页暂停;resize 200ms 防抖重建;DPR≤2。
     仅认证族路由显示(updateStars 由 syncRoute 驱动)。
     ================================================================== */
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

  /* ==================================================================
     d) 品牌重写
     - <title>/meta[name=title]: main.tsx initSystemBranding 先用 localStorage
       缓存写一次,/api/status 返回后二次改写 → 必须持续观察 <head>(最小授权
       作用域,非 document 级),幂等改写防循环。
     - favicon: applyFaviconToDom 会移除全部 link[rel~=icon] 再插 /logo.png
       → head 观察中持续纠正为 /theme/logo-mark.png。
     - 页内文本/logo: 白名单选择器(h1 / a[href='/'] 内 span —— SystemBrand
       与 AuthLayout 的站名渲染位),只替换含 "New API" 的文本节点;
       绝不触碰 input/textarea 值(白名单内不存在表单元素)。
       挂 #root MutationObserver(childList+subtree),100ms 节流,与
       syncRoute 兜底共用一个 observer。
     ================================================================== */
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
    // <head> 是有界小子树(几十节点),subtree 仅覆盖 title 文本变化;
    // 全部改写幂等(先查再写),稳态零额外 mutation
    mo.observe(D.head, { childList: true, subtree: true, characterData: true });
  }

  // 页内品牌位白名单(PAGE-MAP §4): AuthLayout h1 / 顶栏与侧栏 SystemBrand span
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
    // 默认 logo img → 品牌环(展示层 src 替换;Caddy 覆盖 /logo.png 为兜底)
    var imgs = root.querySelectorAll('img[src="/logo.png"], img[src$="/logo.png"]');
    for (i = 0; i < imgs.length; i++) {
      if (imgs[i].getAttribute('src') !== LOGO_MARK) imgs[i].src = LOGO_MARK;
    }
    // "Docs" 导航/页脚链接: 默认指向 docs.newapi.pro(新开标签) → 改指我们自建的
    // 动态技术文档页 /docs(同标签打开)。只改 href/target,不动文本与结构。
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

  /* ==================================================================
     启动序列
     ================================================================== */
  /* ==================================================================
     招牌日食光环层(#un-aura)
     - 纯装饰 fixed 层,始终在 DOM;显隐/定位完全由 CSS 按 html 路由类控制
       (50-premium.css),运行时不做任何 toggle 逻辑 → 零副作用。
     - 置于 body 首子节点、pointer-events:none、aria-hidden,不干扰任何交互。
     - 内嵌两层 span 便于 CSS 分别做"光环 halo"与"极慢呼吸/位移",
       reduced-motion 由 CSS @media 静止。
     ================================================================== */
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
    // defer 脚本理论上必有 body;极端兜底
    D.addEventListener('DOMContentLoaded', function () {
      guard('boot', boot);
    });
  }

  /* e) 调试出口 */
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
