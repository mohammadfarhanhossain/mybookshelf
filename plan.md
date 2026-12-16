# MyBookshelf Development Plan

MyBookshelf is the social reading platform: a reader's Facebook combined with a personal library, reading journal, book discovery, and lending network.

## Product goals

- Let readers catalogue books, collections, wishlist, and bookmarks.
- Track reading journeys, sessions, thoughts, and reviews.
- Build profiles, follows, feed posts, comments, mentions, clubs, and notifications.
- Support lending and borrowing with clear ownership and request states.
- Connect the catalogue to book discovery and purchase links.
- Add AI recommendations and reading insights with grounded book data.

## Parallel implementation tracks

### Track A — Foundation and quality

- Run typecheck, lint, tests, and production build.
- Audit authentication, middleware, server actions, and RLS.
- Establish loading, error, empty, and mobile states.
- Keep database migrations additive and documented.

### Track B — Library and reading journeys

- Verify add/edit/delete book flows and ISBN lookup.
- Verify collections, wishlist, bookmarks, and ownership.
- Complete reading journey/session/thought/review lifecycle.
- Add useful reading statistics and timeline views.

### Track C — Social reader network

- Profiles, friends/follows, feed, posts, comments, and mentions.
- Book clubs and club membership permissions.
- Notifications for social and reading events.
- Direct messaging with presence, typing, and read states.

### Track D — Lending and commerce

- Lending request state machine: requested → accepted → lent → returned/cancelled.
- Ownership and privacy rules for books.
- Catalogue selection and purchase links.
- Audit events for lending and moderation.

### Track E — AI and data engineering

- Build normalized book entities from Open Library/Google Books and future sources.
- Add deduplication and ISBN/entity matching.
- Add grounded recommendations and explainable reading insights.
- Add scheduled ingestion, retries, freshness tracking, and observability.

### Track F — Delivery and operations

- Local development setup and environment validation.
- CI checks for typecheck, lint, tests, and build.
- Preview deployment and production deployment documentation.
- Backups, migration discipline, rate limits, logging, and security review.

## Working order

1. Baseline checks and route inventory.
2. Auth, RLS, and database consistency.
3. Library and reading journeys.
4. Social feed and notifications.
5. Lending/borrowing and catalogue purchase links.
6. AI recommendations and data pipelines.
7. Performance, security, deployment, and mobile polish.

## Definition of done

- Feature works on desktop and mobile.
- Authenticated and unauthorized behavior is tested.
- Loading/error/empty states exist.
- Server-side authorization and RLS are enforced.
- Tests/typecheck/lint/build pass.
- The feature is documented here with its migration and deployment notes.
