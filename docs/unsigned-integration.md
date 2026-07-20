# unansigned code integration

This fork turns OpenCode into the native desktop client for unansigned 中转站. OpenCode remains the local coding runtime; unansigned supplies identity, model access, pricing, account services, and documentation.

## Product contract

The default path is:

1. Install the desktop app.
2. Sign in to an unansigned 中转站 account, or register a new one.
3. Let the desktop bootstrap the account's single protected internal key automatically.
4. Select a model from unansigned, open a project, and start working.

The standard flow never asks for a Base URL or API key and does not require CC Switch or a hand-written
`opencode.json`.

## Frontend direction

**Visual thesis:** a near-black developer instrument, shaped by graphite surfaces, silver type, and restrained specular edges; the Klein bottle is the sole ornamental identity.

**Content plan:** lead with the coding workspace; keep projects and sessions as primary navigation; expose models,
account services, docs, keys, skins, and agent clusters through one resource surface; keep diagnostics and the local
proxy port in settings.

**Interaction thesis:** use 120–180 ms route and panel transitions, a shared silver selection indicator across resource tabs, and a restrained focus/hover glint that improves keyboard and pointer affordance without adding ambient motion.

## Architecture

```text
Electron main
  ├─ local OpenCode sidecar
  │    └─ unsigned provider -> https://newapi.54-249-214-114.sslip.io/v1
  ├─ unansigned public API adapter
  │    └─ pricing/model catalog -> /api/pricing
  ├─ isolated unansigned login and account windows
  │    └─ persist:unsigned-account -> sign-in / console / model square / docs
  └─ Solid renderer
       ├─ OpenCode workbench
       ├─ unansigned resource center
       ├─ Agent cluster editor
       └─ settings / provider authentication
```

The remote model API is a provider endpoint, not an OpenCode server endpoint. The renderer continues to talk only to the loopback sidecar for coding sessions.

## Configuration rules

- Provider ID: `unsigned`
- Display name: `unansigned 中转站`
- API adapter: `@ai-sdk/openai-compatible`
- Base URL: `https://newapi.54-249-214-114.sslip.io/v1`
- Server pricing is the preferred model source.
- A bundled model fallback keeps first launch usable during a catalog outage.
- Desktop provider configuration is locked to `unsigned`; unrelated project Agent settings remain available.
- Each account has exactly one protected `desktop_internal` key for unansigned code.
- Users may create separate external keys for Claude Code, Codex, or other tools without exposing the internal key.
- API keys must never be included in the baked configuration or logs.

## Model precedence

```text
session override
  > agent model
  > cluster default
  > global default
  > product fallback
```

## Resource surface

The resource center provides a native model catalog and stable entry points for the console and docs. The deployed console denies cross-origin framing, so account pages open in dedicated Electron windows instead of iframes. Those windows use a persistent isolated session, an exact origin allowlist, no preload, no Node integration, denied permissions, blocked webviews, and system-browser handoff for external links. CSP and `X-Frame-Options` remain intact.

Target routes:

```text
/unsigned/models
/unsigned/console
/unsigned/docs
/unsigned/agents
/unsigned/keys
/unsigned/skins
```

## Agent clusters

The MVP editor is a member list, not a graph canvas. Users can start from a template or an empty cluster, choose sequential, parallel, or manager-dispatched execution, add and remove members, select an unansigned model per member, and edit member and coordinator prompts.

The four first-party templates (code review, solution design, innovation, and implementation) are distilled from the local `agency-agents` engineering, product, UX, and testing roles. They are bundled as editable prompts rather than reading an absolute local path at runtime. The unansigned build keeps the primary-agent selector visible even before a custom cluster exists; `@` autocomplete remains the direct path to a subagent.

Saving merges owned entries into `config.agent` without replacing unrelated user agents. Each cluster receives one optional primary coordinator plus model-specific subagents. The coordinator's task permissions are restricted to the cluster's unique display names. Embedded markers allow the editor to restore, update, and disable only its own entries.

## Skins

The skin center keeps the silver-black baseline and adds graphite, aurora, violet, and copper presets. User PNG/JPEG/WebP images are re-encoded locally (metadata stripped and size bounded) before persistence. Text-to-image and reference-image redraw requests go through the loopback sidecar's `/experimental/unsigned/skin` route; the renderer never receives the relay API key. The route pins `gpt-image-2`, validates the prompt/reference payload, and uses the configured unansigned provider endpoint.

## Security boundaries

- Keep `contextIsolation`, `sandbox`, and `nodeIntegration: false` enabled.
- Store runtime credentials outside renderer state.
- Redact credentials from diagnostics.
- Isolate the fork's config, data, cache, and state directories from official OpenCode.
- Restore the user's original XDG variables after the local runtime initializes, so terminal, shell, and Agent child processes keep their normal CLI configuration.
- Redact URL credentials, query strings, fragments, auth parameters, and sensitive fields from desktop logs and exported text diagnostics; raw Chromium netLog files are neither recorded nor exported, and crash dumps or unknown binary formats never enter the shareable diagnostics zip.
- Open non-unsigned origins in the system browser.
- Keep WSL integration disabled until its CLI installation, provider injection, and all four XDG directories are isolated for unansigned.
- Preserve the upstream MIT license and replace upstream trademarks before distribution.

## Delivery layers

### L0: integration foundation

- Branded theme and product identity.
- Built-in unansigned provider and dynamic catalog seed.
- Independent desktop storage paths.
- Architecture and upstream-sync documentation.

### L1: publishable MVP

- Account-first startup with persistent login, automatic internal-key bootstrap, and a local proxy recovery screen.
- Native model catalog and model selection.
- Console, docs, and model square through the desktop resource center and isolated account windows.
- Native API key management with global and per-project day/week/month limits.
- Agent cluster member editor, four agency-based templates, persistent config merge, and executable coordinator agents.
- Skin presets, local image upload, and sidecar-routed `gpt-image-2` generation.
- Crash recovery and sanitized network-health diagnostics.
- Signed packages and updater ownership remain required before public release.

### L2: product depth

- Short-lived desktop sessions and optional device authorization.
- Fully native balance, billing, and request-log pages.
- Cluster run timeline, per-member retry, and live cost controls.
- Model health and recommendation data.

## MVP acceptance checks

- A new user can reach a successful model request in under three minutes without entering a Base URL.
- The visible unansigned model list matches server availability or clearly labels cached fallback data.
- `401`, `429`, model removal, insufficient balance, network failure, and `5xx` states are recoverable.
- API keys never appear in configuration snapshots, renderer storage, or logs.
- Core navigation and stop actions are keyboard accessible.
- Layout remains operable from 960×640 through 4K at 100–200% scale.
- The fork does not read or overwrite the official OpenCode desktop/CLI configuration by default.

## Known release boundaries

- Production currently uses password login. OAuth providers would require an explicit desktop callback flow because system-browser OAuth does not share the isolated Electron cookie partition.
- Balance, billing, and request logs still come from the isolated console window; API key quotas are native.
- Public distribution requires the unansigned-owned repository, signing identities, Apple notarization, Windows signing, and a unansigned-owned update feed.
- WSL is intentionally unavailable in this build because the upstream WSL path installs and reads the official OpenCode CLI environment.
- Built-in runtime Agent identities such as `build`, `plan`, and `title` remain fixed so plan-mode and utility-model behavior stays correct. Custom Agents and unansigned cluster members keep editable display names.
