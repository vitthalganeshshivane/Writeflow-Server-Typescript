# Writeflow — Platform Features & User Workflows

This document covers every user-facing feature and end-to-end workflow across the Writeflow platform (`frontend` + `backend-ts`).

---

## 1. Authentication, Sessions & Account Management

### Supported Sign-In Methods
- **Email & Password (`/signup`, `/signin`):**
  - Validates fullname, email, and strong password (`passwordRegex`).
  - Passwords are hashed with `bcrypt` (`10` salt rounds); generates unique usernames automatically.
  - Issues a `14d` JWT (`{ id, admin }`) stored in `sessionStorage` under `"user"`.
- **Google OAuth (`/google-auth`):**
  - Verifies Firebase ID tokens via `firebase-admin` on the backend (`POST /api/auth/google-auth`).
  - Upgrades Google profile avatars (`s96-c` → `s384-c`) and triggers the Writeflow Light Theme welcome email for first-time users.
- **Synchronous Session Hydration:**
  - `App.jsx` initializes `userAuth` synchronously from `sessionStorage` via `getInitialUserAuth()`, preventing hard-refresh redirects on protected routes (`/editor`, `/studio/:journal_id`, `/dashboard/*`, `/settings/*`).
- **Account Suspension Enforcement:**
  - If `User.isSuspended === true`, both password and Google sign-in return `403` and log `USER_LOGIN_BLOCKED`.
- **Password Change & Logout:**
  - `/settings/change-password` (`POST /api/auth/change-password`) updates password for non-Google accounts.
  - Signing out calls `POST /api/auth/logout` (logging `USER_LOGOUT` to `user_activity_logs`) and clears `sessionStorage`.

---

## 2. Long-Form Blogging & Editor.js Studio

- **Editor (`/editor`, `/editor/:blog_id`):**
  - Powered by `@editorjs/editorjs` with support for `header`, `paragraph`, `list`, `quote`, `code`, `table`, `delimiter`, `warning`, `embed` (YouTube), `image` (S3 direct upload via pre-signed URL or URL), `marker`, and `inlineCode`.
  - **Banner Upload:** Direct browser-to-S3 upload via `GET /api/upload/get-upload-url` (requires `Authorization: Bearer <token>`).
  - **2-Minute Background Autosave & Drafts:** Writers can save drafts (`draft: true`) or publish (`draft: false`).
  - **Featured Star:** Authors/admins can mark standout stories as Featured (`POST /api/blog/toggle-featured`).
- **AI Title Muse (`POST /api/agent/title`):**
  - Integrated in the blog editor (`slash`, `ghost`, and `suggest` modes) supporting **Groq**, **Gemini**, and **NVIDIA** models.

---

## 3. Book & Diary Studio + 3D Flipbook Reader

Completely isolated from `Blog` and `Series` using dedicated MongoDB collections (`journals`, `journal_entries`, `journal_vaults`) so private diaries and manuscripts never leak into public blog feeds or metrics.

### A. Library Dashboard (`/dashboard/library`)
- Accessible from **Dashboard → Books & Diaries**.
- **Two Modes:**
  - **Book Manuscripts (`type: "book"`):** Ordered chapters, optional Part/Act labels, genre, synopsis, cover image, and target word-count goal bar.
  - **Personal Diaries (`type: "diary"`):** Chronological entries indexed by local calendar date (`entryDate: "YYYY-MM-DD"`, preventing UTC midnight day-shifts) and optional mood tags (`calm`, `focused`, `grateful`, `happy`, `reflective`, `tired`, `anxious`).
- **Visibility Controls:**
  - `private` (default — strictly visible only to the owner).
  - `unlisted` (accessible via unique `shareToken` link `/book/:journal_id?token=...` for beta readers).
  - `public` (published on the Writeflow Bookshelf `/books`).

### B. Vault PIN Security (`JournalVault`)
- Users can configure a **4–16 character Vault PIN** (`POST /api/journal/vault/set-pin`), stored as a `bcrypt` hash.
- **Brute-Force Lockout:** 5 consecutive wrong PIN attempts lock Vault verification for 5 minutes.
- **Short-Lived Vault Session:** `POST /api/journal/vault/verify` issues a 2-hour scoped `x-vault-token` JWT stored in `sessionStorage` (`writeflow_vault_token`).
- **Password Recovery:** Forgotten PINs can be reset via `POST /api/journal/vault/reset` after verifying the user's Writeflow account password.

### C. A4 Print-Layout Writing Studio (`/studio/:journal_id`)
- **Fixed A4 Sheet Dimensions:** `794px` width (`max-w-[794px]`, `min-h-[1123px]`) with book-style margins (`px-8 sm:px-16 py-12 sm:py-16`).
- **Automatic A4 Page-Break Guides:** A `ResizeObserver` tracks editor height and renders visual `A4 Page 2`, `A4 Page 3`, ... guides automatically as content grows, keeping Editor.js flat and cursor-stable across page boundaries.
- **3-Second Debounced Autosave:** Automatically saves chapters/entries to MongoDB and updates parent `totalWords` and `totalEntries` on the server.
- **Chapter Ordering & Settings:** Move chapters up/down (`PUT /api/journal/:journal_id/reorder`), upload/change/remove book cover images via S3, toggle draft status per chapter, and adjust visibility/Vault lock in Settings.

### D. 3D Corner-Peel Flipbook Reader (`/book/:journal_id` & `/books`)
- **Auto-Pagination Engine (`paginateJournalIntoPages`):** Splits variable-length chapters/entries into balanced fixed-height book pages (Page 1: Cover, Page 2: clickable Table of Contents, Pages 3..N: paginated content with orphan-heading prevention).
- **Corner-Peel & Paper-Fold Physics (`StPageFlip` / `page-flip`):** Isolated in a non-React host container inside Writeflow's `rounded-2xl` book frame with center spine depth gradient. Users can grab and drag any top or bottom corner to fold pages diagonally, click Prev/Next, or use `←` / `→` keyboard arrows.
- **3-Layer Procedural Web Audio (`playPageFlipSound`):** Synthesizes an initial paper-edge snap (`0–45ms`), modulated aerodynamic sweep (`1100→3200→750Hz`), and subtle landing thud (`165→48Hz`) with a Mute/Sound toggle.
- **Export & Print:**
  - **Markdown (`.md`) Export:** `GET /api/journal/:journal_id/export/markdown` downloads the full book or diary formatted in Markdown.
  - **Print / Save as PDF:** Clean `@media print` full-manuscript layout built into `/book/:journal_id`.

---

## 4. Series & Playlists

- **Manage Series (`/dashboard/series`):** Authors group published blogs into ordered episodic tracks (`Series` model with `blogs[]` array).
- **Series Reader (`/series/:series_id`):** Displays series catalog, episode order, next/previous chapter navigation inside `/blog/:blog_id`, and bookmarking (`toggleFavoriteSeries`).

---

## 5. Threads (Micro-Blogging)

- **Threads Feed & Composer (Homepage "Threads" tab):**
  - Short-form reflections with image uploads, YouTube embeds, `@username` mentions, drafts (`GET /api/thread/my-drafts`), likes, and deletion.

---

## 6. Social Reading, Discovery & Notifications

- **Landing & Discovery:** Editorial showcase at `/`, **The Odyssey** (`/odyssey`), live **Stories Feed** (`/stories`, `/feed`) with tag filtering and trending blogs, and search (`/search/:query`).
- **Blog Reader (`/blog/:blog_id`):** Automatic reading time calculation, interactive Table of Contents from headings, Featured/Series badges, likes, nested multi-level comments & replies, and Similar Blogs.
- **Notifications (`/dashboard/notifications`):** Unread indicator in navbar (`POST /api/notification/new-notification`) tracking likes, comments, and replies.
- **Public Profiles (`/user/:id`):** Displays author bio, avatar, social links, published stories, and created series.

---

## 7. Newsletter Opt-In/Out & Platform Announcements

- **Newsletter Subscription (`NewsletterBox`):** Embedded on Landing Page pre-footer, Stories sidebar/mobile footer, and Blog post footers (`POST /api/newsletter/subscribe` with duplicate-safe reactivation and unique `unsubscribeToken`).
- **One-Click Unsubscribe (`/unsubscribe?token=...`):** Verifies token via `GET /api/newsletter/unsubscribe` and updates subscriber status cleanly.
- **Live Platform Announcements (`AnnouncementBanner`):** Fetches active announcements (`GET /api/admin/announcements/active`) and renders a dismissible banner above the navbar.
