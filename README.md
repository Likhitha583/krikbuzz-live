# Krikbuzz Live

A mobile-first cricket match centre with live scores, replayable WebSocket updates, predictions, chat moderation, grounded AI Q&A/commentary, quizzes, voice interaction, innings summaries, wicket push notifications, PWA support, and Redis Pub/Sub fan-out.

## Stack
- Frontend: React + Vite + Tailwind CSS
- Backend: Node.js + Express
- Database: MongoDB / Mongoose
- Realtime: standard WebSocket (`ws`)
- Auth: JWT + bcrypt
- Scaling: Redis Pub/Sub (optional for single-instance local use; enabled when `REDIS_URL` is configured)
- AI: Gemini or Groq
- Push: Web Push / VAPID
- Voice: browser SpeechRecognition + speechSynthesis

## Requirements
Node.js 20+, MongoDB (local or Atlas). Redis is required to verify multi-instance Pub/Sub. AI and push features require provider keys.

## Setup
1. Copy `server/.env.example` to `server/.env` and fill in values.
2. From the project root run `npm install`, `npm run install:all`.
3. Start backend and frontend: `npm run dev`.
4. Open http://localhost:5173.
5. Create an account. The first admin is created by setting `BOOTSTRAP_ADMIN_EMAIL` to that email before signup; never submit a role from the client.

## Two-instance Redis test
Run two backend processes with the same MongoDB and Redis URL, different `PORT` values (e.g. 4000 and 4001), and `INSTANCE_ID` values. Point the frontend to one instance. Each process publishes ball events to Redis; each subscribed process fans them out to its local WebSocket clients. Redis is not needed for a single local instance.

## Demo match
A `demo` match is created automatically if absent. The server simulator produces a delivery every 3 seconds. The simulator is guarded by a MongoDB lease so only one instance simulates the demo match at a time.

## Environment variables
See `server/.env.example`. Important:
- `MONGODB_URI`, `JWT_SECRET`, `CLIENT_ORIGIN`
- `REDIS_URL` for cross-instance Pub/Sub
- `GEMINI_API_KEY` or `GROQ_API_KEY`
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` for push notifications
- `BOOTSTRAP_ADMIN_EMAIL` for initial admin promotion

## API contract
- `GET /api/health`
- `POST /api/auth/signup` `{email,password,name}`
- `POST /api/auth/login` `{email,password}`
- `GET /api/matches`
- `GET /api/matches/:id/balls?since=<seq>`
- `POST /api/matches/:id/predictions` `{innings,over,bucket}`
- `GET /api/matches/:id/leaderboard`
- `POST /api/matches/:id/chat` `{text}`
- `POST /api/matches/:id/ask` `{question}`
- `POST /api/matches/:id/simulate` (admin only)
- `GET /api/quizzes/today`, `POST /api/quizzes/:id/attempt`
- `POST /api/push/subscribe`

## Realtime contract
Connect to `ws://HOST/ws?matchId=demo&since=0`. Each delivery event has `type:"ball"` and monotonically increasing `seq`. Reconnect using the last processed sequence. Replay is sent before buffered live events; clients deduplicate by sequence. Commentary is sent as `type:"commentary"` and innings summary as `type:"innings-summary"`.

## Important implementation notes
- Numerical Ask the Match responses are calculated from stored match/ball records; the LLM only phrases supplied facts.
- AI commentary is asynchronous and never blocks ball persistence/broadcast.
- Chat is rate limited to 5 messages per 10 seconds and moderation rejects content with HTTP 422.
- Predictions are unique per user/match/innings/over, lock when the over begins, and score 10/3/0 for exact/adjacent/other buckets.
- Virtual points are non-transferable and have no monetary value. There are no deposits, withdrawals, purchases, cash conversion, or money transfers.

## Verification status
The source package includes a local syntax/build verification checklist. External integrations (Atlas, Redis, Gemini/Groq, VAPID push) must be configured and tested in your environment; this ZIP does not contain credentials and does not claim those live services were exercised here.
