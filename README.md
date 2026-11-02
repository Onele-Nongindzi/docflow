# DocFlow

A full-stack document upload and approval workflow. Employees upload company documents. Each upload appears in the directory straight away as **Awaiting approval**. Approvers then approve it, or reject it with a reason the uploader can see. Statuses and notifications update automatically.

![Document directory](docs/directory.png)

## Features

- **JWT authentication** with bcrypt-hashed passwords and three roles: employee, approver and admin
- **Upload and review workflow**: an upload is *pending* until a reviewer decides on it. Rejecting requires a written reason.
- **Clear visibility rules**: approved documents are visible to everyone. Pending and rejected documents are visible only to their uploader and to approvers.
- **Separation of duties**: approvers can't review their own uploads, and a decision can't be overwritten (concurrent reviews return `409`)
- **Notifications**: approvers are notified of new submissions, and uploaders are notified of each decision. The notification bell polls in the background and refreshes the document list when something changes. Email delivery goes through a pluggable mailer (logged to the console by default).
- **Safe file handling**: a type allow-list, a 10 MB limit and random file names on disk. Failed uploads are cleaned up, and downloads are permission-checked.
- **Responsive UI**: React and Tailwind, with a sticky header. The notification dropdown is capped to the viewport and never overlaps page content on desktop or mobile.
- **Tested**: an integration test suite (Node test runner and Supertest) covers authentication, permissions, visibility and the full review flow.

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
| GET | `/api/notifications` | signed in | `{ unread, items }` |
| POST | `/api/notifications/:id/read`, `/read-all` | signed in | Mark as read |

## Project structure

```
server/
  src/app.js              Express app factory (dependencies injected for tests)
  src/routes/             auth, documents, notifications
  src/services/notifier.js  in-app and email notifications
  test/api.test.js        integration tests
client/
  src/pages/              Login, Documents (directory, my uploads, review queue)
  src/components/         Layout, NotificationBell, UploadModal, DocumentDrawer
```

## Roadmap

- Admin screen for promoting users to approver
- Version history when a rejected document is resubmitted
- Server-sent events instead of polling for notifications
- Store uploads in S3 or Azure Blob Storage

---

Built by **Onele Nongindzi**: [LinkedIn](https://linkedin.com/in/onele-nongindzi-a27683321) · [GitHub](https://github.com/Onele-Nongindzi)
