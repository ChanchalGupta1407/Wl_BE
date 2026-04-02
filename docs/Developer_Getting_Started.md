# Workleisure: Developer Getting Started Guide

Welcome to the Workleisure team! This guide will help you set up your local development environment and understand the high-level architecture of our platform.

## 🏗 Ecosystem Overview
Workleisure is a MERN stack (MongoDB, Express, React, Node) ecosystem with a native mobile companion.

- **Backend (`workleisure_restaurant_BE`):** The central Node.js API that handles all business logic, transactions, and hardware bridges.
- **Frontend (`workleisure_restaurant_FE`):** The primary React portal (Vite-based) used by all four user personas (WP, EM, Org, Admin).
- **Mobile (`WorkLisure_Mobile`):** A Flutter wrapper for the web portal with native enhancements.

---

## 🚀 Quick Start (Local Setup)

### 1. Prerequisites
Ensure you have the following installed:
- **Node.js:** v22 or higher.
- **Flutter SDK:** v3.0 or higher.
- **MongoDB:** A local instance or access to a dev cluster.

### 2. Backend Setup
```bash
cd workleisure_restaurant_BE
npm install
npm run dev
```
- **API URL:** `http://localhost:3000/api`
- **Port:** 3000
- **Required:** Copy `.env.example` to `.env` and fill in the required values (see Environment Variables below).

### 3. Frontend Setup
```bash
cd workleisure_restaurant_FE
npm install
npm run dev
```
- **Local URL:** `http://localhost:5173`

### 4. Mobile Setup
```bash
cd WorkLisure_Mobile
flutter pub get
flutter run
```
- **Tip:** In Debug mode, use the **Env** button to point the app to `http://10.0.2.2:5173` if running on an Android emulator.

### 5. Docker Setup (Alternative)
```bash
cd workleisure_restaurant_BE
docker build -t wl-backend .
docker run -p 3000:3000 --env-file .env wl-backend
```

---

## 🔑 Environment Variables
The backend requires the following categories of environment variables in `.env`:

| Category | Key Variables |
| :--- | :--- |
| **Database** | `MONGODB_URI` |
| **Firebase** | `FIREBASE_TYPE`, `FIREBASE_PROJECT_ID`, `FIREBASE_PRIVATE_KEY`, `FIREBASE_CLIENT_EMAIL` |
| **Razorpay** | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` |
| **AWS** | `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `AWS_S3_BUCKET`, `NOTIFICATION_SQS_QUEUE_URL` |
| **JWT** | `JWT_SECRET`, `JWT_REFRESH_SECRET` |
| **Swagger** | `SWAGGER_USER`, `SWAGGER_PASSWORD` |
| **Docs Hub** | `DOCS_USER`, `DOCS_PASSWORD` |
| **General** | `NODE_ENV`, `PORT`, `FRONTEND_URL` |

---

## 🛠 Coding Conventions & Guidelines

### 🔒 Pessimistic Locking
Because we deal with physical inventory (Tables/Desks), we use **pessimistic locking** during bookings to prevent double-booking.
- **Where:** `src/controllers/booking.js`.
- **Method:** We sort the inventory array and apply a Mongoose `.update()` lock inside a transaction.

### 🔌 State Management
- **Frontend:** uses **Redux Toolkit (RTK)** for global state and **RTK Query** for API interactions.
- **Mobile:** Primarily a WebView wrapper; native logic is minimal and handles QR/File bridges.

### 📅 Background Tasks
All scheduled tasks (Credit expiry, Subscription recovery) are located in `src/cron/`. Ensure you check the `cronManager.js` to see how they are initialized. The `notificationWorker.js` in `src/workers/` handles async SQS notification processing.

### 🧪 Running Tests
```bash
NODE_ENV=test npx cross-env npx jest --test-concurrency=1
```
- Uses `MongoMemoryReplSet` for transaction support in tests.
- See `test/setup.js` for configuration details.

---

## 🌐 Developer Tools & Docs

| Tool | URL | Auth |
| :--- | :--- | :--- |
| **Swagger API Docs** | `http://localhost:3000/api-docs` | Basic Auth (`SWAGGER_USER/SWAGGER_PASSWORD`) |
| **Documentation Hub** | `http://localhost:3000/docs` | Basic Auth (`DOCS_USER/DOCS_PASSWORD`) |

---

## 📂 Where do I find...?
- **API Routes:** `src/routes/`
- **DB Models:** `src/models/`
- **Controllers:** `src/controllers/`
- **Services:** `src/services/`
- **Middleware:** `src/middlewares/`
- **Cron Jobs:** `src/cron/`
- **Workers:** `src/workers/`
- **Config:** `src/config/`
- **Frontend Features:** `src/features/` (in FE repo)
- **Mobile Home Logic:** `lib/home_page.dart` (in Mobile repo)
