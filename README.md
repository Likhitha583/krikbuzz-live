# 🏏 Krikbuzz Live

### Your AI-powered, real-time cricket match centre

Krikbuzz Live brings live cricket scores, ball-by-ball updates, interactive predictions, AI-powered insights and a cricket community together in one mobile-first platform.

Built for cricket fans who want more than just a scoreboard.

[![GitHub](https://img.shields.io/badge/GitHub-Repository-black?logo=github)](https://github.com/Likhitha583/krikbuzz-live)

---

## ✨ Features

### 🏏 Live Cricket Experience
- Real-time scoreboard and ball-by-ball commentary.
- Automatic match simulation for the demo match.
- Live updates using WebSockets.
- Reconnection and missed-event recovery using sequence numbers.
- Innings transitions and AI-generated innings summaries.

### 🎯 Virtual Prediction Game
- Predict runs for upcoming overs.
- Earn virtual points based on prediction accuracy.
- View leaderboard rankings.
- No real-money betting or monetary rewards.

### 🤖 AI Cricket Assistant
- Ask questions about the ongoing match.
- Cricket-focused conversational assistant.
- AI-generated commentary for important match events.
- Three-highlight innings summaries.
- Grounded answers based on stored match information.

### 🎙️ Voice Assistant
- Ask cricket questions using voice input.
- Listen to responses using browser speech synthesis.

### 💬 Community Chat
- Live match chat.
- Message moderation.
- Edit and delete message support.
- Rate limiting to reduce spam.

### 🧠 Daily Cricket Quiz
- Daily cricket questions.
- Score tracking and attempt protection.
- Admin quiz monitoring.

### 🔔 Notifications and Administration
- Wicket push notifications.
- Admin dashboard for match operations.
- Prediction, chat and quiz monitoring.

### ⚡ Real-time Scaling
- Redis Pub/Sub for cross-instance event broadcasting.
- MongoDB-backed simulator lease to prevent multiple instances from independently simulating the same demo match.

---

## 🛠️ Tech Stack

| Layer | Technologies |
|---|---|
| Frontend | React, Vite, Tailwind CSS |
| Backend | Node.js, Express |
| Database | MongoDB, Mongoose |
| Real-time | WebSockets (`ws`) |
| Scaling | Redis Pub/Sub |
| Authentication | JWT, bcrypt |
| AI | Google Gemini, Groq |
| Notifications | Web Push, VAPID |
| Voice | Web Speech API |

---

## 🏗️ Architecture

```text
             React + Vite Frontend
                      |
                REST API / WebSocket
                      |
              Node.js + Express
                      |
          +-----------+-----------+
          |           |           |
       MongoDB       Redis       AI APIs
          |        Pub/Sub    Gemini / Groq
          |
     Match Data
     Predictions
     Chat
     Quizzes
     Commentary
```

---

## 🚀 Run Locally

### Prerequisites

- Node.js 20 or later
- MongoDB (local or MongoDB Atlas)
- Redis (for multi-instance testing)
- Gemini or Groq API key (for AI functionality)

### 1. Clone the repository

```bash
git clone https://github.com/Likhitha583/krikbuzz-live.git
cd krikbuzz-live
```

### 2. Install dependencies

```bash
npm install
npm run install:all
```

### 3. Configure environment variables

Copy the example files:

**PowerShell:**

```powershell
Copy-Item server/.env.example server/.env
Copy-Item client/.env.example client/.env
```

Configure the values in `server/.env`.

At minimum, configure your MongoDB connection and a secure JWT secret.

For optional integrations, configure the appropriate Redis, AI provider and VAPID values.

Set `BOOTSTRAP_ADMIN_EMAIL` to the email address that should receive the initial admin role before that user signs up.

The frontend's `VITE_API_URL` should point to your backend API.

**Never commit actual `.env` files or API keys.**

### 4. Start the application

```bash
npm run dev
```

Open the frontend:

```text
http://localhost:5173
```

Backend API:

```text
http://localhost:4000
```

Create an account to explore the application.

---

## 🔄 Real-time Communication

Krikbuzz Live uses WebSockets to deliver match updates.

Each ball event includes a monotonically increasing sequence number.

The client can reconnect using its last processed sequence number to recover missed events and avoid duplicate processing.

Redis Pub/Sub enables multiple backend instances to distribute match events to their connected clients.

---

## 🧪 Multi-instance Testing

To test cross-instance event broadcasting:

1. Configure both backend instances with the same MongoDB and Redis connections.
2. Use different ports and unique `INSTANCE_ID` values.
3. Connect the frontend to one backend instance.
4. Verify that events published by one instance reach WebSocket clients connected to the other.

Redis is optional for a single-instance local setup.

---

## 🔐 Security and Reliability

- Password hashing using bcrypt.
- JWT-based authentication.
- Server-side role verification.
- Input validation on important API routes.
- Rate limiting for sensitive endpoints.
- Chat moderation.
- Unique database indexes for important records.
- Environment-based secret management.
- Sequence-based WebSocket recovery.

---

## 📸 Screenshots

The following screenshots showcase the actual running Krikbuzz Live application.

### 1. Live Match Centre
Real-time scoreboard, match information and ball-by-ball updates.

![Live Match Centre](screenshots/live-match.png)

### 2. AI Cricket Assistant
AI-powered cricket question answering and match assistance.

![AI Cricket Assistant](screenshots/ai-assistant.png)

### 3. Predictions and Leaderboard
Virtual cricket predictions, scoring and leaderboard.

![Predictions and Leaderboard](screenshots/predictions.png)

### 4. Live Chat
Real-time communication between cricket fans.

![Live Chat](screenshots/chat.png)

### 5. Daily Cricket Quiz
Interactive cricket quiz with scoring.

![Daily Cricket Quiz](screenshots/quiz.png)

### 6. Admin Dashboard
Administrative controls and match monitoring.

![Admin Dashboard](screenshots/admin-dashboard.png)

### 7. AI Innings Summary
AI-generated innings highlights and match insights.

![AI Innings Summary](screenshots/innings-summary.png)
---

## 🎯 Project Objective

The goal of Krikbuzz Live is to demonstrate how real-time web technologies, AI integrations and interactive experiences can improve the way cricket fans follow and engage with a match.

This project combines full-stack development, real-time communication, database design, AI integration and scalable event broadcasting in one application.

---

## 👩‍💻 Author

**Likhitha**

GitHub: [@Likhitha583](https://github.com/Likhitha583)
