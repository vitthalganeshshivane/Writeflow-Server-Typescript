# Writeflow — Superadmin Panel & Operations Guide

This document details the architecture, security model, workflows, and features of the **Writeflow Platform Superadmin Panel** (`/admin`).

---

## 1. Security Architecture & Isolation

- **Complete Separation from `User.admin`:**
  - Ordinary users have `User.admin: true` by default in `users` — that flag **only** grants blog authoring rights on the public site. Normal users have **zero** access to `/admin`.
  - Platform administration uses an isolated `Admin` collection (`admins`), a separate JWT secret (`ADMIN_JWT_SECRET` or fallback), and separate `sessionStorage` keys (`admin_token`, `admin_user`).
- **Superadmin-Only Route Guard (`adminRoutes.ts`):**
  - Every protected `/api/admin/*` route is guarded by `router.use(verifyAdminJWT, requireAdminRole(["superadmin"]))` — checking both JWT validity and live `isActive` status in MongoDB.
- **Bootstrap Superadmin:**
  - On server startup, `bootstrapInitialAdmin()` ensures a Superadmin account exists (configured via `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_USERNAME`, `ADMIN_BOOTSTRAP_PASSWORD`, or default `admin@writeflow.co` / `WriteflowAdmin2026!`).
  - Password updates are supported via `POST /api/admin/auth/change-password`.

---

## 2. Admin Shell & Navigation (`/admin`)

- **Login (`/admin/login`):** Dedicated Superadmin sign-in (`AdminLogin.page.jsx`).
- **Layout (`AdminLayout.component.jsx`):**
  - Styled consistently with Writeflow's Medium-inspired tokens (`bg-white`, `bg-grey`, `text-black`, `font-gelasio`, `[data-theme]` Light/Dark switching).
  - Features a **Hide Panel / Show Panel** collapsible sidebar toggle and balanced padding (`px-4 md:px-8`).

---

## 3. Overview & Platform Analytics (`/admin/dashboard`)

- **Endpoints:** `GET /api/admin/analytics/overview`, `GET /api/admin/analytics/growth`
- **Capabilities:**
  - Real-time KPIs: total users (7-day & 30-day growth), published stories vs drafts, total comments, series, and confirmed newsletter subscribers.
  - Recent user registrations table and top-performing stories ranked by reads and likes.

---

## 4. User Management & Account Controls (`/admin/users`)

- **Endpoints:** `GET /api/admin/users`, `GET /api/admin/users/:id`, `PUT /api/admin/users/:id/permissions`
- **Workflows:**
  - **Search & Paginate:** Search members by fullname, username, or email; inspect stories and read counts.
  - **Authoring Rights Toggle (`canPublish`):** Grant or restrict a user's `User.admin` authoring permission.
  - **Account Suspension (`isSuspended`):** Suspend or reactivate a user account. Suspended users are immediately blocked from email/password and Google OAuth sign-in (`403`). Every change is logged to `AdminLog`.

---

## 5. Content Moderation (`/admin/content`)

- **Endpoints:** `GET /api/admin/blogs`, `DELETE /api/admin/blogs/:blog_id`, `GET /api/admin/comments`, `DELETE /api/admin/comments/:id`
- **Workflows:**
  - Tabbed view for **Stories** (published & drafts) and **Comments**.
  - **Cascading Delete:** Deleting a blog cleans up its comments, notifications, and decrements author post counts; deleting a comment cleans up nested replies and notifications.

---

## 6. Platform Announcements (`/admin/announcements`)

- **Endpoints:** `GET /api/admin/announcements`, `POST /api/admin/announcements`, `PUT /api/admin/announcements/:id`, `DELETE /api/admin/announcements/:id`, plus public `GET /api/admin/announcements/active`
- **Workflows:**
  - Create, edit, toggle active state, and delete platform announcements with category (`feature`, `news`, `maintenance`, `update`), priority, optional start/expiration dates, and CTA links.
  - Active announcements appear immediately in `AnnouncementBanner` above the public navbar.

---

## 7. Email Template Studio (`/admin/templates`)

- **Endpoints:** `GET /api/admin/templates`, `POST /api/admin/templates`, `GET /api/admin/templates/:id`, `PUT /api/admin/templates/:id`, `DELETE /api/admin/templates/:id`
- **Built-In Templates:** Auto-seeds **Welcome Onboarding (Writeflow Light)** and **Weekly Editorial Digest (Writeflow Light)** into `email_templates` on startup.
- **Custom Template Workflow:**
  1. Click **New Custom Template** (or **Edit** on any custom template) to design HTML email templates with `{{name}}` and `{{unsubscribe_link}}` placeholders.
  2. Preview templates live inside an isolated `iframe` with slim 6px capsule scrollbars, or copy HTML to clipboard.
  3. Built-in automated templates in `backend-ts/services/email/templates/` (`welcome.html`, `weeklyDigest.html`) also follow the Writeflow Light Theme.

---

## 8. Newsletter & Campaign Management (`/admin/newsletter`)

- **Endpoints:**
  - Campaigns: `GET /api/admin/campaigns`, `POST /api/admin/campaigns`, `PUT /api/admin/campaigns/:id`, `DELETE /api/admin/campaigns/:id`, `POST /api/admin/campaigns/:id/send`
  - Subscribers: `GET /api/admin/subscribers`, `POST /api/admin/subscribers`, `PATCH /api/admin/subscribers/:id/status`, `DELETE /api/admin/subscribers/:id`, `GET /api/admin/subscribers/export`
- **Campaign Workflow:**
  1. **Compose / Edit:** Enter campaign title, description, subject line, and either pick a saved template from **Template Studio** or write custom HTML.
  2. **Audience Segmentation:** Choose between **All Confirmed Subscribers** (`all_subscribers`), **Subscribed Registered Users** (`active_users`), or **Admin Test Preview (Self)** (`test`).
  3. **IST Scheduling (`UTC+05:30`):** Save as `draft` or schedule for a future date/time in **Indian Standard Time** (`scheduledTimeIST` parsed explicitly with `+05:30` into canonical UTC for Node.js/Render).
  4. **Automated Scheduler (`jobs/campaignScheduler.ts`):** Polls every 60 seconds and dispatches due scheduled campaigns via **Veyron SMTP Gateway**.
  5. **Campaign Details & Manual Launch:** Click any campaign card to inspect delivery stats, preview the email, edit, or click **Launch Campaign Now**.
  6. **Dynamic Placeholders:** `dispatchCampaignCore` substitutes `{{name}}`, `{{username}}`, and `{{unsubscribe_link}}` per recipient before sending.
- **Subscriber Management:** Manually add subscribers, toggle `subscribed` / `unsubscribed`, delete records, or export the full list as `writeflow-subscribers.csv`.

---

## 9. System Telemetry, Audit Logs & User Activity Monitor

### A. System Telemetry (`/admin/system`, `GET /api/admin/system/health`)
- Displays live MongoDB Atlas connection state, **Veyron SMTP Gateway** reachability ping (`/api/v1/health`), Node.js version, platform, uptime, and memory usage (`heapUsed`, `heapTotal`, `RSS`).

### B. Admin Audit Logs (`/admin/logs`, `GET /api/admin/logs`)
- Displays the immutable `AdminLog` trail (logins, permission updates, suspensions, content deletions, announcement edits, campaign launches, scheduled executions) with category filter and search.

### C. User Activity Monitor (`/admin/user-activity`, `GET /api/admin/user-activity`)
- Powered by `UserActivityLog` (`user_activity_logs` collection) and non-blocking `logUserActivity()` instrumentation across user controllers.
- **Tracked Events:** `USER_SIGNUP`, `USER_LOGIN`, `USER_LOGIN_GOOGLE`, `USER_LOGIN_FAILED`, `USER_LOGIN_BLOCKED`, `USER_LOGOUT`, `USER_PASSWORD_CHANGED`, `PROFILE_UPDATED`, `PROFILE_IMAGE_UPDATED`, `BLOG_CREATED`, `BLOG_UPDATED`, `BLOG_DRAFT_SAVED`, `BLOG_LIKED`, `COMMENT_ADDED`, `REPLY_ADDED`, `COMMENT_DELETED`, `SERIES_*`, `THREAD_*`, `JOURNAL_*`, `AI_TITLE_GENERATED`, `MEDIA_UPLOAD_REQUESTED`, `NEWSLETTER_SUBSCRIBED`, `NEWSLETTER_UNSUBSCRIBED`.
- **Multi-Filter Controls:**
  - Filter simultaneously by **Category** (`auth`, `profile`, `blog`, `engagement`, `series`, `thread`, `journal`, `media`, `ai`, `newsletter`), **Action**, **Status** (`success` / `failed`), **Date Range** (`from` / `to`), **Text Search** (username, email, IP, summary, targetId), or click any `@username` to isolate that single user's timeline.
  - Click **Inspect** on any row to view IP address, User-Agent, and full JSON metadata.
