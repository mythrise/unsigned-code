/* =====================================================================
   unsigned 中转站 · 20-wallet-handoff.js —— 余额交接展示(纯展示层)
   ---------------------------------------------------------------------
   职责: 在 /wallet(body[data-un-route="topup"])观察余额数字
   (PAGE-MAP §6: div.grid.grid-cols-3.divide-x 第一格 .font-mono.tabular-nums),
   数值正增长时在余额下方插入 "旧值 → 新值 (+delta)" 银色交接条,
   3.5s 后 300ms 淡出移除(样式在 20-wallet.css §6)。
   纪律:
   - IIFE + 分区 try/catch;零请求;不碰 fetch/XHR;不写任何表单值;
   - 只读 DOM 文本;解析失败/元素缺失一律静默;
   - 不二次 patch history(00-runtime.js 已 patch)——路由信号只订阅
     body[data-un-route] 属性变化(构建者备注指定的两种方式之一);
   - MutationObserver 最小作用域: body 仅 attributes(单属性过滤)、
     统计条容器小子树(3 格);回调 200ms 节流;离开路由全部 disconnect;
   - data-un-handoff 防重(单例条 + 插入前清扫遗留节点)。
   数据形态: 余额文本由 formatQuota → formatCurrencyFromUSD 产出,可能是
   "$1.23" / "¥8.60" / "500,000" / "1.2M"(tokens 缩写)——解析器兼容
   货币符号前缀、千分位、K/M/B 后缀;不可解析 → 保留基线并静默。
   ===================================================================== */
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

  /* ================= 解析与格式化(只读,失败返回 null) ================= */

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
    // K 阈值 1e4: 与 M/B 一致地从万位起缩写,避免 [1e4,1e5) 裸数字
    // 与 ≥1e5 'K' 混排的不一致(审查建议采纳)
    if (abs >= 1e4) return trimNum(v / 1e3, 1) + 'K';
    return trimNum(v, 2);
  }

  // 从新值文本提取货币符号前缀(如 $ ¥ €;字母开头不算)
  function currencySymbol(text) {
    var m = String(text).match(/^([^0-9+\-.\sA-Za-z])\s*\d/);
    return m ? m[1] : '';
  }

  /* ======================= DOM 定位(只读) ======================= */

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
    // 值节点在骨架屏/加载切换时会被 React 重建 → 每次都现查,不缓存
    var el = container.children[0].querySelector('.font-mono.tabular-nums');
    if (!el) return null;
    var t = el.textContent;
    if (t == null) return null;
    t = t.replace(/^\s+|\s+$/g, '');
    return t === '' ? null : t;
  }

  /* ======================= 交接条(展示层) ======================= */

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
      // 单例更新: 3.5s 内二次到账只刷新内容与计时,不叠条
      var spans = { 'un-old': oldText, 'un-new': newText, 'un-delta': deltaText };
      for (var k in spans) {
        if (Object.prototype.hasOwnProperty.call(spans, k)) {
          var el = bar.querySelector('.' + k);
          if (el) el.textContent = spans[k];
        }
      }
      bar.classList.add('un-in');
    } else {
      // data-un-handoff 防重: 清扫任何遗留节点后再建单例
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
      // 双 rAF: 初始态先绘制一帧,300ms 进场过渡才生效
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

  /* ======================= 数值变化检测 ======================= */

  function check() {
    if (!active) return;
    if (container && !container.isConnected) {
      // React 整体重挂(极少见): 重新寻址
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

  /* ======================= observer 装卸 ======================= */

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
    // 统计条是 3 格小子树,characterData+childList 覆盖 React 文本更新与
    // 骨架屏↔数值的节点替换;绝不观察整页(Observer 纪律)。
    // 备案: 比 DESIGN-SPEC §5.3 字面("首格数值节点子树")略宽——观察整个
    // 3 格容器,换取 React 重建值节点时不丢观察目标;仍属最小作用域
    // (200ms 节流 + 离开路由/容器脱挂即 disconnect),审查已认可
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

  /* ======================= 路由进出 ======================= */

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
    // 00-runtime 未就绪/缺席的兜底: 仅按 pathname 判定(不 patch history)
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
    // 构建者备注指定的订阅方式: 监听 body[data-un-route] 属性变化
    new MutationObserver(function () {
      guard('route.attr', evalRoute);
    }).observe(b, { attributes: true, attributeFilter: [ROUTE_ATTR] });
    evalRoute();
    // runtime 缺席兜底: 仅当 body 尚无 data-un-route 时低频轮询 pathname;
    // runtime 一旦落属性即恒早退,零成本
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
    // defer 脚本理论上必有 body;极端兜底
    D.addEventListener('DOMContentLoaded', function () {
      guard('watchRoute.late', watchRoute);
    });
  }
})();
