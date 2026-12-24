# Spaghetti Chat

Private messaging. Secure connections. Real-time communication.

Spaghetti Chat is a privacy-focused messaging application built around encrypted communication, device-based authentication, real-time messaging, file sharing, voice messages, group voice calls, and an animated mascot that shows what your friend is doing.

It uses a modular JavaScript frontend and a WebSocket relay running on Cloudflare Workers and Durable Objects. Encryption and key management stay on the client side. Message and file contents pass through the server only as ciphertext.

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
- **Forward secrecy:** every message uses a fresh key built from an ephemeral key and a signed prekey that each device renews every 30 minutes and deletes an hour after creating it (HKDF-SHA256 over three ECDH results). Stolen long-term keys cannot read messages or voice calls older than about an hour. Each call also gets a new random key, which is shared with participants through the same scheme.
- Device enrollment through a Certificate Authority. The admin approves each new device and can revoke it.
- Non-extractable private keys stored locally.
- Encrypted profile pictures and bios in chat. Discovery publishes a separate, unencrypted copy of your own picture.
- Abuse limits on the server: per-IP connection and sign-in limits, strike-based bans, and an optional edge rate limit.

### Voice calls

- Real-time voice channels and group calls.
- Private call invitations.
- Opus audio encoding and decoding.
- Encrypted audio frames.
- Microphone mute and audio controls.
- Participant management.

### Discovery

A public quote feed, shown one quote per screen. Open it with the compass button.

- **Quote:** long-press a text message and tap **Quote**. Choose the background, font, text colour, flip and bold, or tap **Surprise me**, then **Post**.
- **Feeds:** For You, New, Top, Liked and Mine. For You favours fresh, popular quotes from people whose quotes you have liked.
- **Actions:** like and unlike (or double-tap to like), share, Not for me, Block, and Delete for your own quotes.
- Each quote shows the quoted person's picture and name, the poster, and a watermark.
- Up to 6 posts per user in any 24 hours. Deleting a quote does not give the slot back.
- A quote is removed 30 days after posting, or after 7 days with no like or unlike.
- Quote text is up to 400 characters, including Indic scripts.

**Everything in Discovery is public to all approved devices and is not end-to-end encrypted.** That includes quote text, names and your profile picture. Ask before quoting someone else's message.

### Curses (friend requests)

- **Curse** sends a request and **Curse back** accepts it. Either person can cancel, decline or remove at any time.
- Unanswered requests expire after 30 days. Friendships stay until removed.
- Blocking in Discovery works in both directions: quotes are hidden, requests are stopped and the friendship is removed silently.
- A Discovery block does not block chat messages or calls, and being friends does not change who can chat with whom.

### Status

Choose your status in the **Change Online Status** menu.

| Status | Status dot | Notes |
| --- | --- | --- |
| Online | Green | Default |
| Idle | Yellow moon | Stays until you change it |
| Do Not Disturb | Red with a white bar | Stays until you change it. The mascot wears headphones and a scarf |
| Invisible | Grey ring (on your device) | Friends see you as offline |
| Listening | Green | Music mascot |
| Thinking | Green | Thinking mascot |

- You can also set a **custom status** message.
- The dot updates on profile pictures, status cards, the chat list and the profile page.
- The voice call (speaking) activity is shared only when your status is Online and you have no custom status.
- Listening and Thinking show as sleeping after 1 hour unchanged.
- Do Not Disturb changes what others see. It does not mute calls or notifications.

### Profiles

- Custom profile pictures, changed from **Edit Profile**.
- Display names.
- Status messages.
- Encrypted profile information and synchronization.
- For Discovery, a copy of your picture (up to 960 px) is public. Choose your picture again to publish a sharp copy.
- Invisible also hides your custom status. Messages friends send wait until you switch back.

### Additional features

- GIF search through the Worker, so the GIF provider never sees a device's IP address or the API key.
- Default chat background loaded from `background.png`, stored next to `index.html`.
- Message interaction menus.
- Animated mascot in each chat that reflects your friend's activity, can be dragged anywhere, and reacts to failed uploads.
- Progressive Web App support.
- Responsive interface.

---

## What the server can see

The server never sees private message text, file contents, file names, or keys. Anything you post to Discovery is the exception.

It does see:

- which device sent something to which device, and when;
- random message ids, kept for 6 hours so unsend works;
- each device's current signed public prekey (public keys only);
- each device's current activity (online, idle, do not disturb, invisible, listening, thinking or in a voice call) and when it last changed. This is **not** encrypted, and other signed-in devices receive it (Invisible reaches them as sleeping and offline);
- for stored files: a coarse kind (image, audio or document), the encrypted size and the chunk count;
- for live transfers: the size and chunk count while the transfer is running;
- everything in Discovery in readable form: quotes and their styles, who posted and who was quoted, likes, hidden quotes, post times, curses, blocks and public profile pictures.

---

## Architecture

```
Spaghetti Chat
│
├── Frontend (public)
│   ├── index.html
│   ├── background.png       default chat background
│   ├── relay-client.js      encryption, outbox, file transfer, certificates
│   ├── mascot.js            animated activity mascot
│   ├── discovery.js         quote editor, feed and curses
│   ├── voice.js
│   ├── profile.js
│   ├── gif.js
│   ├── gif-picker.js
│   └── Other UI modules
│
├── Server (Cloudflare Worker + Durable Object, kept private)
│   ├── relay-worker.js      connections, authentication, routing, activity, admin
│   ├── relay-calls.js       voice call rooms
│   ├── relay-bio.js         encrypted bios
│   ├── relay-media.js       stored encrypted file chunks (R2)
│   ├── relay-live.js        live file relay
│   └── relay-discovery.js   quotes, likes, curses, blocks, public pictures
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

The server handles connections, authentication, routing and activity status. Encryption and decryption are performed by the clients.

---

## Cryptographic technologies

| Technology | Purpose |
| --- | --- |
| AES-256-GCM | Authenticated encryption |
| ECDH P-256 | Shared-key establishment |
| ECDSA P-256 | Digital signatures |
| SHA-256 | Hashing and integrity checks |
| Web Crypto API | Browser cryptographic operations |

**Security note:** Spaghetti Chat uses client-side encryption with rotating prekeys for forward secrecy, but its design has not been independently audited and is not a full Double Ratchet protocol. Messages are protected against later key theft only once the receiver's prekey has been deleted (up to an hour), and there is no post-compromise recovery.

---

## Technology stack

- HTML5, CSS3, JavaScript (ES Modules)
- SVG and CSS animations (mascot)
- Web Crypto API
- WebSockets
- IndexedDB
- MediaRecorder and Web Audio (voice messages)
- WebCodecs and AudioWorklet (voice calls)
- Service Workers and Progressive Web App technologies
- Cloudflare Workers, Durable Objects and R2

---

## Updating the client

Browsers and GitHub Pages cache scripts. After changing `relay-client.js`, `mascot.js`, `profile.js` or `discovery.js`, bump the version in the import in `index.html` (for example `./mascot.js?v=12`), and make sure every copy of the page serves the same files. A device running an old client can send messages but fail to receive them.

Activity status and forward secrecy need the matching `relay-worker.js`, so deploy the Worker before updating the page. Idle and Do Not Disturb reach friends only with a Worker that accepts them. Discovery needs `relay-discovery.js` and the matching Worker: deploy both first, because an older Worker drops the connection when the page sends a large picture. Forward secrecy is off for a friend who has not updated yet. Once everyone has, pass `requireFS: true` when creating the `RelayClient` so a missing prekey can never downgrade a chat.

---

## Current limitations

Spaghetti Chat is actively evolving. Some areas still need work:

- Live transfers need both devices online with the page open. A transfer that is interrupted must be resent.
- Voice messages need the recipient to be online.
- Files received before they were stored in the browser cannot be recovered after a reload.
- Only text messages can be edited. A friend on an older version of the page sees an edit, a reaction or a pin as a raw message.
- The Thinking mascot also appears when a chat ends with your message and needs no reply.
- Do Not Disturb does not silence calls or notifications yet.
- Discovery has no report button or moderation screen yet. The server lets an admin delete any quote, but the page has no control for it.
- Fully automatic upload resumption and durable transfer recovery across application restarts.
- Per-message ratcheting (Double Ratchet) and post-compromise recovery. Locally stored history is not covered by the prekey scheme.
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
