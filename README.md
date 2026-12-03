# DocFlow

A full-stack document upload and approval workflow. Employees upload company documents. Each upload appears in the directory straight away as **Awaiting approval**. Approvers then approve it, or reject it with a reason the uploader can see. Statuses and notifications update automatically.

![Document directory](docs/directory.png)

## Features

- **JWT authentication** with bcrypt-hashed passwords and three roles: employee, approver and admin
- **Upload and review workflow**: an upload is *pending* until a reviewer decides on it. Rejecting requires a written reason.
- **Clear visibility rules**: approved documents are visible to everyone. Pending, rejected and archived documents, earlier versions and activity are visible only to their uploader and to approvers.
- **Separation of duties**: approvers can't review their own uploads, and a decision can't be overwritten (concurrent reviews return `409`)
- **Resubmission and version history**: the uploader of a rejected document can upload a corrected version with a note on what changed. It goes back to the review queue, and every earlier version is kept with its decision, reason and file.
- **Activity log and archiving**: each document has a timeline of who uploaded, reviewed, resubmitted, archived or restored it. Uploaders and admins can archive a document to take it out of circulation without deleting anything, and restore it later.
- **Admin screen**: change roles, deactivate and reactivate accounts (which signs the person out at once), add, rename and delete folders, and browse an organisation-wide audit trail.
- **Live updates**: a server-sent-events stream pushes notifications and "documents changed" signals, so lists and the bell update without a reload. The stream carries no document data, and the client falls back to polling while disconnected. Email delivery goes through a pluggable mailer (logged to the console by default).
- **In-browser preview**: PDFs, images and text files open in a preview, including earlier versions. Files are fetched with the user's token and shown from `blob:` URLs, so they never sit at a shareable address.
- **Safe file handling**: a type allow-list, a 10 MB limit and random file names on disk. Failed uploads are cleaned up, and downloads are permission-checked.
- **Responsive UI**: React and Tailwind, with a sticky header. The notification dropdown is capped to the viewport and never overlaps page content on desktop or mobile.
- **Schema migrations**: existing databases are upgraded in place on start-up, and history for existing documents is rebuilt into the audit log.
- **Tested**: an integration test suite (Node test runner and Supertest) covers authentication, permissions, visibility, the full review flow, resubmission, archiving, the admin API and the live event stream.

| Review with reason | Mobile |
|---|---|
| ![Review](docs/review.png) | ![Mobile](docs/mobile.png) |

## Tech stack

| Layer | Tools |
|---|---|
| Front end | React 18, React Router, Tailwind CSS 4, Vite |
| Back end | Node.js 22, Express 5, Zod validation, Multer, Helmet |
| Auth | JSON Web Tokens, bcrypt |
| Data | SQLite (built-in `node:sqlite`), parameterised SQL with transactions |
| Testing | `node:test`, Supertest |

## Getting started

You need Node.js 22.13 or later.

```bash
npm run setup        # install server and client dependencies
npm run dev:server   # API on http://localhost:4000 (demo data loads on first run)
npm run dev:client   # in a second terminal: UI on http://localhost:5173
```

On the sign-in page, click **Approver**, **Employee** or **Admin** to use a demo account (password `Demo1234!`). To try the whole workflow, upload a document as the employee, then sign in as the approver to review it.

```bash
npm test             # run the API test suite
npm run seed --prefix server   # reset demo data
```

### Production build

```bash
npm run build                      # builds the React app into client/dist
NODE_ENV=production JWT_SECRET=<long random string> npm start
```

The API serves the built front end from the same origin. See `server/.env.example` for all settings. Secrets are read from environment variables and are never committed.

## API

| Method | Endpoint | Who | Description |
|---|---|---|---|
| POST | `/api/auth/register` | public | Create an employee account |
| POST | `/api/auth/login` | public | Returns `{ token, user }` |
| GET | `/api/auth/me` | signed in | Current user |
| GET | `/api/documents?status=&folder=&q=&mine=` | signed in | Visible documents |
| GET | `/api/documents/stats` | signed in | Counts by status |
| POST | `/api/documents` | signed in | Multipart upload (`file`, `title`, `folder`, `description`) |
| GET | `/api/documents/:id/download` | signed in | Download, if visible to you |
| POST | `/api/documents/:id/approve` | approver | Approve a pending document |
| POST | `/api/documents/:id/reject` | approver | Reject a pending document; body: `{ "reason": "..." }` |
| POST | `/api/documents/:id/resubmit` | uploader | Upload a new version of a rejected document (`file`, optional `note`) |
| GET | `/api/documents/:id/versions` | uploader, approver | Every version with its decision |
| GET | `/api/documents/:id/versions/:n/download` | uploader, approver | Download a specific version |
| GET | `/api/documents/:id/activity` | uploader, approver | Timeline of events for one document |
| POST | `/api/documents/:id/archive`, `/restore` | uploader, admin | Archive or restore a document |
| GET | `/api/documents?archived=true` | signed in | Archived documents you can see |
| GET | `/api/notifications` | signed in | `{ unread, items }` |
| POST | `/api/notifications/:id/read`, `/read-all` | signed in | Mark as read |
| GET | `/api/events` | signed in | Server-sent events: `notification`, `documents`, `folders`, `account` |
| GET | `/api/admin/users` | admin | Users with roles, status and document counts |
| PATCH | `/api/admin/users/:id` | admin | `{ role?, isActive? }` (not your own account) |
| GET, POST | `/api/admin/folders` | admin | List folders, or create one: `{ name }` |
| PATCH, DELETE | `/api/admin/folders/:id` | admin | Rename (moves its documents), or delete if empty |
| GET | `/api/admin/activity?type=&offset=` | admin | Audit trail, 50 per page; `type` is `document`, `user` or `folder` |

## Project structure

```
server/
  src/app.js              Express app factory (dependencies injected for tests)
  src/db.js               schema and numbered migrations (PRAGMA user_version)
  src/routes/             auth, documents, notifications, events, admin
  src/services/           notifier (in-app and email), audit log, live event hub
  test/                   integration tests, one file per area
client/
  src/pages/              Login, Documents (directory, my uploads, review queue, archive), Admin
  src/components/         Layout, NotificationBell, UploadModal, DocumentDrawer, FilePreview,
                          VersionHistory, ResubmitForm, ActivityTimeline, admin/ panels
  src/lib/                API client, auth context, live event stream
```

## Roadmap

- Store uploads in S3 or Azure Blob Storage
- Share live events across several server instances (for example Redis pub/sub)
- Password reset and admin-created accounts

---

Built by **Onele Nongindzi**: [LinkedIn](https://linkedin.com/in/onele-nongindzi-a27683321) · [GitHub](https://github.com/Onele-Nongindzi)
