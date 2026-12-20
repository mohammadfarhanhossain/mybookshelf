import {
    pgTable,
    uuid,
    text,
    varchar,
    integer,
    numeric,
    real,
    boolean,
    timestamp,
    jsonb,
    unique,
    index,
} from 'drizzle-orm/pg-core'

// 0. Users Table (Core Auth for Neon)
export const users = pgTable('users', {
    id: uuid('id').defaultRandom().primaryKey(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash'),
    name: text('name'),
    avatarUrl: text('avatar_url'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
    index('idx_users_email').on(table.email),
])

// 0b. Sessions Table (for Neon Session Management)
export const sessions = pgTable('sessions', {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    token: text('token').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
    index('idx_sessions_token').on(table.token),
    index('idx_sessions_user').on(table.userId),
])

// 0c. OAuth Accounts Table (Google, GitHub)
export const oauthAccounts = pgTable('oauth_accounts', {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    provider: varchar('provider', { length: 32 }).notNull(),
    providerAccountId: text('provider_account_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
    unique('unq_provider_account').on(table.provider, table.providerAccountId),
])

// 1. Profiles Table
export const profiles = pgTable('profiles', {
    id: uuid('id').primaryKey(),
    email: text('email').notNull(),
    username: text('username').notNull().unique(),
    fullName: text('full_name'),
    profilePicture: text('profile_picture'),
    bio: text('bio'),
    location: text('location'),
    latitude: numeric('latitude'),
    longitude: numeric('longitude'),
    favoriteGenre: text('favorite_genre'),
    // Optional contact details so lenders/borrowers can reach each other.
    whatsappNumber: text('whatsapp_number'),
    facebookUrl: text('facebook_url'),
    yearlyGoal: integer('yearly_goal').default(12),
    currentYearCount: integer('current_year_count').default(0),
    profileVisibility: varchar('profile_visibility', { length: 32 }).default('public'),
    showReadingActivity: boolean('show_reading_activity').default(true),
    showLendingHistory: boolean('show_lending_history').default(true),
    showCollections: boolean('show_collections').default(true),
    allowMessagesFrom: varchar('allow_messages_from', { length: 32 }).default('everyone'),
    favoriteAuthors: text('favorite_authors').array(),
    readingInterests: text('reading_interests').array(),
    emailNotifications: boolean('email_notifications').default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
    index('idx_profiles_username').on(table.username),
])

// 2. Books Table
export const books = pgTable('books', {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    author: text('author').notNull(),
    isbn: varchar('isbn', { length: 32 }),
    publisher: text('publisher'),
    publicationYear: integer('publication_year'),
    pages: integer('pages'),
    genre: text('genre'),
    description: text('description'),
    format: varchar('format', { length: 32 }).default('paperback'),
    condition: varchar('condition', { length: 32 }).default('good'),
    language: text('language'),
    ownershipStatus: varchar('ownership_status', { length: 32 }).default('owned').notNull(),
    readingStatus: varchar('reading_status', { length: 32 }).default('want_to_read').notNull(),
    currentPage: integer('current_page').default(0),
    readingStartedAt: timestamp('reading_started_at', { withTimezone: true }),
    readingFinishedAt: timestamp('reading_finished_at', { withTimezone: true }),
    lendingStatus: varchar('lending_status', { length: 32 }).default('available'),
    rating: integer('rating'),
    review: text('review'),
    coverImage: text('cover_image'),
    tags: text('tags').array(),
    isFavorite: boolean('is_favorite').default(false).notNull(),
    purchaseDate: timestamp('purchase_date', { withTimezone: true }),
    purchasePrice: numeric('purchase_price'),
    purchaseLocation: text('purchase_location'),
    purchaseCurrency: varchar('purchase_currency', { length: 8 }),
    purchaseLink: text('purchase_link'),
    borrowedOwnerName: text('borrowed_owner_name'),
    borrowedOwnerUserId: uuid('borrowed_owner_user_id'),
    borrowedBorrowDate: timestamp('borrowed_borrow_date', { withTimezone: true }),
    borrowedDueDate: timestamp('borrowed_due_date', { withTimezone: true }),
    borrowedReturnDate: timestamp('borrowed_return_date', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
    index('idx_books_user_id').on(table.userId),
    index('idx_books_status').on(table.readingStatus),
])

// Book add requests: a reader borrowed a book from another user whose shelf
// does not contain it yet, so the owner is asked to add it.
export const bookAddRequests = pgTable('book_add_requests', {
    id: uuid('id').defaultRandom().primaryKey(),
    requesterId: uuid('requester_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    ownerId: uuid('owner_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    bookTitle: text('book_title').notNull(),
    bookAuthor: text('book_author'),
    bookIsbn: text('book_isbn'),
    bookCoverImage: text('book_cover_image'),
    bookPublisher: text('book_publisher'),
    bookFormat: varchar('book_format', { length: 32 }),
    requesterBookId: uuid('requester_book_id').references(() => books.id, { onDelete: 'set null' }),
    ownerBookId: uuid('owner_book_id').references(() => books.id, { onDelete: 'set null' }),
    status: varchar('status', { length: 24 }).default('pending').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
    index('idx_book_add_requests_owner').on(table.ownerId, table.status),
])

// 3. Reading Journeys Table
export const readingJourneys = pgTable('reading_journeys', {
    id: uuid('id').defaultRandom().primaryKey(),
    bookId: uuid('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    status: varchar('status', { length: 32 }).default('active').notNull(),
    visibility: varchar('visibility', { length: 32 }).default('public').notNull(),
    sessionName: text('session_name'),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    rating: integer('rating'),
    review: text('review'),
    abandonReason: text('abandon_reason'),
    isHiddenByOwner: boolean('is_hidden_by_owner').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
    index('idx_journeys_user_book').on(table.userId, table.bookId),
])

// 4. Reading Sessions Table
export const readingSessions = pgTable('reading_sessions', {
    id: uuid('id').defaultRandom().primaryKey(),
    bookId: uuid('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    journeyId: uuid('journey_id').references(() => readingJourneys.id, { onDelete: 'cascade' }),
    startPage: integer('start_page'),
    endPage: integer('end_page'),
    pagesRead: integer('pages_read').default(0).notNull(),
    durationMinutes: integer('duration_minutes').default(0),
    notes: text('notes'),
    sessionDate: timestamp('session_date', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
    index('idx_sessions_user_journey').on(table.userId, table.journeyId),
])

// 5. Reading Thoughts Table
export const readingThoughts = pgTable('reading_thoughts', {
    id: uuid('id').defaultRandom().primaryKey(),
    bookId: uuid('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    journeyId: uuid('journey_id').references(() => readingJourneys.id, { onDelete: 'cascade' }),
    pageNumber: integer('page_number'),
    thought: text('thought').notNull(),
    noteType: varchar('note_type', { length: 32 }).default('quick_note'),
    isStarred: boolean('is_starred').default(false),
    isSpoiler: boolean('is_spoiler').default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
    index('idx_thoughts_journey').on(table.journeyId),
])

// 6. Posts Table
export const posts = pgTable('posts', {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    bookId: uuid('book_id').references(() => books.id, { onDelete: 'set null' }),
    content: text('content').notNull(),
    visibility: varchar('visibility', { length: 32 }).default('public').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
    index('idx_posts_user_created').on(table.userId, table.createdAt),
])

// 7. Post Comments Table
export const postComments = pgTable('post_comments', {
    id: uuid('id').defaultRandom().primaryKey(),
    postId: uuid('post_id').notNull().references(() => posts.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    content: text('content').notNull(),
    parentId: uuid('parent_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
})
export const postCommentLikes = pgTable('post_comment_likes', {
    id: uuid('id').defaultRandom().primaryKey(), commentId: uuid('comment_id').notNull().references(() => postComments.id, { onDelete: 'cascade' }), userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }), createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [unique('unq_comment_user_like').on(table.commentId, table.userId)])

// 8. Post Likes Table
export const postLikes = pgTable('post_likes', {
    id: uuid('id').defaultRandom().primaryKey(),
    postId: uuid('post_id').notNull().references(() => posts.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
    unique('unq_post_user_like').on(table.postId, table.userId),
])

// 9. Post Bookmarks Table
export const postBookmarks = pgTable('post_bookmarks', {
    id: uuid('id').defaultRandom().primaryKey(),
    postId: uuid('post_id').notNull().references(() => posts.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
    unique('unq_post_user_bookmark').on(table.postId, table.userId),
])

// 10. Post Reposts Table
export const postReposts = pgTable('post_reposts', {
    id: uuid('id').defaultRandom().primaryKey(),
    originalPostId: uuid('original_post_id').notNull().references(() => posts.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    quote: text('quote'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
    unique('unq_post_user_repost').on(table.originalPostId, table.userId),
])

// 11. Notifications Table
export const notifications = pgTable('notifications', {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    type: varchar('type', { length: 32 }).notNull(),
    title: text('title').notNull(),
    message: text('message'),
    link: text('link'),
    isRead: boolean('is_read').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
    index('idx_notifications_user').on(table.userId, table.createdAt),
])

// 12. AI Usage Table
export const aiUsage = pgTable('ai_usage', {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    feature: text('feature').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
    index('idx_ai_usage_user_date').on(table.userId, table.createdAt),
])

// 13. AI Insights Cache Table
export const aiInsights = pgTable('ai_insights', {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerId: uuid('owner_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    refId: text('ref_id').notNull(),
    content: jsonb('content').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
    unique('unq_ai_insights_owner_kind_ref').on(table.ownerId, table.kind, table.refId),
])

// Requests for books discovered in the shared eLibrary catalogue.
export const libraryRequests = pgTable('library_requests', {
    id: uuid('id').defaultRandom().primaryKey(),
    requesterId: uuid('requester_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    ownerId: uuid('owner_id').references(() => profiles.id, { onDelete: 'cascade' }),
    bookId: uuid('book_id').references(() => books.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    author: text('author').notNull(),
    status: varchar('status', { length: 24 }).default('open').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [index('idx_library_requests_requester').on(table.requesterId)])

export const collections = pgTable('collections', {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    isPublic: boolean('is_public').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [unique('unq_collection_user_name').on(table.userId, table.name)])

export const collectionBooks = pgTable('collection_books', {
    id: uuid('id').defaultRandom().primaryKey(),
    collectionId: uuid('collection_id').notNull().references(() => collections.id, { onDelete: 'cascade' }),
    bookId: uuid('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [unique('unq_collection_book').on(table.collectionId, table.bookId)])

export const friendships = pgTable('friendships', {
    id: uuid('id').defaultRandom().primaryKey(),
    requesterId: uuid('requester_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    addresseeId: uuid('addressee_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    status: varchar('status', { length: 24 }).default('pending').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
    unique('unq_friendship_pair').on(table.requesterId, table.addresseeId),
    index('idx_friendships_addressee_status').on(table.addresseeId, table.status),
])

export const follows = pgTable('follows', {
    id: uuid('id').defaultRandom().primaryKey(),
    followerId: uuid('follower_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    followingId: uuid('following_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [unique('unq_follow_pair').on(table.followerId, table.followingId)])

export const conversations = pgTable('conversations', {
    id: uuid('id').defaultRandom().primaryKey(), title: text('title'), isGroup: boolean('is_group').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(), updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
})
export const conversationParticipants = pgTable('conversation_participants', {
    id: uuid('id').defaultRandom().primaryKey(), conversationId: uuid('conversation_id').notNull().references(() => conversations.id, { onDelete: 'cascade' }), userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }), lastReadAt: timestamp('last_read_at', { withTimezone: true }),
}, (table) => [unique('unq_conversation_user').on(table.conversationId, table.userId)])
export const messages = pgTable('messages', {
    id: uuid('id').defaultRandom().primaryKey(), conversationId: uuid('conversation_id').notNull().references(() => conversations.id, { onDelete: 'cascade' }), senderId: uuid('sender_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }), content: text('content').notNull(), messageType: varchar('message_type', { length: 32 }).default('text').notNull(), attachmentUrl: text('attachment_url'), bookId: uuid('book_id').references(() => books.id, { onDelete: 'set null' }), borrowRequestId: uuid('borrow_request_id'), isEdited: boolean('is_edited').default(false).notNull(), createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(), updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [index('idx_messages_conversation_created').on(table.conversationId, table.createdAt)])

export const lendings = pgTable('lendings', {
    id: uuid('id').defaultRandom().primaryKey(), bookId: uuid('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }), ownerId: uuid('owner_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }), borrowerName: text('borrower_name').notNull(), borrowerEmail: text('borrower_email'), dueDate: timestamp('due_date', { withTimezone: true }), notes: text('notes'), status: varchar('status', { length: 24 }).default('active').notNull(), lentAt: timestamp('lent_at', { withTimezone: true }).defaultNow().notNull(), returnDate: timestamp('return_date', { withTimezone: true }),
}, (table) => [index('idx_lendings_owner_book').on(table.ownerId, table.bookId)])
export const borrowRequests = pgTable('borrow_requests', {
    id: uuid('id').defaultRandom().primaryKey(), bookId: uuid('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }), ownerId: uuid('owner_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }), borrowerId: uuid('borrower_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }), proposedDuration: integer('proposed_duration').notNull(), exchangeMethod: varchar('exchange_method', { length: 24 }).notNull(), meetupLocation: text('meetup_location'), borrowerMessage: text('borrower_message'), urgency: varchar('urgency', { length: 16 }).default('casual').notNull(), status: varchar('status', { length: 24 }).default('pending').notNull(), dueDate: timestamp('due_date', { withTimezone: true }), counterDuration: integer('counter_duration'), counterMessage: text('counter_message'), createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(), respondedAt: timestamp('responded_at', { withTimezone: true }),
}, (table) => [index('idx_borrow_requests_owner_status').on(table.ownerId, table.status), index('idx_borrow_requests_borrower').on(table.borrowerId)])
export const bookReviews = pgTable('book_reviews', {
    id: uuid('id').defaultRandom().primaryKey(), bookId: uuid('book_id').notNull().references(() => books.id, { onDelete: 'cascade' }), userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }), rating: integer('rating').notNull(), title: text('title'), reviewText: text('review_text'), containsSpoilers: boolean('contains_spoilers').default(false).notNull(), wouldRecommend: varchar('would_recommend', { length: 12 }), isPublic: boolean('is_public').default(true).notNull(), favoriteQuotes: text('favorite_quotes').array(), createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(), updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [index('idx_book_reviews_book_user').on(table.bookId, table.userId)])
export const transactionReviews = pgTable('transaction_reviews', {
    id: uuid('id').defaultRandom().primaryKey(), borrowRequestId: uuid('borrow_request_id').notNull().references(() => borrowRequests.id, { onDelete: 'cascade' }), reviewerId: uuid('reviewer_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }), revieweeId: uuid('reviewee_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }), reviewerRole: varchar('reviewer_role', { length: 16 }).notNull(), overallRating: integer('overall_rating').notNull(), reviewText: text('review_text'), createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [index('idx_transaction_reviews_reviewee').on(table.revieweeId)])

export const bookClubs = pgTable('book_clubs', {
    id: uuid('id').defaultRandom().primaryKey(), name: text('name').notNull(), description: text('description'), coverImage: text('cover_image'), isPublic: boolean('is_public').default(true).notNull(), maxMembers: integer('max_members'), currentBookId: uuid('current_book_id').references(() => books.id, { onDelete: 'set null' }), ownerId: uuid('owner_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }), createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(), updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
})
export const bookClubMembers = pgTable('book_club_members', {
    id: uuid('id').defaultRandom().primaryKey(), clubId: uuid('club_id').notNull().references(() => bookClubs.id, { onDelete: 'cascade' }), userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }), role: varchar('role', { length: 16 }).default('member').notNull(), joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [unique('unq_club_member').on(table.clubId, table.userId)])
export const readingChallenges = pgTable('reading_challenges', {
    id: uuid('id').defaultRandom().primaryKey(), clubId: uuid('club_id').notNull().references(() => bookClubs.id, { onDelete: 'cascade' }), name: text('name').notNull(), description: text('description'), targetBooks: integer('target_books').default(1).notNull(), startDate: timestamp('start_date', { withTimezone: true }).notNull(), endDate: timestamp('end_date', { withTimezone: true }).notNull(), createdBy: uuid('created_by').notNull().references(() => profiles.id, { onDelete: 'cascade' }), createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
})
export const challengeParticipants = pgTable('challenge_participants', {
    id: uuid('id').defaultRandom().primaryKey(), challengeId: uuid('challenge_id').notNull().references(() => readingChallenges.id, { onDelete: 'cascade' }), userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }), progress: integer('progress').default(0).notNull(), joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(), updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [unique('unq_challenge_participant').on(table.challengeId, table.userId)])

// Catalogue snapshot imported from the BoiPoka master catalog CSV
// (scripts/import-catalog.ts). Powers the book picker / search /
// recommendations in /api/boipoka — no external Boipoka server needed.
// Refreshed by re-running the import (table is truncated first).
export type CatalogOffer = {
    store: string
    price: number | null
    regularPrice?: number | null
    url?: string | null
    priceFlag?: string | null
}

// Catalogue shared with BoiPoka AI's master SQLite (labelled + multi-store
// offers). `normKey` is the stable upsert key so background refreshes update
// rows in place without truncating the table. Packages and non-book goods are
// excluded from search/recommendation; series volumes carry series metadata.
export const catalogBooks = pgTable('catalog_books', {
    id: uuid('id').defaultRandom().primaryKey(),
    title: text('title').notNull(),
    author: text('author'),
    publisher: text('publisher'),
    subject: text('subject'),
    price: integer('price'),
    imageUrl: text('image_url'),
    store: text('store'),
    url: text('url'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    // Shared-catalogue enrichment (added by sync_neon.py)
    normKey: text('norm_key').unique(),
    category: text('category'),
    priceBucket: text('price_bucket'),
    authorNorm: text('author_norm'),
    publisherNorm: text('publisher_norm'),
    isSeries: boolean('is_series').default(false).notNull(),
    seriesName: text('series_name'),
    volumeNo: integer('volume_no'),
    isPackage: boolean('is_package').default(false).notNull(),
    isNonBook: boolean('is_non_book').default(false).notNull(),
    priceFlag: text('price_flag').default('ok').notNull(),
    offers: jsonb('offers').$type<CatalogOffer[]>().default([]).notNull(),
    offerCount: integer('offer_count').default(0).notNull(),
    priceMin: integer('price_min'),
    priceMax: integer('price_max'),
    priceDiscrepancyPct: real('price_discrepancy_pct'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
    index('idx_catalog_books_title').on(table.title),
    index('idx_catalog_books_author').on(table.author),
    index('idx_catalog_books_category').on(table.category),
    index('idx_catalog_books_price_bucket').on(table.priceBucket),
])

// Self-hosted image uploads (covers, avatars) stored in Neon so no external
// storage account or token is required. Images are compressed client-side
// before upload and served through /api/images/[id].
export const uploadedImages = pgTable('uploaded_images', {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id'),
    mimeType: varchar('mime_type', { length: 64 }).notNull(),
    sizeBytes: integer('size_bytes').default(0).notNull(),
    data: text('data').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
})
