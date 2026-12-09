<div align="center">

<img src="assets/banner.svg" alt="SyncJam animated equalizer banner" width="100%"/>

# SyncJam — PS 06

**Create a room. Share the link. Everyone hears the same song at the same second.**

![React](https://img.shields.io/badge/Frontend-React%20%2B%20Vite-1ED760?style=for-the-badge&logo=react&logoColor=black)
![Node](https://img.shields.io/badge/Backend-Node%20%2B%20Express-1ED760?style=for-the-badge&logo=nodedotjs&logoColor=black)
![Socket.io](https://img.shields.io/badge/Realtime-Socket.io-8B5CF6?style=for-the-badge&logo=socketdotio&logoColor=white)
![MongoDB](https://img.shields.io/badge/Database-MongoDB-1ED760?style=for-the-badge&logo=mongodb&logoColor=black)
![Sync](https://img.shields.io/badge/Target%20drift-%3C%20150%20ms-8B5CF6?style=for-the-badge)

</div>

---

## Team

| Name | Roll No. | GitHub | Primary responsibility |
|------|----------|--------|------------------------|
| Ayush Agrawal | `2415800023` | [@Ayush-Agrawal673](https://github.com/Ayush-Agrawal673) | Sync lead: `clock.js`, `driftLoop.js`, `player.js`, drift meter, autoplay handling |
| Aryan | `2415800021` | [@Aryan-222005](https://github.com/Aryan-222005) | Realtime backend: room manager, playback state machine, track-end timers, versioning |
| Ayushi Bansal | `2415800025` | [@Ayushibansal805](https://github.com/Ayushibansal805) | Queue and social: queue ops, votes, vote-skip, chat, reactions, roles |
| Ayush Agrawal | `<2415800024>` | [@ayushagrawalgla](https://github.com/ayushagrawalgla) | Frontend: Home, Room UI, Profile, responsive layout, design system |
| Ayushi Sharma | `2415800026` | [@Ayushi536](https://github.com/Ayushi536) | Library and security: models, seed, admin upload, range streaming, auth, `MUSIC.md` |

## Live Links

- Frontend: https://spotifyjamsync.netlify.app/
- Backend : https://...
- Demo video: https://...

---

## Why this is hard

Playing audio is easy. Making ten devices with different clocks and buffering delays play the **same millisecond** for four minutes is not. SyncJam solves it with three ideas:

1. **Server-authoritative state.** Clients never tell each other "play now". They send commands to the server, which publishes a versioned state.
2. **Clock offset estimation.** Each client measures its offset from the server clock using ping/pong (Cristian's algorithm).
3. **Drift correction.** Every second each client compares where its audio is with where it should be, and fixes it smoothly.

## Architecture

```mermaid
flowchart LR
    subgraph Clients
        A[Host / DJ client]
        B[Listener client]
        C[Listener client]
    end
    subgraph Server["Node + Express + Socket.io"]
        S[Socket handlers<br/>room / playback / queue]
        P[Playback service<br/>state + version + end timer]
        Q[Queue service<br/>votes + ordering]
        R[REST API /api/v1]
    end
    DB[(MongoDB)]
    M[(Licensed audio<br/>stream with Range)]

    A -- playback:command --> S
    B -- queue:vote, chat --> S
    C -- time:ping --> S
    S --> P
    S --> Q
    P -- playback:state --> A & B & C
    Q -- queue:updated --> A & B & C
    R --> DB
    P --> DB
    B -. GET /tracks/:id/stream .-> M
```

## Join and sync flow

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Server
    C->>S: room:join { code }
    S-->>C: room:snapshot { members, queue, playback, serverNow }
    loop 6 rounds, keep 3 lowest RTT, median
        C->>S: time:ping { t0 }
        S-->>C: time:pong { t0, serverNow }
    end
    Note over C: offset = serverNow - (t0 + rtt/2)
    C->>C: load track, seek to expected position
    loop every 1 s
        C->>C: drift = currentTime*1000 - expected
    end
    C->>S: client:drift { driftMs } (every 5 s)
```

## Drift correction

```mermaid
flowchart TD
    A[Every 1000 ms] --> B["expected = positionMs + (serverNowEst - updatedAtServer)"]
    B --> C["drift = audio.currentTime*1000 - expected"]
    C --> D{abs drift}
    D -- "> 500 ms" --> E[Hard seek<br/>currentTime = expected]
    D -- "> 60 ms" --> F["Soft nudge<br/>rate 0.97 if ahead, 1.03 if behind"]
    D -- "<= 60 ms" --> G[playbackRate = 1.0]
```

| Drift | Action | Effect |
|:--|:--|:--|
| ≤ 60 ms | `playbackRate = 1.0` | Untouched audio |
| 60–500 ms | `playbackRate = 0.97` or `1.03` | Inaudible catch-up |
| > 500 ms | Hard seek | Fast recovery after buffering |

Drift meter colours: <span style="color:#1ED760">**green < 100 ms**</span>, **amber < 300 ms**, **red ≥ 300 ms**.

## Playback state machine

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Playing: PLAY / queue has track
    Playing --> Paused: PAUSE
    Paused --> Playing: PLAY
    Playing --> Playing: SEEK
    Playing --> Playing: SKIP or track end → next track
    Playing --> Idle: track end, queue empty
```

Every change increments `version`. Clients ignore any state older than the one they hold, which fixes out-of-order delivery after reconnects.

## Roles

| Action | Host | DJ | Listener | Admin |
|:--|:-:|:-:|:-:|:-:|
| Play / pause / seek / skip | ✓ | ✓ | — | — |
| Add to queue | ✓ | ✓ | if allowed | — |
| Vote / vote-skip | ✓ | ✓ | ✓ | — |
| Reorder / remove any item | ✓ | ✓ | own items | — |
| Grant DJ / kick / settings | ✓ | — | — | — |
| Chat and reactions | ✓ | ✓ | ✓ | — |
| Upload to global library | — | — | — | ✓ |
| Close any room / ban user | — | — | — | ✓ |

All checks run on the server for every command.

---

## Tech Stack

- **Frontend:** React (Vite), HTML5 Audio, Zustand, Tailwind, dnd-kit, Framer Motion
- **Backend:** Node.js, Express, Socket.io, Mongoose, Zod, bcrypt, JWT, helmet, express-rate-limit
- **Media:** multer, music-metadata, licensed tracks only (see [MUSIC.md](MUSIC.md))
- **Database:** MongoDB (Atlas or local)

> No Spotify SDK, API, name or logo is used. All audio is licensed free music.

## Features

- [ ] AUTH-1 Signup, login, logout, JWT, socket auth
- [ ] ROOM-1 Create room, invite link and code, presence list
- [ ] LIB-1 Library search by title, artist, genre, mood with licence stored
- [ ] SYNC-1 Server-authoritative playback state
- [ ] SYNC-2 Clock offset (≥ 5 samples, median, re-sync every 30 s)
- [ ] SYNC-3 Drift loop with soft and hard correction
- [ ] SYNC-4 Late join and "Tap to start listening" overlay
- [ ] SYNC-5 On-screen drift meter
- [ ] Q-1 Shared queue, votes, DJ drag reorder
- [ ] Q-2 Vote-to-skip and server-timer auto-advance
- [ ] ROLE-1 Server-enforced roles and host transfer
- [ ] P1: guest join, chat and reactions, history, public rooms, preload, admin upload
- [ ] P2: visualiser, AI vibe suggestions

_Tick each box as it ships._

## Repository layout

```text
spotify-sync-jam/
├── client/src/
│   ├── sync/         clock.js, driftLoop.js, player.js
│   ├── components/   Player, DriftMeter, Queue, Members, Chat, Reactions
│   └── pages/        Home, Room, Library, Profile, Admin
├── server/
│   ├── src/
│   │   ├── realtime/     room.handlers.js, playback.handlers.js, queue.handlers.js
│   │   ├── services/     room.manager.js, playback.service.js, queue.service.js
│   │   ├── models/  routes/  middlewares/
│   └── scripts/seed.js
├── MUSIC.md  PROMPTS.md  CONTRIBUTIONS.md  README.md
└── server/.env.example
```

## Local Setup

```bash
git clone https://github.com/Ayushi536/spotify-sync-jam.git
cd spotify-sync-jam

# backend
cd server
npm install
cp .env.example .env      # fill in values
npm run seed
npm run dev

# frontend (new terminal)
cd client
npm install
npm run dev
```

Requires Node.js 18+ and a MongoDB URI.

### Environment variables (`server/.env.example`)

```ini
PORT=5000
MONGO_URI=                       # MongoDB connection string
JWT_SECRET=change_me             # long random string, never commit the real one
CLIENT_URL=http://localhost:5173 # CORS and socket origin
JAMENDO_CLIENT_ID=               # optional
CLOUDINARY_URL=                  # optional, for admin uploads
STREAM_URL_TTL_SEC=3600          # signed stream URL lifetime
```

## Test Credentials

| Role | Email | Password |
|:--|:--|:--|
| Admin | admin@demo.com | Admin@123 |
| Host | host@demo.com | Host@123 |
| Listener | listener@demo.com | Listener@123 |

## API Documentation

Base URL `/api/v1`. Success: `{ success: true, data }`. Error: `{ success: false, error: { code, message, details? } }`.

| Method | Endpoint | Access | Purpose |
|:--|:--|:--|:--|
| POST | `/auth/register`, `/auth/login` | Public | Auth |
| POST | `/rooms` | Auth | Create room |
| GET | `/rooms/public` | Public | Directory |
| GET | `/rooms/:code` | Member | Room snapshot |
| PATCH | `/rooms/:code/settings` | Host | Visibility, add policy, skip threshold |
| GET | `/tracks?search=&genre=&mood=` | Auth | Library search |
| GET | `/tracks/:id/stream` | Member | Audio with HTTP Range |
| POST | `/admin/tracks` | Admin | Upload with licence |
| GET | `/rooms/:code/history` | Member | Played tracks |
| GET | `/users/me/stats` | Auth | Listening stats |

### Socket events

| Dir | Event | Payload |
|:--|:--|:--|
| C→S | `time:ping` → `time:pong` | `{ t0 }` → `{ t0, serverNow }` |
| C→S | `room:join` → `room:snapshot` | `{ code }` → `{ members, queue, playback, serverNow }` |
| C→S | `playback:command` | `{ action: PLAY\|PAUSE\|SEEK\|SKIP, positionMs? }` |
| S→room | `playback:state` | `{ trackId, isPlaying, positionMs, updatedAtServer, version }` |
| C→S | `queue:add\|vote\|remove\|reorder` | item ops |
| S→room | `queue:updated` | ordered queue with `version` |
| C→S | `skip:vote` → `skip:progress` | `{ votes, needed }` |
| both | `chat:message`, `reaction` | text / emoji |
| C→S | `client:drift` | `{ driftMs }` every 5 s |

## Music and Licences

Every track in the seed library is listed with source and licence in [MUSIC.md](MUSIC.md).

## Known Limitations

_Be honest here before submission._

---

<div align="center">

Built for the W3Grads Full Stack Vibe Coding End-Term, PS 06.

</div>









































































































































































































































































































































































































































































































































































































































































