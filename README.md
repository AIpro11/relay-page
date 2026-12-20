# Spaghetti Chat

Private messaging. Secure connections. Real-time communication.

Spaghetti Chat is a privacy-focused messaging application built around encrypted communication, device-based authentication, real-time messaging, file sharing, voice messages, and group voice calls.

It uses a modular JavaScript frontend and a WebSocket relay running on Cloudflare Workers and Durable Objects. Encryption and key management stay on the client side. The server only relays ciphertext.

---

## Features

### Messaging

- Real-time messaging over WebSockets.
- Delivery acknowledgements (✓ sent, ✓✓ delivered).
- Encrypted local message history.
- Offline outbox: messages are saved first and delivered when the friend is online.
- Replies (swipe a message or use the menu).
- **Edit** your own text messages (within 6 hours). Edited messages show an "edited" label on both devices.
- Copy, delete for me, and unsend for everyone (within 6 hours).
- **Reactions:** hold a message and pick from a row you can scroll sideways, or tap + for more than 900 emojis in categories (smileys, people, hearts, animals, food, sports, travel, objects, clothes, flags), with tabs to jump between them and a search button to find one by name. The row learns your favorites and shows the ones you use most first. Each person has one reaction per message, shown as a small badge on the bottom edge of the bubble. Tap your own reaction to remove it.
- **Pinned messages:** pin up to 10 messages per chat, for both of you. A bar at the top of the chat shows the latest pin, and tapping it jumps to the message and moves on to the next pin. Pinned messages are kept when old messages are cleaned up.
- Online and offline presence.
- Blocking and ignoring users.

### Voice messages

- Tap the mic button to record in the app.
- Live waveform and timer. Cancel with ✕, stop and send with ■.
- Recordings up to 10 minutes. Very short recordings are discarded.
- Sent as an audio file through the live relay, so the recipient must be online.

### File sharing

- **Live relay** (used by the app): any file up to 64 MB. Chunks are encrypted in the browser and forwarded between two online devices. Nothing is stored on the server.
- 256 KB chunks, each acknowledged by the recipient before the next is sent.
- The recipient accepts the transfer. Small images and audio (8 MB or less) are accepted automatically.
- SHA-256 integrity check on every file.
- **Stored relay** (available in the client and server code): files up to 20 MB are uploaded as encrypted chunks to R2, with resumable uploads. They are deleted after delivery or after 72 hours.

### Previews

- Images appear inside the chat bubble. Tap one to open it full screen.
- Videos get an inline player with a first-frame cover.
- Audio files and voice messages get an inline player.
- A format the browser cannot show falls back to the Save button.
- Files you send or receive are kept in the browser, encrypted with the same key as your chat history, so previews and Save work after a reload. They are removed when their message is pruned or deleted.

### Security and encryption

- AES-256-GCM authenticated encryption.
- ECDH P-256 for shared-key establishment.
- ECDSA P-256 for device authentication.
- SHA-256 hashing.
- Device enrollment through a Certificate Authority. The admin approves each new device and can revoke it.
- Non-extractable private keys stored locally.
- Encrypted profile pictures and bios.
- Abuse limits on the server: per-IP connection and sign-in limits, strike-based bans, and an optional edge rate limit.

### Voice calls

- Real-time voice channels and group calls.
- Private call invitations.
- Opus audio encoding and decoding.
- Encrypted audio frames.
- Microphone mute and audio controls.
- Participant management.

### Profiles

- Custom profile pictures.
- Display names.
- Status messages.
- Encrypted profile information and synchronization.

### Additional features

- GIF search through the Worker, so the GIF provider never sees a device's IP address or the API key.
- Custom chat backgrounds.
- Message interaction menus.
- Progressive Web App support.
- Responsive interface.

---

## What the server can see

The server relays ciphertext and never sees message text, file contents, file names, or keys.

It does see:

- which device sent something to which device, and when;
- random message ids, kept for 6 hours so unsend works;
- for stored files: a coarse kind (image, audio or document), the encrypted size and the chunk count;
- for live transfers: the size and chunk count while the transfer is running.

---

## Architecture

```
Spaghetti Chat
│
├── Frontend (public)
│   ├── index.html
│   ├── relay-client.js      encryption, outbox, file transfer, certificates
│   ├── voice.js
│   ├── profile.js
│   ├── gif.js
│   ├── gif-picker.js
│   └── Other UI modules
│
├── Server (Cloudflare Worker + Durable Object, kept private)
│   ├── relay-worker.js      connections, authentication, routing, admin
│   ├── relay-calls.js       voice call rooms
│   ├── relay-bio.js         encrypted bios
│   ├── relay-media.js       stored encrypted file chunks (R2)
│   └── relay-live.js        live file relay
│
├── Security
│   ├── Device certificates
│   ├── ECDSA authentication
│   ├── ECDH key establishment
│   └── AES-GCM encryption
│
└── Local storage (IndexedDB)
    ├── Device keys
    ├── Encrypted message history
    ├── Outbox
    └── Encrypted files and transfer data
```

The server handles connections, authentication and routing. Encryption and decryption are performed by the clients.

---

## Cryptographic technologies

| Technology | Purpose |
| --- | --- |
| AES-256-GCM | Authenticated encryption |
| ECDH P-256 | Shared-key establishment |
| ECDSA P-256 | Digital signatures |
| SHA-256 | Hashing and integrity checks |
| Web Crypto API | Browser cryptographic operations |

**Security note:** Spaghetti Chat uses client-side encryption, but its current design should not be considered independently audited or equivalent to a mature end-to-end encryption protocol with forward secrecy.

---

## Technology stack

- HTML5, CSS3, JavaScript (ES Modules)
- Web Crypto API
- WebSockets
- IndexedDB
- MediaRecorder and Web Audio (voice messages)
- WebCodecs and AudioWorklet (voice calls)
- Service Workers and Progressive Web App technologies
- Cloudflare Workers, Durable Objects and R2

---

## Updating the client

Browsers and GitHub Pages cache scripts. After changing `relay-client.js`, bump the version in the import in `index.html` (for example `./relay-client.js?v=5`), and make sure every copy of the page serves the same files. A device running an old client can send messages but fail to receive them.

---

## Current limitations

Spaghetti Chat is actively evolving. Some areas still need work:

- Live transfers need both devices online with the page open. A transfer that is interrupted must be resent.
- Voice messages need the recipient to be online.
- Files received before they were stored in the browser cannot be recovered after a reload.
- Only text messages can be edited. A friend on an older version of the page sees an edit, a reaction or a pin as a raw message.
- Fully automatic upload resumption and durable transfer recovery across application restarts.
- Forward secrecy through a ratcheting key protocol.
- Further security auditing.
- Improved background transfer support.

---

## Project goals

1. **Privacy:** keep communication content encrypted on client devices.
2. **Security:** use established browser cryptographic primitives.
3. **Reliability:** maintain messaging and transfer state across temporary disconnections where supported.
4. **Efficiency:** keep the application lightweight and modular.
5. **Control:** maintain ownership of the application's infrastructure and architecture.

---

## Development status

Spaghetti Chat is an actively developed project. Features and architecture may change as development continues.
