# unsigned v4 theme recovery

This directory contains the recovered production Caddy overlay from `unsigned-theme-recovery.zip` (SHA-256 `e33785c788934c5e80703c04f50b04862261b6953d32e4da4b67ba3fc1eea95b`). The original visual assets, CSS parts, JavaScript parts, generated bundles, documentation, and Klein bottle renderer are retained.

`index.html` was regenerated against the New API `v1.0.0-rc.24` static asset hashes used by this deployment. Do not upgrade the New API image without regenerating those script and stylesheet references from the new upstream entry file. Caddy routes `/theme/*` and `/docs` to these files while forwarding APIs and upstream static assets to New API.

The recovery archive's deployment guide is intentionally not committed because it contains historical server credentials.

`runtime.js` provides the route and dark-mode markers consumed by the recovered CSS without the legacy bundle's incompatible DOM observers. `wallet-commerce.js` and `wallet-commerce.css` are the post-recovery wallet overlay. They make redemption-code purchase the only visible funding path, link to the configured external store, preserve code redemption, and remove the wallet referral-program card. The deployment and restore scripts persist the same store URL as New API's `TopUpLink`.
