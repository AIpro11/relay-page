# Spaghetti Chat

**Private messaging. Encrypted connections. Real-time communication.**

Spaghetti Chat is a privacy-focused, browser-based messaging application. It combines one-to-one messaging, device enrollment, encrypted media transfer, voice channels, public quote discovery, profiles, presence, and an animated activity mascot.

The public client is a modular JavaScript application. It connects to a Cloudflare Worker and Durable Objects relay. The browser performs message encryption and decryption; the relay routes traffic and handles the server-side features required by the app. The relay implementation is maintained separately from this public repository.

> **Project status:** Actively developed. Features, interfaces, and protocol details may change. The cryptographic design has not been independently audited.

---

## Contents

- [Features](#features)
- [Privacy and security](#privacy-and-security)
- [What the relay can see](#what-the-relay-can-see)
- [Architecture](#architecture)
- [Technology stack](#technology-stack)
- [Updating and deployment](#updating-and-deployment)
- [Current limitations](#current-limitations)
- [Project goals](#project-goals)

---

## Features

### Messaging

- Real-time one-to-one messaging over WebSockets.
- Delivery acknowledgements and online/offline presence.
- Encrypted message history stored locally in the browser.
- Offline outbox: messages are saved locally and retried when the recipient is online.
- Reply to messages.
- Edit your own text messages within the supported edit window.
- Copy, delete locally, or unsend a message for everyone within the supported unsend window.
- Message reactions with a scrollable quick-choice row, categorized emoji picker, and emoji search.
- Pin up to 10 messages per conversation. Pinned messages remain available when older chat history is cleaned up.
- Block or ignore users.

### Notifications and discovery

- A notification inbox for app events, with an unread count and a mark-all-read action.
- Notification entries can take the user to the related conversation or Discovery item.
- Discovery is opened from the compass control in the main header.
- Chat search filters the conversation list. Search mode gives the search field priority in the header rather than keeping the other navigation actions visible.

### Voice messages and voice channels

- Record voice messages in the chat composer, with a live waveform and timer.
- Cancel a recording or stop and send it.
- Voice messages can be up to 10 minutes long.
- Real-time voice channels support private invitations and group participation.
- Voice audio uses Opus where supported by the browser's media capabilities.
- Call controls include mute, audio/deafen control, and participant management.
- Call keys are protected using the client's short-lived prekey mechanism.

Voice messages and calls require an active connection to the relay. A recipient must be online to receive a voice message.

### File sharing and previews

- **Live relay:** transfers files up to 64 MB between two online devices. The browser encrypts file chunks before forwarding; the live relay does not store the file.
- The live transfer uses 256 KB chunks and recipient acknowledgements.
- The recipient can accept or reject a live transfer. Small image and audio transfers may be accepted automatically according to the client's current rules.
- SHA-256 integrity verification is performed for transferred files.
- **Stored relay:** the client also supports encrypted chunk uploads to R2 for files up to 20 MB. Uploads can resume, and stored transfer data is removed after delivery or after its expiry period.
- Images can be opened in a full-screen viewer; supported video and audio formats have in-chat previews.
- Files are retained in the browser's local storage in encrypted form so previews and saving can continue after a reload, while the relevant message remains available.
- Unsupported preview formats fall back to a save/download action.
- Link previews support YouTube and website metadata when a compatible preview endpoint is configured. Website metadata fetching requires a proxy; without one, the preview can show the site and address only.

### Discovery: public quotes and friend requests

Discovery is a public quote feed, separate from private chat. Open it using the compass button.

- Create a quote from a text message using the **Quote** action.
- Customize the quote's background, font, text colour, emphasis and layout, or use the surprise option.
- Browse **For You**, **New**, **Top**, **Liked**, and **Mine** feeds.
- Like or unlike quotes, share them, hide posts with **Not for me**, block a poster, and delete your own quotes.
- Quotes display the quoted person's identity and the person who posted the quote.
- Quote posting is rate-limited and posts expire according to the server's retention rules.
- Quote text supports up to 400 characters, including Indic scripts.

**Discovery is public to approved devices on the relay.** Quote text, quote styles, likes, post metadata, public profile pictures, friend requests, and Discovery blocks are not end-to-end encrypted. Get permission before publishing another person's message as a quote.

Friend requests in Discovery use the app's **Curse** terminology:

- **Curse** sends a friend request.
- **Curse back** accepts a received request.
- Requests can be declined or cancelled, and an existing friendship can be removed.
- Unanswered requests expire after the configured period.
- Blocking someone in Discovery affects Discovery visibility and the Discovery friendship/request relationship. It does not automatically block ordinary chat messages or voice calls.

### Profiles and status

- Custom display names, profile pictures, and status messages.
- Profile information is synchronized through the relay; private profile fields are stored as ciphertext.
- A separate profile-picture copy is published for Discovery and is public.
- Presence states include Online, Idle, Do Not Disturb, Invisible, Listening, and Thinking.
- Status indicators appear in the chat list and profile/status views.
- Custom status messages can be configured with an expiry duration.
- Invisible status is presented to friends as offline; the client also suppresses the custom status while invisible.
- The activity mascot reflects the user's current activity and can be moved around the screen.

### Additional client features

- GIF search is proxied through the Worker so the GIF provider does not receive the device's IP address or the provider API key directly from the client.
- Custom chat wallpaper, with `background.png` used as the default background when present beside `index.html`.
- Message action menus, profile views, settings, and device-management screens.
- Progressive Web App support and a responsive mobile interface.
- Capacitor configuration is included for Android packaging.

---

## Privacy and security

The client uses browser cryptographic primitives for private chat and transfer content.

| Technology | Use |
| --- | --- |
| AES-256-GCM | Authenticated encryption |
| ECDH P-256 | Shared-secret establishment |
| ECDSA P-256 | Device authentication and signatures |
| HKDF-SHA-256 | Deriving encryption keys |
| SHA-256 | Hashing and file integrity |
| Web Crypto API | Browser cryptographic operations |

### Device enrollment

- Devices generate their own cryptographic key pairs.
- New devices create an enrollment request.
- An administrator checks the request and approves it by issuing a device certificate.
- The Certificate Authority private key remains on the administrator's device and should not be placed on the relay.
- The administrator can review enrolled devices and revoke access.

### Forward secrecy design

The client implements a rotating-prekey design for messages and voice-call key sharing. It combines ephemeral and long-term ECDH material with a receiver's signed prekey, then derives an AES-GCM key using HKDF-SHA-256. Ephemeral sender keys are discarded after use, and receiver prekeys are rotated and their private halves deleted according to the client's timers.

This is a project-specific construction, **not a Double Ratchet implementation**. It does not provide post-compromise recovery, and locally stored message history has separate at-rest protection. Do not treat the design as independently verified or equivalent to a professionally audited secure messenger.

### Important security boundaries

- Private message text and file contents are encrypted by the clients before relay.
- Discovery content and its public profile-picture copy are intentionally public to approved devices.
- Presence/activity metadata is not end-to-end encrypted.
- The relay necessarily handles routing metadata and transfer coordination.
- Browser storage security depends on the security of the device, browser profile, and operating system.
- The project has not had an independent cryptographic or application security audit.

---

## What the relay can see

The relay does not receive plaintext private message bodies, plaintext file contents, or client private keys under the intended protocol. It does receive operational metadata needed to route messages and coordinate sessions, including:

- Which device communicates with which other device, and when.
- Random message identifiers retained temporarily to support message delivery and unsend.
- Certified public keys and current signed public prekeys.
- Online/activity state and the time at which it changed.
- For stored files, the coarse media kind, encrypted size, and chunk count.
- For live transfers, transfer size and chunk count while the transfer is active.
- Discovery data in readable form, including quote content and styling, post identities, likes, blocks, friend-request state, timestamps, and public profile pictures.

The exact metadata available can change with the relay implementation. This section describes the current client/server design, not a guarantee that metadata collection is impossible to change.

---

## Architecture

```text
Spaghetti Chat
│
├── Public browser client
│   ├── index.html          Main interface and app orchestration
│   ├── relay-client.js     Device crypto, messaging, outbox and file transfer
│   ├── discovery.js        Public quote feed, friend requests and blocks
│   ├── voice.js            Voice channel and call handling
│   ├── profile.js          Profiles and profile editing
│   ├── mascot.js           Animated activity mascot
│   ├── invite-sheet.js     Voice-channel member invitation sheet
│   ├── link-preview.js     Website and YouTube previews
│   ├── gif.js              GIF integration
│   ├── gif-picker.js       GIF picker UI
│   ├── rich.js             Rich-content helpers
│   ├── msg-actions.js      Message interaction helpers
│   ├── msg-actions.css     Message interaction styling
│   ├── gif.css             GIF styling
│   ├── manifest.json       PWA manifest
│   ├── sw.js               Service worker
│   └── background.png      Default chat background
│
├── Relay services (separate/private deployment)
│   └── Cloudflare Worker + Durable Objects
│       ├── WebSocket connections and routing
│       ├── Authentication and device authorization
│       ├── Presence and activity
│       ├── Voice-channel coordination
│       ├── Stored media coordination with R2
│       └── Discovery data and public profile pictures
│
└── Browser-local data (IndexedDB and local storage)
    ├── Device keys and enrollment data
    ├── Encrypted message history
    ├── Offline outbox
    └── Encrypted media and transfer state
```

The repository contains the public client. The Cloudflare relay implementation is maintained separately and is not included in this repository.

---

## Technology stack

- HTML5, CSS, and JavaScript ES modules
- Web Crypto API
- WebSockets
- IndexedDB and browser local storage
- MediaRecorder and Web Audio
- Opus audio support where available
- WebCodecs and AudioWorklet for supported voice-call paths
- Service Workers and Progressive Web App APIs
- Cloudflare Workers, Durable Objects, and R2 on the relay side
- Capacitor 7 configuration for Android packaging

---

## Updating and deployment

The client is modular. When changing a JavaScript module, update its version query string in the relevant import inside `index.html` when needed so browsers and GitHub Pages do not keep loading an older cached copy.

Keep the deployed client and relay compatible:

1. Deploy relay changes that introduce or require new message types or server behaviour.
2. Update the client modules and their import version strings.
3. Verify device enrollment, normal messaging, presence, file transfer, Discovery, and voice features with at least two test devices.
4. Confirm that all deployed client copies load matching module versions.

Forward-secrecy enforcement depends on compatible client and relay behaviour. Do not enable strict prekey enforcement until every intended device has the compatible client and can publish fresh signed prekeys.

For local Android packaging, the repository includes Capacitor configuration and these npm scripts:

```sh
npm run android:init
npm run android:sync
npm run android:open
```

The Android project itself is generated by Capacitor and is not part of the checked-in client file list.

---

## Current limitations

Spaghetti Chat is actively evolving. Known design and operational limitations include:

- Live relay transfers require both devices to be online with the app open; interrupted transfers may need to be restarted.
- Voice messages require the recipient to be online.
- Stored and live transfer flows have different size limits, retention rules, and recovery behaviour.
- Some previously received files may not be available after a reload if the browser did not retain their encrypted local copy.
- Only text messages support editing.
- Older client versions may not understand newer message types such as edits, reactions, or pins.
- Do Not Disturb changes presence presentation but does not currently guarantee that calls or notifications are silenced.
- Discovery has no complete in-client reporting and moderation workflow.
- The current forward-secrecy design is not a Double Ratchet and has no post-compromise recovery.
- Further security review, transfer recovery, and background-transfer improvements remain areas for development.

---

## Project goals

1. **Privacy:** keep private communication content encrypted on client devices.
2. **Security:** build on established browser cryptographic primitives and review the design carefully.
3. **Reliability:** preserve messages and transfer state across temporary disconnections where supported.
4. **Efficiency:** keep the client lightweight and modular.
5. **Control:** maintain ownership of the application and its infrastructure.

---

## Development status

Spaghetti Chat is an actively developed project. The public repository contains the client-side application; relay-side services are maintained separately. Treat this README as a description of the current project direction and implementation, not a promise that every feature is production-ready or independently audited.
