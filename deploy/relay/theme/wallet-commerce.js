/* Wallet commerce override for the fixed New API frontend build. */
(function () {
  'use strict';

  var W = window;
  var D = document;
  if (W.__unsignedWalletCommerce) return;

  var SHOP_URL = 'https://pay.ldxp.cn/shop/RVIZBFKV';
  var ROUTE_ATTR = 'data-un-route';
  var observer = null;
  var scheduled = false;
  var api = { version: '1.0.0', shopUrl: SHOP_URL, active: false, errors: [] };
  W.__unsignedWalletCommerce = api;

  function record(name, error) {
    try {
      api.errors.push(name + ': ' + (error && error.message ? error.message : String(error)));
    } catch (_) { /* noop */ }
  }

  function isWallet() {
    if (D.body && D.body.getAttribute(ROUTE_ATTR) === 'topup') return true;
    var path = W.location.pathname;
    return path === '/wallet' || path.indexOf('/wallet/') === 0 ||
      path === '/console/topup' || path.indexOf('/console/topup/') === 0;
  }

  function textElement(tag, className, value) {
    var element = D.createElement(tag);
    element.className = className;
    element.textContent = value;
    return element;
  }

  function buildPurchasePanel() {
    var panel = D.createElement('div');
    panel.className = 'un-wallet-purchase';
    panel.setAttribute('data-un-wallet-purchase', '1');

    var copy = D.createElement('div');
    copy.className = 'un-wallet-purchase-copy';
    copy.appendChild(textElement('p', 'un-wallet-purchase-title', '购买兑换码'));
    copy.appendChild(textElement(
      'p',
      'un-wallet-purchase-description',
      '前往兑换码商城完成购买，再在下方输入兑换码。'
    ));

    var link = D.createElement('a');
    link.className = 'un-wallet-purchase-link';
    link.href = SHOP_URL;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.setAttribute('aria-label', '前往商城购买兑换码（新窗口打开）');
    link.appendChild(textElement('span', '', '前往商城'));
    var arrow = textElement('span', '', '↗');
    arrow.setAttribute('aria-hidden', 'true');
    link.appendChild(arrow);

    panel.appendChild(copy);
    panel.appendChild(link);
    return panel;
  }

  function customizeFundingCard(addFunds) {
    var card = addFunds.querySelector('[data-slot="card"]');
    var input = addFunds.querySelector('#redemption-code');
    if (!card || !input) return;

    var title = card.querySelector('[data-slot="card-title"]');
    var description = card.querySelector('[data-slot="card-description"]');
    if (title && title.textContent !== '添加资金') title.textContent = '添加资金';
    if (description && description.textContent !== '购买兑换码后在下方兑换，余额会立即到账。') {
      description.textContent = '购买兑换码后在下方兑换，余额会立即到账。';
    }

    var redemption = input;
    while (redemption && redemption.parentElement) {
      if (redemption.parentElement.getAttribute('data-slot') === 'card-content') break;
      redemption = redemption.parentElement;
    }
    if (!redemption || !redemption.parentElement) return;

    var content = redemption.parentElement;
    var children = Array.prototype.slice.call(content.children);
    for (var i = 0; i < children.length; i++) {
      if (
        children[i] !== redemption &&
        children[i].getAttribute('data-un-wallet-hidden') !== '1'
      ) {
        children[i].setAttribute('data-un-wallet-hidden', '1');
      }
    }

    var panel = redemption.querySelector('[data-un-wallet-purchase]');
    if (!panel) redemption.insertBefore(buildPurchasePanel(), redemption.firstChild);

    if (input.placeholder !== '请输入兑换码') input.placeholder = '请输入兑换码';
    var label = redemption.querySelector('label[for="redemption-code"]');
    if (label && label.textContent !== '输入兑换码') label.textContent = '输入兑换码';

    var oldLink = redemption.querySelector('a[target="_blank"]');
    if (oldLink) {
      if (oldLink.href !== SHOP_URL) oldLink.href = SHOP_URL;
      var oldLinkRow = oldLink.closest('p');
      if (oldLinkRow && oldLinkRow.getAttribute('data-un-wallet-hidden') !== '1') {
        oldLinkRow.setAttribute('data-un-wallet-hidden', '1');
      }
    }
  }

  function hideReferralPlan(addFunds) {
    var fundingGrid = addFunds.parentElement;
    if (!fundingGrid) return;
    var candidate = fundingGrid.nextElementSibling;
    if (!candidate || candidate.getAttribute('data-slot') !== 'card') return;
    if (!candidate.querySelector('input[readonly]')) return;
    if (candidate.getAttribute('data-un-referral-plan') !== '1') {
      candidate.setAttribute('data-un-referral-plan', '1');
    }
    if (candidate.getAttribute('aria-hidden') !== 'true') {
      candidate.setAttribute('aria-hidden', 'true');
    }
  }

  function apply() {
    scheduled = false;
    if (!isWallet()) return;
    try {
      var addFunds = D.getElementById('wallet-add-funds');
      if (!addFunds) return;
      customizeFundingCard(addFunds);
      hideReferralPlan(addFunds);
    } catch (error) {
      record('apply', error);
    }
  }

  function schedule() {
    if (scheduled || !isWallet()) return;
    scheduled = true;
    W.requestAnimationFrame(apply);
  }

  function enter() {
    api.active = true;
    if (!observer) {
      var root = D.getElementById('root');
      if (root) {
        observer = new MutationObserver(schedule);
        observer.observe(root, { childList: true, subtree: true });
      }
    }
    schedule();
  }

  function leave() {
    api.active = false;
    scheduled = false;
    if (observer) {
      observer.disconnect();
      observer = null;
    }
  }

  function syncRoute() {
    if (isWallet()) enter();
    else leave();
  }

  function boot() {
    try {
      new MutationObserver(syncRoute).observe(D.body, {
        attributes: true,
        attributeFilter: [ROUTE_ATTR]
      });
      syncRoute();
    } catch (error) {
      record('boot', error);
    }
  }

  if (D.body) boot();
  else D.addEventListener('DOMContentLoaded', boot);
})();
