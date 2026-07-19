# unsigned code desktop release

The desktop release workflow is [`.github/workflows/publish.yml`](../.github/workflows/publish.yml). Run it manually
from GitHub Actions with a semantic version such as `0.1.0-beta.1` and choose whether the release is a prerelease.

The workflow verifies App, Desktop, and the changed OpenCode runtime areas before packaging:

- macOS ARM64: DMG and ZIP
- macOS x64 (Intel): DMG and ZIP
- Windows x64: NSIS installer
- Linux x64: AppImage, deb, and rpm
- `SHA256SUMS` for every published installer

## Unsigned test releases

When signing secrets are absent, the workflow still produces test installers. macOS uses an ad-hoc signature and is
not notarized; Windows produces an unsigned NSIS installer. The GitHub Release notes and per-platform status files
state this explicitly.

Local Apple Silicon test build:

```bash
bun install --frozen-lockfile --os=darwin --cpu=arm64
cd packages/desktop
OPENCODE_VERSION=0.1.0-beta.1 OPENCODE_CHANNEL=prod bun ./scripts/prepare.ts
OPENCODE_VERSION=0.1.0-beta.1 OPENCODE_CHANNEL=prod \
  CSC_IDENTITY_AUTO_DISCOVERY=false \
  bun run package:mac -- --arm64 --publish never \
  -c.mac.identity=- -c.mac.notarize=false -c.dmg.sign=false
```

## Apple Developer ID and notarization

Configure all five repository secrets to enable the signed and notarized macOS path:

- `APPLE_CERTIFICATE`: base64-encoded Developer ID Application `.p12`
- `APPLE_CERTIFICATE_PASSWORD`: password for that `.p12`
- `APPLE_API_KEY`: complete App Store Connect API private-key `.p8` contents
- `APPLE_API_KEY_ID`: App Store Connect API key ID
- `APPLE_API_ISSUER`: App Store Connect issuer ID

The workflow imports the certificate, writes the private key into the runner's temporary directory, signs with the
Developer ID identity, notarizes through Apple, and verifies the resulting app bundle.

## Windows signing

The workflow uses Azure Trusted Signing when all of these repository secrets are present:

- `AZURE_CLIENT_ID`
- `AZURE_TENANT_ID`
- `AZURE_SUBSCRIPTION_ID`
- `AZURE_TRUSTED_SIGNING_ACCOUNT_NAME`
- `AZURE_TRUSTED_SIGNING_CERTIFICATE_PROFILE`
- `AZURE_TRUSTED_SIGNING_ENDPOINT`

The Windows runner logs into Azure through GitHub OIDC, signs during electron-builder packaging, and verifies the
NSIS installer's Authenticode status before publication.

Never commit certificates or private keys. Root `.gitignore` blocks `.p12`, `.pfx`, `.p8`, `.pem`, and `.key` files,
but release credentials must still live only in GitHub Actions secrets.
