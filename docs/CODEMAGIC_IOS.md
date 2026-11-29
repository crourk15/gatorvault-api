# Codemagic — First iOS / TestFlight Build

Use this after App Store Connect metadata is ready. Builds run on Codemagic Mac servers (no local Mac required).

## Prerequisites

- Apple Developer Program **active**
- App record in Connect: `com.gatorvaultinsider.app`
- Git repo connected to [Codemagic](https://codemagic.io)

## Step 1 — App Store Connect API key

1. [App Store Connect](https://appstoreconnect.apple.com) → **Users and Access** → **Integrations** → **App Store Connect API**
2. **Generate API Key** (role: **App Manager** or **Admin**)
3. Download the `.p8` file (one-time download)
4. Note **Issuer ID** and **Key ID**

## Step 2 — Codemagic integration (Personal Account)

1. Codemagic → **Settings** (left sidebar) → **Integrations** → **Developer Portal**
2. Add key named **`codemagic`** (must match `codemagic.yaml`)
3. Paste Issuer ID, Key ID `5H84AX8C73`, and upload `.p8`

## Step 3 — Certificate private key (required once)

`fetch-signing-files --create` needs a distribution key stored in Codemagic:

1. Generate on Windows (PowerShell):

```powershell
openssl genrsa -out ios_distribution_private_key.pem 2048
```

2. Codemagic → **gatorvault-api** → **Environment variables**
3. Add group `code-signing` with secret **`CERTIFICATE_PRIVATE_KEY`** = full PEM contents (including BEGIN/END lines)
4. Add to `codemagic.yaml` under `environment.groups` if not using UI automatic cert

**Or** in app **Distribution → iOS code signing → Generate certificate** (Codemagic manages the key for you).

## Step 4 — iOS code signing in app

1. Open **gatorvault-api** (not just Builds)
2. **Distribution** or **Code signing identities**
3. **Automatic** + key **`codemagic`** + bundle `com.gatorvaultinsider.app`
4. **Generate certificate** → **Fetch profile** (App Store) → **Save**

## Step 5 — Start a build

1. Push latest `main` (includes `codemagic.yaml`)
2. Codemagic → **GatorVault** → workflow **iOS Release Build** → **Start new build**
3. First build may take 15–30 min (npm + Next build + archive)

## Step 6 — After build succeeds

1. Connect → **TestFlight** tab → wait for build **Processing** → **Ready to Submit** (5–30 min)
2. **Distribution** → **1.0 Prepare for Submission** → **Build** → **+** → select build **1.0 (1)**
3. Export compliance: encryption **Yes** → standard HTTPS → **exempt** (also set in Info.plist)
4. **Add for Review**

## After enabling Push + Associated Domains

`ios-release` recreates the App Store profile during each build (`scripts/codemagic-refresh-push-profile.sh`):

1. Enables **Push Notifications** on the App ID if missing
2. Enables **Associated Domains** on the App ID if missing (required by `App.entitlements` Universal Links)
3. Deletes stale App Store profiles for `com.gatorvaultinsider.app`
4. Creates a fresh App Store profile that includes `aps-environment` **and** `com.apple.developer.associated-domains`
5. Verifies both entitlements in the profile, then configures Xcode signing

Required in Codemagic: named cert **`gatorvault_appstore`**, named profile **`gatorvault_appstore_profile`** (schema/install only; build recreates a Push + Associated Domains profile), and App Store Connect integration **`codemagic`**.

## Troubleshooting

| Error | Fix |
|-------|-----|
| Integration not found | Rename integration in Codemagic to match `integrations.app_store_connect` in `codemagic.yaml` |
| No matching certificates found | Ensure named cert **`gatorvault_appstore`** exists under Codemagic → Code signing identities |
| Cannot save Signing Certificates without certificate private key | Expected if using `fetch-signing-files --create`; this workflow uses named cert + profile recreate instead |
| Profile missing aps-environment / associated-domains / archive exit 65 | Check the “Refresh App Store profile with Push + Associated Domains” step log; confirm ASC API key can manage App ID capabilities + profiles |
| `A required agreement is missing or has expired` (403 on bundle-ids) | Account Holder must accept **Paid Applications** / **Apple Developer Program License Agreement**. App Compliance (China / DSA) is not this. Do not re-run until the yellow banner is gone. |
| Archive exit 65: `IPHONEOS_DEPLOYMENT_TARGET is set to 14.0, but the range of supported deployment target versions is 15.0 to 27.2.x` | Xcode 27.2 dropped iOS 14. Podfile `post_install` must bump Capacitor / FBSDK pods to **15.0** (app target is already 15). |
| TestFlight install / first open: **GatorVault Insider crashed** | Codemagic `xcode: latest` became **27.2** on Nov 29, 2026. iOS 27 SDK kills AppDelegate-only apps (`UIScene life cycle is required`). Pin **`xcode: 26.2`**. Capacitor 7 has no scene delegate. Do not use `latest` until Capacitor 8.5 + UIScene. |
| Publishing failed / Failed to publish App.ipa | Open the **Publishing** step log. Common causes: (1) `CFBundleVersion` duplicate — auto-bump step handles this; (2) **version train closed** / `CFBundleShortVersionString` must be higher than previously approved — bump `MARKETING_VERSION` (e.g. `1.0.8` → `1.0.9`) and create that version in App Store Connect. Also check ASC agreements + API key role (App Manager+) |
| Bundle ID mismatch | Must be `com.gatorvaultinsider.app` |
| Build fails on `Cannot find module 'node-fetch'` | Client seed must not load server YouTube ingest. Use `film-room-gnfp-filter.js` (same pattern as `betting-next-game.js`). |
| Build fails on `npm run build` | Check Codemagic build log; fix Next.js errors |
| `Error installing FBAEMKit` / `curl: (56) Connection died` on FacebookSDK zip | Transient GitHub CDN flake while CocoaPods downloads Meta App Events (`FBSDKCoreKit` → `FBAEMKit`). Workflow defers pods out of `cap sync` and retries via `scripts/codemagic-pod-install.sh` (stronger curl retries). Re-run **iOS Release Build** on `main` if it still fails after several attempts. |
| Upload OK but no build in Connect | Wait 30 min; check email for Apple processing errors |

## Version bumps

Before each new upload, increment in Xcode project (`client/ios/App/App.xcodeproj`):

- **MARKETING_VERSION** = App Store version (e.g. `1.0`)
- **CURRENT_PROJECT_VERSION** = build number (e.g. `2`, `3`, …)

## Workflow file

Root `codemagic.yaml` — workflow id: `ios-release`

## Optional before review

Replace placeholder app icon: `client/mobile/resources/README.md`