# MyBookshelf implementation status

## Neon-backed

- Authentication/session: `users`, `profiles`, `sessions`, JWT cookie in `src/lib/auth/session.ts`.
- Personal library: `books`, Neon queries in the dashboard and `src/app/actions/book.ts`.
- BoiPoka catalogue picker: `/api/boipoka` and `BoipokaBookPicker`.
- Shared eLibrary: `src/app/dashboard/elibrary/page.tsx`.
- Book requests: `library_requests`, `/dashboard/requests`.
- Reading: `reading_journeys`, `reading_sessions`, `reading_thoughts`; journey lifecycle, quick notes, and reading-session list/stats/delete actions use Neon.
- Basic social feed schema: posts, comments, likes and bookmarks.

## Migration in progress

- Collections: Neon tables, actions, and pages are switched and verified.
- Notifications: list/read/create actions use Neon.
- Wishlist: dashboard read path uses Neon.
- Connections: core actions use Neon; some legacy social helpers remain.
- Messages: conversations, participants, messages and core actions use Neon.
- Lending: direct lending and borrow-request lifecycle use Neon.
- Reviews: book reviews, reading thoughts and transaction reviews use Neon.
- Feed: post CRUD, visibility filtering, likes, bookmarks, reposts, comments and comment likes use Neon.
- Remaining: `src/app/actions/book.ts` still has legacy book-add/edit/import-request paths; `social.ts` still has friend/follow mutations, block/profile aggregate and legacy activity helpers; book edit page, dashboard layout, upload adapter, discover and a few user tabs still need cleanup. AI, settings, import, journey/session reads and book detail are now Neon-backed.

Each remaining feature needs its Neon table, constraints, server actions, page queries and smoke test; this is being done feature-by-feature to preserve permissions and user data.
