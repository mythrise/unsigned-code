# unansigned code Desktop

The unansigned model gateway's native AI coding desktop app, built with Electron and the OpenCode runtime.

## Development

```bash
bun install
bun run dev
```

## Build

Run the `build` script to build the app's JS assets, then `package` to
bundle the assets as an application. The resulting app will be in `dist/`.

```bash
OPENCODE_VERSION=0.1.0-beta.4 OPENCODE_CHANNEL=prod bun ./scripts/prepare.ts
CSC_IDENTITY_AUTO_DISCOVERY=false bun run package:mac -- --arm64 --publish never \
  -c.mac.identity=- -c.mac.notarize=false -c.dmg.sign=false
```
