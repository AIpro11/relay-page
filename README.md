# spaghetti chat

Private messaging. Secure connections. Real-time communication.

Relay is a privacy-focused messaging application built around encrypted communication, device-based authentication, real-time messaging, file sharing, and group voice calls.

Designed with a modular JavaScript frontend and a WebSocket-based relay architecture, Relay aims to provide a lightweight communication experience while keeping encryption and key management on the client side.

---

Features

Messaging

- Real-time messaging over WebSockets.
- Message delivery acknowledgements.
- Persistent local message storage.
- Offline message queuing.
- Message replies.
- Copy, delete, and unsend functionality.
- Online and offline presence detection.

Security and Encryption

- AES-256-GCM authenticated encryption.
- ECDH P-256 for shared-key establishment.
- ECDSA P-256 for device authentication.
- SHA-256 hashing.
- Device enrollment using a Certificate Authority.
- Non-extractable private keys stored locally.
- Encrypted profile and media data.

File Sharing

- Encrypted chunk-based file transfers.
- 256 KB transfer chunks.
- Upload and download progress tracking.
- Local persistence of transfer metadata.
- Chunk acknowledgements.
- SHA-256 integrity verification.
- Support for images, audio, documents, and other supported files.

Voice Communication

- Real-time voice channels.
- Group voice calls.
- Private call invitations.
- Opus audio encoding and decoding.
- Encrypted audio frames.
- Microphone mute and audio controls.
- Participant management.

Profiles

- Custom profile pictures.
- Display names.
- Status messages.
- Encrypted profile information.
- Profile synchronization.

Additional Features

- GIF integration.
- Custom chat backgrounds.
- Message interaction menus.
- Blocking and ignoring users.
- Progressive Web App support.
- Responsive interface.

---

Architecture

Relay uses a modular client architecture.

Relay
│
├── Frontend
│   ├── index.html
│   ├── relay-client.js
│   ├── relay-calls.js
│   ├── voice.js
│   ├── profile.js
│   ├── gif.js
│   ├── gif-picker.js
│   └── Other UI modules
│
├── Communication
│   ├── WebSocket connection
│   ├── Message routing
│   ├── Presence synchronization
│   └── Delivery acknowledgements
│
├── Security
│   ├── Device certificates
│   ├── ECDSA authentication
│   ├── ECDH key establishment
│   └── AES-GCM encryption
│
└── Local Storage
    ├── IndexedDB
    ├── Device keys
    ├── Message history
    └── Transfer metadata

The backend handles connection management, authentication, and message routing. Encryption and decryption are performed by the clients.

---

Cryptographic Technologies

Technology| Purpose
AES-256-GCM| Authenticated encryption
ECDH P-256| Shared-key establishment
ECDSA P-256| Digital signatures
SHA-256| Hashing and integrity checks
Web Crypto API| Browser cryptographic operations

Security note: Relay uses client-side encryption, but its current design should not be considered independently audited or equivalent to a mature end-to-end encryption protocol with forward secrecy.

---

Technology Stack

- HTML5
- CSS3
- JavaScript (ES Modules)
- Web Crypto API
- WebSockets
- IndexedDB
- WebCodecs
- AudioWorklet
- Service Workers
- Progressive Web App technologies

---

Current Limitations

Relay is actively evolving.

Some areas still require further development:

- Durable video-transfer recovery across application restarts.
- Fully automatic upload resumption.
- Forward secrecy through a ratcheting key protocol.
- Further security auditing.
- Improved background transfer support.

---

Project Goals

Relay is designed around several principles:

1. Privacy: Keep communication content encrypted on client devices.
2. Security: Use established browser cryptographic primitives.
3. Reliability: Maintain messaging and transfer state across temporary disconnections where supported.
4. Efficiency: Keep the application lightweight and modular.
5. Control: Maintain ownership of the application's infrastructure and architecture.

---

Development Status

Relay is an actively developed project.

Features and architecture may change as development continues.
