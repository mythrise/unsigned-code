# Changelog

## [0.1.0-beta.5] - 2026-07-21

### Changed

- Made the Windows installer treat the selected path as a parent directory and install into an automatically created
  `unassigned` child folder.
- Fixed the desktop model catalog to the 11 relay models verified for OpenAI-compatible chat completions.

## [0.1.0-beta.4] - 2026-07-21

### Changed

- Replaced the Windows one-click installer with an assisted NSIS wizard that lets users choose the installation
  directory.

### Fixed

- Made normal Windows uninstalls remove application-owned Electron profiles, login cookies and sessions, sidecar
  state, updater cache, shortcuts, and protocol registration while preserving external project directories.

## [0.1.0-beta.3] - 2026-07-20

### Fixed

- Changed desktop PTY loading to select the native package at runtime from Electron's actual platform and CPU
  architecture, fixing Intel macOS and Windows builds produced from an Apple Silicon development machine.
- Moved the portable `@lydell/node-pty` selector into production dependencies and added a regression test covering all
  six supported platform and architecture combinations.

## [0.1.0-beta.2] - 2026-07-20

### Fixed

- Corrected the public brand from `unsigned` to `unassigned` across the desktop shell, relay surfaces, documentation,
  model prompts, translations, product metadata, and installer filenames while preserving existing provider IDs and
  deep-link compatibility.
- Rebuilt the new-session wordmark in the original OpenCode modular SVG style and centered it independently of the
  decorative Klein bottle.
- Added a visual regression test that holds the wordmark to within one pixel of the workspace center.

## [0.1.0-beta.1] - 2026-07-19

### Added

- unassigned account-first startup with automatic protected desktop API Key bootstrap and model selection.
- Built-in model catalog, account console, documentation, Agent teams, API Key management, and skin pages.
- Four ready-to-use Agent teams plus custom coordinators and arbitrary members with role, model, and prompt fields.
- Silver-black skin selection, uploaded-image skins, and `gpt-image-2` skin generation through the unassigned gateway.
- Cross-platform GitHub Actions packaging for Apple Silicon, Intel Mac, Windows x64, and Linux x64.

### Changed

- Rebranded the desktop shell, icons, protocol, package metadata, wordmark, and new-session experience as unassigned code.
- Fixed the model provider to `https://newapi.54-249-214-114.sslip.io/v1` and removed user-facing provider/server setup.
- Moved unassigned resources into the left navigation and preserved the exact workspace route when returning.
- Replaced the legacy workflow fleet with unassigned-owned CI and release workflows.

### Fixed

- Added arbitrary member creation to custom Agent teams.
- Kept the saved desktop proxy port authoritative when the login Shell exposes older proxy variables.
- Prevented proxy settings from overlapping at narrow desktop widths.
- Prevented resource pages from overwriting the desktop's last-active workspace route.
- Ignored normal Electron `ERR_ABORTED` navigation cancellation instead of showing a false offline recovery state.

### Security

- Disabled upstream OpenCode session sharing in runtime and configuration so conversations and code diffs cannot be
  uploaded to `opncd.ai`.
- Locked provider and model transport settings to the unassigned endpoint and trusted OpenAI-compatible SDK, removing
  project-level endpoint, SDK, credential, header, option, and variant overrides before model resolution.
- Isolated login cookies, blocked account-window downloads and unsafe navigation, redacted diagnostic logs, and
  removed upstream workflows with write permissions or automated Issue/PR actions.
- Added third-party notices and ignored production environment files and signing credentials.
