/* =====================================================================
   unsigned 中转站 · 10-auth-edu.js —— EDU 校园身份增强(纯展示层)
   ---------------------------------------------------------------------
   职责:
   a) 全站被动监听 input[type=email](DESIGN-SPEC §5.2): 值的 @ 后域名以
      .edu / .edu.cn 结尾(大小写不敏感)→ 在该 input 的 form-item 末尾插入
      银色「EDU 校园身份」徽章 + 微文案「校园邮箱注册，享学生权益」;
      不再命中 → 移除。当前线上 email_verification=false ⇒ 注册页无邮箱框,
      模块静默待命;profile 绑邮箱 dialog / 忘记密码页天然生效。
   b) /sign-up 表单末尾插入低调一行「推荐使用校园邮箱注册」(幂等)。
   纪律(硬性):
   - IIFE + 分区 try/catch;零外部请求;不碰 fetch/XHR;严禁二次 patch history
     (路由变化统一经 body[data-un-route] 属性观察 + #root observer 兜底);
   - 只读 input.value,绝不写值、绝不 preventDefault/stopPropagation、
     不阻断任何事件(listener 全部 passive);
   - 无 document 级 subtree observer: 仅 #root(childList+subtree,只消费
     addedNodes,不做全量扫描)与 body(attributeFilter 单属性)两个最小作用域;
   - 防重: 徽章容器带 data-un-edu、提示行带 data-un-edu-hint,插入前查重;
     input 绑定用 WeakSet 防重复挂 listener。
   选择器事实(PAGE-MAP §2.2/DESIGN-SPEC §5.2 已核实): 邮箱框 = 全站
   input[type=email](sign-up-form.tsx:296 / email-bind-dialog.tsx:167 /
   forgot-password-form.tsx / reset-password-confirm 等);字段容器 =
   [data-slot=form-item];注册/登录表单判别 = input[name=username]。
   样式在 10-auth.css §8(.un-edu / .un-edu-badge / .un-edu-note / .un-edu-hint)。
   ===================================================================== */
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

  /* ==================================================================
     a) EDU 判定 —— 取 @ 后域名,/\.edu(\.cn)?$/i
     (任务口径「值以 .edu/.edu.cn 结尾」+ DESIGN-SPEC 的域名解析口径:
     必须含 @ 且域名以 .edu 或 .edu.cn 结尾,避免把裸 "foo.edu" 用户名误判)
     ================================================================== */
  var EDU_RE = /\.edu(\.cn)?$/i;

  function isEduValue(v) {
    if (!v) return false;
    v = String(v).trim();
    var at = v.lastIndexOf('@');
    if (at <= 0 || at === v.length - 1) return false;
    return EDU_RE.test(v.slice(at + 1));
  }

  /* ==================================================================
     徽章 DOM(纯插入;role=status + aria-live=polite 供读屏播报)
     结构: span.un-edu[data-un-edu]
             > span.un-edu-badge > span.un-edu-badge-en("EDU") + "校园身份"
             > span.un-edu-note("校园邮箱注册，享学生权益")
     ================================================================== */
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

  /* ==================================================================
     input 绑定: input/change 事件(passive 只读)+ 300ms 防抖;
     绑定时立即评估一次(覆盖自动填充/回填);WeakSet 防重复绑定。
     input 被 React 卸载时,徽章随 form-item 子树一起消失,无需收尾。
     ================================================================== */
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

  /* ==================================================================
     b) 注册页提示行: /sign-up 时在注册表单(含 input[name=username] 的
     form)末尾 append 一行 p.un-edu-hint;离开 /sign-up 且节点仍连接时移除
     (React 整树卸载通常已带走它,这里是兜底)。幂等: data-un-edu-hint 查重。
     追加的 <p> 非表单控件,不含 name,不影响提交序列化与任何表单行为。
     ================================================================== */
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

  /* ==================================================================
     观察装配
     - body[data-un-route] 属性观察: 00-runtime.js 每次导航都会 setAttribute
       (即使值同为 'auth' 也产生 mutation record)→ 触发提示行 ensure;
     - #root observer(childList+subtree): 只遍历 addedNodes 找 email input;
       提示行 ensure 先做 pathname 早退再 100ms 节流,不做无关全量扫描;
     - 自插节点(徽章/提示行)触发的回调中不含 email input 且 ensure 幂等
       早退 ⇒ 无循环。
     ================================================================== */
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
    // 启动时对已渲染内容做一次有界初扫(仅 #root 内 email input)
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
    // defer 脚本理论上必有 body;极端兜底
    D.addEventListener('DOMContentLoaded', function () {
      guard('edu.boot', boot);
    });
  }

  W.__unsignedEdu = api;
  } catch (e) {
    /* 顶层兜底(如 WeakSet/MutationObserver 缺失的史前浏览器): 模块整体静默失活,
       不抛错、不影响宿主应用;展示层增强缺席是可接受降级 */
  }
})();
