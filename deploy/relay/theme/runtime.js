/* Lightweight host runtime for the unassigned relay theme. */
(function () {
  'use strict';

  var W = window;
  var D = document;
  if (W.__unsigned) return;

  var routeClasses = [
    'un-route-auth',
    'un-route-console',
    'un-route-wallet',
    'un-route-subs',
    'un-route-pricing',
    'un-route-home'
  ];
  var api = { version: '1.3.1', route: null, errors: [] };
  W.__unsigned = api;

  function startsWithRoute(path, base) {
    return path === base || path.indexOf(base + '/') === 0;
  }

  function matches(path, routes) {
    for (var i = 0; i < routes.length; i++) {
      if (startsWithRoute(path, routes[i])) return true;
    }
    return false;
  }

  function classify(path) {
    if (matches(path, [
      '/sign-in', '/sign-up', '/register', '/forgot-password',
      '/otp', '/reset', '/user/reset', '/oauth'
    ])) return { tag: 'auth', classes: ['un-route-auth'] };
    if (startsWithRoute(path, '/wallet') || startsWithRoute(path, '/console/topup')) {
      return { tag: 'topup', classes: ['un-route-console', 'un-route-wallet'] };
    }
    if (startsWithRoute(path, '/subscriptions') || startsWithRoute(path, '/redemption-codes')) {
      return { tag: 'subs', classes: ['un-route-console', 'un-route-subs'] };
    }
    if (startsWithRoute(path, '/pricing')) {
      return { tag: 'pricing', classes: ['un-route-pricing'] };
    }
    if (matches(path, [
      '/dashboard', '/keys', '/profile', '/usage-logs', '/models',
      '/playground', '/chat', '/chat2link', '/channels', '/users',
      '/system-settings', '/system-info', '/console'
    ])) return { tag: 'console', classes: ['un-route-console'] };
    if (path === '/' || startsWithRoute(path, '/about') || startsWithRoute(path, '/rankings')) {
      return { tag: 'home', classes: ['un-route-home'] };
    }
    return { tag: 'other', classes: [] };
  }

  function syncRoute() {
    try {
      var result = classify(W.location.pathname);
      api.route = { path: W.location.pathname, tag: result.tag, classes: result.classes };
      if (D.body && D.body.getAttribute('data-un-route') !== result.tag) {
        D.body.setAttribute('data-un-route', result.tag);
      }
      var html = D.documentElement;
      if (!html.classList.contains('dark')) html.classList.add('dark');
      for (var i = 0; i < routeClasses.length; i++) {
        html.classList.toggle(routeClasses[i], result.classes.indexOf(routeClasses[i]) !== -1);
      }
    } catch (error) {
      api.errors.push(error && error.message ? error.message : String(error));
    }
  }

  function patchHistory() {
    ['pushState', 'replaceState'].forEach(function (method) {
      var original = W.history[method];
      if (typeof original !== 'function') return;
      W.history[method] = function () {
        var value = original.apply(this, arguments);
        W.setTimeout(syncRoute, 0);
        return value;
      };
    });
    W.addEventListener('popstate', syncRoute);
  }

  function rewriteDocsLinks(root) {
    try {
      var scope = root && root.querySelectorAll ? root : D;
      var links = scope.querySelectorAll('a[href*="docs.newapi.pro"]');
      for (var i = 0; i < links.length; i++) {
        links[i].setAttribute('href', '/docs');
        links[i].removeAttribute('target');
        links[i].removeAttribute('rel');
      }
    } catch (error) {
      api.errors.push(error && error.message ? error.message : String(error));
    }
  }

  var homeCopy = {
    'Home': '首页',
    '主页': '首页',
    'Console': '控制台',
    'Model Square': '模型广场',
    'Docs': '文档',
    'Sign in': '登录',
    'Sign up': '注册',
    'AI Application Infrastructure Foundation': 'unassigned · AI 能力中转站',
    '人工智能应用基座': 'unassigned · AI 能力中转站',
    'Access a vast selection of models via a standard, unified API protocol. Power AI applications, manage digital assets, and connect the Future.': '面向学生、研究者与开发者，聚合主流模型，提供稳定、透明、低门槛的统一 API 服务。',
    '通过统一、标准的接口协议接入海量模型。承载 AI 应用，高效管理数字资产，连接未来。': '面向学生、研究者与开发者，聚合主流模型，提供稳定、透明、低门槛的统一 API 服务。',
    'Get Started': '立即开始',
    'View Models': '浏览模型',
    'View Pricing': '查看模型与价格',
    '查看定价': '查看模型与价格',
    'Supports one-click configuration and perfectly adapts to NewAPI multi-protocol configuration.': '统一接口兼容主流 AI 工具，一份配置即可连接多种模型。',
    '支持一键配置，完美适配 NewAPI 多协议配置。': '统一接口兼容主流 AI 工具，一份配置即可连接多种模型。',
    '支持一键配置并完美适配 NewAPI 多协议配置': '统一接口兼容主流 AI 工具，一份配置即可连接多种模型。',
    'available models': '可用模型',
    'API providers': '模型渠道',
    'compatible API routes': '兼容协议',
    '兼容 API 路由': '兼容协议',
    'scheduling controls': '调度能力',
    '调度控制能力': '调度能力',
    'upstream services integrated': '链路可观测',
    '上游服务适配': '链路可观测',
    'model billing support': '按量计费',
    '模型计费支持': '按量计费',
    'Core Features': '我们的坚持',
    '核心功能': '我们的坚持',
    'Lightning Fast': '低延迟响应',
    '极速': '低延迟响应',
    'Optimized network architecture ensures millisecond response times': '持续优化转发链路，缩短首字等待，让每次交互更顺畅',
    '优化的网络架构，确保毫秒级响应时间': '持续优化转发链路，缩短首字等待，让每次交互更顺畅',
    'Secure & Reliable': '稳定可靠',
    '安全可靠': '稳定可靠',
    'Enterprise-grade security with comprehensive permission management': '以健康检查和故障隔离守住每一次请求的可用性',
    '企业级安全性，提供全面的权限管理': '以健康检查和故障隔离守住每一次请求的可用性',
    'Global Coverage': '多模型覆盖',
    '全球覆盖': '多模型覆盖',
    'Multi-region deployment for stable global access': '一套接口连接主流模型，按任务自由选择',
    '多区域部署，实现稳定的全球访问': '一套接口连接主流模型，按任务自由选择',
    'Developer Friendly': '开发者友好',
    'Compatible API routes for common AI application workflows': '兼容主流 API 协议，接入现有工具无需重复改造',
    '兼容常见 AI 应用工作流的 API 路由': '兼容主流 API 协议，接入现有工具无需重复改造',
    'Load Balancing': '负载均衡',
    'Rate Limiting': '流量保护',
    '速率限制': '流量保护',
    'Cost Tracking': '成本追踪',
    '成本跟踪': '成本追踪',
    'Multi-protocol Compatible': '多协议兼容',
    '兼容多协议': '多协议兼容',
    'High Performance': '稳定连接',
    '高性能': '稳定连接',
    'Support for high concurrency with automatic load balancing': '面向持续创作与开发任务，保持可预期的响应',
    '支持高并发和自动负载均衡': '面向持续创作与开发任务，保持可预期的响应',
    'Transparent Billing': '透明计费',
    'Pay-as-you-go with real-time usage monitoring': '按量使用，余额与消耗实时可查',
    '按量付费，实时监控使用情况': '按量使用，余额与消耗实时可查',
    'Team Collaboration': '低门槛使用',
    '团队协作': '低门槛使用',
    'Multi-user management with flexible permission allocation': '让学生、研究者与开发者都能用上顶级模型',
    '多用户管理，灵活分配权限': '让学生、研究者与开发者都能用上顶级模型',
    'Open Source': '真实服务',
    '开源项目': '真实服务',
    'Community driven, self-hosted, and extensible': '不夸大能力，用可验证的模型、价格与状态说话',
    '社区驱动、可自托管、易于扩展': '不夸大能力，用可验证的模型、价格与状态说话',
    'How It Works': '开始使用',
    '工作流程': '开始使用',
    'Configure': '注册账户',
    '配置': '注册账户',
    'Add your API keys, set up channels and configure access permissions': '注册并登录，进入控制台完成账户准备',
    '添加 API 密钥，设置渠道并配置访问权限': '注册并登录，进入控制台完成账户准备',
    'Connect': '创建密钥',
    '连接': '创建密钥',
    'Connect through OpenAI, Claude, Gemini, and other compatible API routes': '创建专属 API Key，复制 unassigned 接入配置',
    '通过 OpenAI、Claude、Gemini 以及其他兼容 API 路由接入': '创建专属 API Key，复制 unassigned 接入配置',
    'Monitor': '开始创作',
    '监控': '开始创作',
    'Track usage, costs and performance with real-time analytics': '选择适合的模型，在工具或项目中开始使用',
    '通过实时分析跟踪用量、成本和性能': '选择适合的模型，在工具或项目中开始使用',
    'Deploy your own gateway and start routing requests through your configured upstream services.': '注册 unassigned，选择模型并按需使用，把精力留给学习、研究与创造。',
    '部署你自己的网关，并通过已配置的上游服务开始转发请求。': '注册 unassigned，选择模型并按需使用，把精力留给学习、研究与创造。',
    'Powerful API Management Platform': '面向学习、研究与创作的 AI 模型中转服务',
    '强大的 API 管理平台': '面向学习、研究与创作的 AI 模型中转服务',
    'All rights reserved.': '保留所有权利。'
  };

  function normalizedText(element) {
    return (element.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function replaceDirectText(element, replacement) {
    var nodes = element.childNodes;
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].nodeType === 3 && nodes[i].nodeValue.trim()) {
        nodes[i].nodeValue = replacement;
        return true;
      }
    }
    return false;
  }

  function rewriteHomePage() {
    if (W.location.pathname !== '/') return;
    var root = D.getElementById('root');
    if (!root) return;

    var heading = root.querySelector('h1');
    if (heading && heading.getAttribute('data-un-brand-copy') !== 'true') {
      heading.innerHTML = '让顶级 AI 成为<br><span class="un-brand-gradient">每个人的生产力</span>';
      heading.setAttribute('data-un-brand-copy', 'true');
    }

    var hero = heading && heading.closest('section');
    var primaryAction = hero && hero.querySelector('a[href="/sign-up"], a[href="/dashboard"]');
    if (primaryAction && primaryAction.parentElement) {
      primaryAction.parentElement.classList.add('un-home-actions');
    }

    var signUpActions = root.querySelectorAll('a[href="/sign-up"]');
    for (var actionIndex = 0; actionIndex < signUpActions.length; actionIndex++) {
      replaceDirectText(signUpActions[actionIndex], '立即开始');
    }

    rewriteStats(root);

    var headings = root.querySelectorAll('h2');
    for (var i = 0; i < headings.length; i++) {
      var headingText = normalizedText(headings[i]);
      if (headingText === 'Built for developers, designed for scale' || headingText === 'Built for developers,designed for scale' || headingText === '为开发者打造，设计用于规模化') {
        headings[i].innerHTML = '稳定、透明、低门槛<br>是我们对服务的基本要求';
      } else if (headingText === 'Three steps to get started' || headingText === '三步快速上手') {
        headings[i].textContent = '三步接入 unassigned';
      } else if (headingText === 'Ready to simplifyyour AI integration?' || headingText === '准备好简化您的 AI 集成？') {
        headings[i].innerHTML = '准备好，让顶级 AI<br><span class="un-brand-gradient">真正参与你的工作？</span>';
      }
    }

    var candidates = root.querySelectorAll('a, button, h3, p, span');
    for (var j = 0; j < candidates.length; j++) {
      var textValue = normalizedText(candidates[j]);
      var replacement = homeCopy[textValue];
      if (!replacement) continue;
      if (!candidates[j].children.length) {
        candidates[j].textContent = replacement;
      } else {
        replaceDirectText(candidates[j], replacement);
      }
    }

    rewriteFooter(root);
  }

  function rewriteStats(root) {
    var labels = {
      'upstream services integrated': ['稳定', '链路可观测'],
      'model billing support': ['透明', '按量计费'],
      'compatible API routes': ['兼容', '统一 API'],
      '兼容协议': ['兼容', '统一 API'],
      'scheduling controls': ['可控', '请求调度'],
      '调度能力': ['可控', '请求调度'],
      '链路可观测': ['稳定', '链路可观测'],
      '按量计费': ['透明', '按量计费'],
      '统一 API': ['兼容', '统一 API'],
      '请求调度': ['可控', '请求调度']
    };
    var spans = root.querySelectorAll('span');
    for (var i = 0; i < spans.length; i++) {
      var label = normalizedText(spans[i]);
      var copy = labels[label];
      if (!copy) continue;
      var cell = spans[i].parentElement;
      if (!cell) continue;
      var value = cell.querySelector('span.tabular-nums');
      if (value) {
        if (normalizedText(value) !== copy[0]) value.textContent = copy[0];
        value.setAttribute('data-un-brand-stat', 'true');
      }
      if (normalizedText(spans[i]) !== copy[1]) spans[i].textContent = copy[1];
    }
  }

  function rewriteFooter(root) {
    var footer = (root || D).querySelector('footer');
    if (footer) {
      var upstreamLink = footer.querySelector('a[href*="QuantumNous/new-api"]');
      if (upstreamLink) {
        var attribution = upstreamLink.closest('div');
        if (attribution) attribution.remove();
      }
      var copyrightNodes = footer.querySelectorAll('span');
      for (var k = 0; k < copyrightNodes.length; k++) {
        var copyrightText = normalizedText(copyrightNodes[k]);
        if (copyrightText.indexOf('© 2026 unassigned') === 0 || copyrightText.indexOf('© 2026 unsigned') === 0) {
          copyrightNodes[k].textContent = 'unassigned · 让顶级 AI 成为每个人的生产力';
        }
      }
    }
  }

  function ensureCommunitySidebarLink() {
    var inners = D.querySelectorAll('[data-slot="sidebar-inner"]');
    for (var i = 0; i < inners.length; i++) {
      var inner = inners[i];
      if (inner.querySelector('[data-unassigned-community-link="true"]')) continue;

      var footer = D.createElement('div');
      footer.setAttribute('data-slot', 'sidebar-footer');
      footer.setAttribute('data-sidebar', 'footer');
      footer.setAttribute('data-unassigned-community-footer', 'true');
      footer.className = 'flex flex-col gap-2 p-2';

      var menu = D.createElement('ul');
      menu.setAttribute('data-slot', 'sidebar-menu');
      menu.setAttribute('data-sidebar', 'menu');
      menu.className = 'flex w-full min-w-0 flex-col gap-1';

      var item = D.createElement('li');
      item.setAttribute('data-slot', 'sidebar-menu-item');
      item.setAttribute('data-sidebar', 'menu-item');
      item.className = 'group/menu-item relative';

      var link = D.createElement('a');
      link.href = 'https://t.me/unassigned66';
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.setAttribute('aria-label', 'Unassigned 交流群');
      link.setAttribute('data-slot', 'sidebar-menu-button');
      link.setAttribute('data-sidebar', 'menu-button');
      link.setAttribute('data-unassigned-community-link', 'true');
      link.className = 'peer/menu-button group/menu-button flex h-8 w-full items-center gap-2 overflow-hidden rounded-md p-2 text-left text-sm text-sidebar-foreground ring-sidebar-ring outline-hidden transition-[width,height,padding] hover:bg-muted hover:text-sidebar-foreground focus-visible:ring-2 active:bg-sidebar-accent active:text-sidebar-accent-foreground group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:p-2! [&_svg]:size-4 [&_svg]:shrink-0 [&>span:last-child]:truncate';

      var icon = D.createElementNS('http://www.w3.org/2000/svg', 'svg');
      icon.setAttribute('viewBox', '0 0 24 24');
      icon.setAttribute('aria-hidden', 'true');
      icon.setAttribute('fill', 'none');
      icon.setAttribute('stroke', 'currentColor');
      icon.setAttribute('stroke-width', '2');
      icon.setAttribute('stroke-linecap', 'round');
      icon.setAttribute('stroke-linejoin', 'round');
      icon.innerHTML = '<path stroke-width="0" d="M0 0h24v24H0z" fill="none"></path><path d="M15 10l-4 4l6 6l4 -16l-18 7l4 2l2 6l3 -4"></path>';

      var label = D.createElement('span');
      label.className = 'min-w-0 flex-1 truncate';
      label.textContent = 'Unassigned 交流群';

      link.appendChild(icon);
      link.appendChild(label);
      item.appendChild(link);
      menu.appendChild(item);
      footer.appendChild(menu);

      var children = inner.children;
      var rail = null;
      for (var childIndex = 0; childIndex < children.length; childIndex++) {
        if (children[childIndex].getAttribute('data-slot') === 'sidebar-rail') {
          rail = children[childIndex];
          break;
        }
      }
      if (rail) inner.insertBefore(footer, rail);
      else inner.appendChild(footer);
    }
  }

  function applyRuntimePatches() {
    rewriteDocsLinks(D);
    rewriteHomePage();
    rewriteFooter(D.getElementById('root'));
    ensureCommunitySidebarLink();
  }

  function watchRuntimePatches() {
    applyRuntimePatches();
    if (!W.MutationObserver || !D.documentElement) return;
    var queued = false;
    var observer = new W.MutationObserver(function () {
      if (queued) return;
      queued = true;
      W.requestAnimationFrame(function () {
        queued = false;
        applyRuntimePatches();
      });
    });
    observer.observe(D.documentElement, { childList: true, characterData: true, subtree: true });
    api.runtimeObserver = observer;
  }

  patchHistory();
  if (D.body) {
    syncRoute();
    watchRuntimePatches();
  } else {
    D.addEventListener('DOMContentLoaded', function () {
      syncRoute();
      watchRuntimePatches();
    }, { once: true });
  }
  api.syncRoute = syncRoute;
  api.rewriteDocsLinks = rewriteDocsLinks;
  api.rewriteHomePage = rewriteHomePage;
})();
