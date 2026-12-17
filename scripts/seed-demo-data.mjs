/**
 * Seeds realistic demo data for MyBookShelf's social + lending flows.
 *
 * - Enriches the existing test-reader profiles with bios, locations and
 *   WhatsApp/Facebook contact details (never touches the main dev account's
 *   contact fields).
 * - Creates accepted/pending friendships and follows.
 * - Creates borrow requests in every stage (incoming, outgoing, counter,
 *   accepted, active, return pending, completed, declined, cancelled).
 * - Creates one manual lending, conversations/messages and notifications.
 * - Creates a few incoming eLibrary book requests for the main account.
 *
 * Safe to re-run: every row uses a deterministic UUID and is skipped when it
 * already exists.
 *
 * Usage (from the mybookshelf repo root):
 *   node scripts/seed-demo-data.mjs
 */
import { config } from "dotenv"
config({ path: ".env.local" })
import { neon } from "@neondatabase/serverless"

const MAIN_ID = "22222222-2222-4222-8222-222222222222"
const GOOGLE_ID = "11111111-1111-4111-8111-111111111111"

const sql = neon(process.env.DATABASE_URL)

const daysAgo = (n) => new Date(Date.now() - n * 24 * 60 * 60 * 1000).toISOString()
const daysFromNow = (n) => new Date(Date.now() + n * 24 * 60 * 60 * 1000).toISOString()

async function exists(query, params) {
    const rows = await sql.query(query, params)
    return rows.length > 0
}

async function ensureFriendship({ id, requesterId, addresseeId, status, createdAt }) {
    const rows = await sql.query(
        `select id from friendships
         where (requester_id = $1 and addressee_id = $2) or (requester_id = $2 and addressee_id = $1)
         limit 1`,
        [requesterId, addresseeId],
    )
    if (rows.length) return rows[0].id
    await sql.query(
        `insert into friendships (id, requester_id, addressee_id, status, created_at, updated_at)
         values ($1, $2, $3, $4, $5, now())`,
        [id, requesterId, addresseeId, status, createdAt],
    )
    return id
}

async function ensureFollow(followerId, followingId) {
    await sql.query(
        `insert into follows (follower_id, following_id) values ($1, $2) on conflict do nothing`,
        [followerId, followingId],
    )
}

async function ensureBorrowRequest(row) {
    if (await exists(`select id from borrow_requests where id = $1`, [row.id])) return
    await sql.query(
        `insert into borrow_requests
            (id, book_id, owner_id, borrower_id, proposed_duration, exchange_method,
             meetup_location, borrower_message, urgency, status, due_date,
             counter_duration, counter_message, created_at, responded_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
        [
            row.id,
            row.bookId,
            row.ownerId,
            row.borrowerId,
            row.duration,
            row.method,
            row.location ?? null,
            row.message ?? null,
            row.urgency ?? "casual",
            row.status,
            row.dueDate ?? null,
            row.counterDuration ?? null,
            row.counterMessage ?? null,
            row.createdAt,
            row.respondedAt ?? null,
        ],
    )
}

async function ensureLending(row) {
    if (await exists(`select id from lendings where id = $1`, [row.id])) return
    await sql.query(
        `insert into lendings
            (id, book_id, owner_id, borrower_name, borrower_email, due_date, notes, status, lent_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [row.id, row.bookId, row.ownerId, row.borrowerName, row.borrowerEmail, row.dueDate, row.notes, row.status, row.lentAt],
    )
}

async function ensureConversation(id, participantIds, title = null) {
    if (!(await exists(`select id from conversations where id = $1`, [id]))) {
        await sql.query(`insert into conversations (id, title, is_group) values ($1, $2, false)`, [id, title])
    }
    for (const userId of participantIds) {
        await sql.query(
            `insert into conversation_participants (conversation_id, user_id, last_read_at)
             values ($1, $2, now()) on conflict (conversation_id, user_id) do nothing`,
            [id, userId],
        )
    }
}

async function ensureMessage(id, conversationId, senderId, content, createdAt, bookId = null) {
    if (await exists(`select id from messages where id = $1`, [id])) return
    await sql.query(
        `insert into messages
            (id, conversation_id, sender_id, content, message_type, book_id, is_edited, created_at, updated_at)
         values ($1,$2,$3,$4,'text',$5,false,$6,$6)`,
        [id, conversationId, senderId, content, bookId, createdAt],
    )
}

async function ensureNotification(id, userId, type, message, link, isRead = false, createdAt = daysAgo(1)) {
    if (await exists(`select id from notifications where id = $1`, [id])) return
    await sql.query(
        `insert into notifications (id, user_id, type, title, message, link, is_read, created_at)
         values ($1,$2,$3,$4,$4,$5,$6,$7)`,
        [id, userId, type, message, link, isRead, createdAt],
    )
}

async function ensureLibraryRequest(id, requesterId, ownerId, title, author, createdAt) {
    if (await exists(`select id from library_requests where id = $1`, [id])) return
    await sql.query(
        `insert into library_requests (id, requester_id, owner_id, title, author, status, created_at)
         values ($1,$2,$3,$4,$5,'open',$6)`,
        [id, requesterId, ownerId, title, author, createdAt],
    )
}

async function main() {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set (.env.local)")

    const readers = await sql.query(
        `select id, username, full_name from profiles
         where id not in ($1, $2)
         order by username asc
         limit 8`,
        [MAIN_ID, GOOGLE_ID],
    )
    if (readers.length < 6) throw new Error(`Expected at least 6 test readers, found ${readers.length}`)

    const bios = [
        "বই পড়তে ভালোবাসি, বিশেষ করে বাংলা উপন্যাস আর ইতিহাস। নিজের শেলফের বইগুলো শেয়ার করতে খুশি।",
        "সায়েন্স ফিকশন আর থ্রিলারের ভক্ত। পড়া শেষ হলে বই বন্ধুদের সাথে বিনিময় করি।",
        "ক্লাসিক সাহিত্য আর কবিতা সংগ্রহ করি। ঢাকার ভেতরে মিটআপে বই দিতে পারি।",
        "ইসলামি বই আর আত্মউন্নয়নের বই বেশি পড়ি। বই ধার দিলে যত্ন করে ফেরত দিই।",
        "শিশুতোষ ও ইলাস্ট্রেটেড বইয়ের কালেকশন আছে। পরিবারের ছোটদের জন্য পড়ি।",
        "প্রোগ্রামিং, সায়েন্স আর একাডেমিক বই পড়ি। বই শেয়ার করে নতুন কিছু শেখা যায়।",
        "ইতিহাস ও রাজনীতি নিয়ে পড়তে পছন্দ করি। বই নিয়ে আলোচনা করতে ভালোবাসি।",
        "উপন্যাস, ছোটগল্প আর ভ্রমণকাহিনি পড়ি। চট্টগ্রামে থাকি, ডাকযোগে বই পাঠাতে পারি।",
    ]
    const locations = [
        "Dhanmondi, Dhaka",
        "Uttara, Dhaka",
        "Chattogram",
        "Sylhet",
        "Mirpur, Dhaka",
        "Rajshahi",
        "Khulna",
        "Barishal",
    ]
    const genres = ["Fiction", "Science Fiction", "Poetry", "Islamic Books", "Children's Books", "Academic", "History", "Travel"]
    const interests = [
        "বাংলা উপন্যাস,ইতিহাস",
        "সায়েন্স ফিকশন,থ্রিলার",
        "কবিতা,ক্লাসিক",
        "ইসলামি বই,আত্মউন্নয়ন",
        "শিশুতোষ বই",
        "প্রোগ্রামিং,বিজ্ঞান",
        "ইতিহাস,রাজনীতি",
        "ভ্রমণকাহিনি,ছোটগল্প",
    ]

    for (let i = 0; i < readers.length; i++) {
        await sql.query(
            `update profiles set
                bio = coalesce(bio, $2),
                location = coalesce(location, $3),
                favorite_genre = coalesce(favorite_genre, $4),
                reading_interests = coalesce(reading_interests, string_to_array($5, ',')),
                whatsapp_number = coalesce(whatsapp_number, $6),
                facebook_url = coalesce(facebook_url, $7),
                updated_at = now()
             where id = $1`,
            [
                readers[i].id,
                bios[i % bios.length],
                locations[i % locations.length],
                genres[i % genres.length],
                interests[i % interests.length],
                `+88017000001${String(i + 1).padStart(2, "0")}`,
                `https://facebook.com/mybookshelf.reader.${i + 1}`,
            ],
        )
    }

    // Owned books grouped by owner.
    const ownedRows = await sql.query(
        `select id, user_id, title, author from books
         where ownership_status = 'owned' and user_id not in ($1, $2)
         order by user_id, title`,
        [MAIN_ID, GOOGLE_ID],
    )
    const ownedByReader = new Map()
    for (const row of ownedRows) {
        if (!ownedByReader.has(row.user_id)) ownedByReader.set(row.user_id, [])
        ownedByReader.get(row.user_id).push(row)
    }

    const mainBooks = await sql.query(
        `select id, title, author from books
         where user_id = $1 and ownership_status = 'owned'
         order by title asc
         limit 20`,
        [MAIN_ID],
    )
    if (mainBooks.length < 6) throw new Error("Main account needs at least 6 owned books")

    const readerBook = (index) => {
        const reader = readers[index]
        const books = ownedByReader.get(reader.id) ?? []
        if (!books.length) throw new Error(`Test reader ${reader.username} has no owned book`)
        return { reader, book: books[0] }
    }

    // Friendships + follows
    const r0 = readerBook(0)
    const r1 = readerBook(1)
    const r2 = readerBook(2)
    const r3 = readerBook(3)
    const r4 = readerBook(4)
    const r5 = readerBook(5)

    await ensureFriendship({ id: "b0000000-0000-4000-8000-000000000001", requesterId: MAIN_ID, addresseeId: r0.reader.id, status: "accepted", createdAt: daysAgo(40) })
    await ensureFriendship({ id: "b0000000-0000-4000-8000-000000000002", requesterId: MAIN_ID, addresseeId: r1.reader.id, status: "accepted", createdAt: daysAgo(25) })
    await ensureFriendship({ id: "b0000000-0000-4000-8000-000000000003", requesterId: r2.reader.id, addresseeId: MAIN_ID, status: "accepted", createdAt: daysAgo(18) })
    await ensureFriendship({ id: "b0000000-0000-4000-8000-000000000004", requesterId: r3.reader.id, addresseeId: MAIN_ID, status: "pending", createdAt: daysAgo(2) })
    await ensureFriendship({ id: "b0000000-0000-4000-8000-000000000005", requesterId: MAIN_ID, addresseeId: r4.reader.id, status: "pending", createdAt: daysAgo(1) })

    for (const reader of [r0, r1, r2]) {
        await ensureFollow(MAIN_ID, reader.reader.id)
        await ensureFollow(reader.reader.id, MAIN_ID)
    }
    await ensureFollow(MAIN_ID, r5.reader.id)

    // Borrow requests — main as owner
    await ensureBorrowRequest({
        id: "c0000000-0000-4000-8000-000000000001",
        bookId: mainBooks[0].id,
        ownerId: MAIN_ID,
        borrowerId: r0.reader.id,
        duration: 14,
        method: "meetup",
        location: "DQ Books, Dhanmondi",
        message: "আসসালামু আলাইকুম! বইটি পড়তে চাই। দুই সপ্তাহের জন্য নিলে হবে?",
        urgency: "casual",
        status: "pending",
        createdAt: daysAgo(2),
    })
    await ensureBorrowRequest({
        id: "c0000000-0000-4000-8000-000000000002",
        bookId: mainBooks[1].id,
        ownerId: MAIN_ID,
        borrowerId: r1.reader.id,
        duration: 7,
        method: "meetup",
        location: "Mirpur 10",
        message: "এক সপ্তাহের জন্য দরকার, প্লিজ। ফেরত দেওয়ার সময় যত্ন নেব।",
        urgency: "urgent",
        status: "pending",
        createdAt: daysAgo(1),
    })

    // Borrow requests — main as borrower
    await ensureBorrowRequest({
        id: "c0000000-0000-4000-8000-000000000003",
        bookId: r0.book.id,
        ownerId: r0.reader.id,
        borrowerId: MAIN_ID,
        duration: 14,
        method: "meetup",
        location: "Nilkhet, Dhaka",
        message: "ভাই, বইটা দুই সপ্তাহের জন্য ধার নিতে চাই। কখন সুবিধা হয় জানাবেন।",
        urgency: "soon",
        status: "pending",
        createdAt: daysAgo(3),
    })
    await ensureBorrowRequest({
        id: "c0000000-0000-4000-8000-000000000004",
        bookId: r1.book.id,
        ownerId: r1.reader.id,
        borrowerId: MAIN_ID,
        duration: 14,
        method: "mail",
        message: "ডাকযোগে পাঠালে সুবিধা হয়।",
        urgency: "casual",
        status: "counter_offered",
        counterDuration: 10,
        counterMessage: "১০ দিনের মধ্যে ফেরত দিতে পারবেন?",
        createdAt: daysAgo(4),
        respondedAt: daysAgo(1),
    })
    await ensureBorrowRequest({
        id: "c0000000-0000-4000-8000-000000000005",
        bookId: r2.book.id,
        ownerId: r2.reader.id,
        borrowerId: MAIN_ID,
        duration: 21,
        method: "meetup",
        location: "Chattogram Railway Station",
        message: "৩ সপ্তাহের জন্য নিচ্ছি, ধন্যবাদ!",
        urgency: "casual",
        status: "active",
        dueDate: daysFromNow(5),
        createdAt: daysAgo(16),
        respondedAt: daysAgo(15),
    })
    await ensureBorrowRequest({
        id: "c0000000-0000-4000-8000-000000000006",
        bookId: r3.book.id,
        ownerId: r3.reader.id,
        borrowerId: MAIN_ID,
        duration: 10,
        method: "meetup",
        location: "Sylhet Zindabazar",
        message: "১০ দিনের জন্য নিলাম।",
        urgency: "soon",
        status: "return_pending",
        dueDate: daysAgo(1),
        createdAt: daysAgo(14),
        respondedAt: daysAgo(13),
    })
    await ensureBorrowRequest({
        id: "c0000000-0000-4000-8000-000000000007",
        bookId: mainBooks[2].id,
        ownerId: MAIN_ID,
        borrowerId: r4.reader.id,
        duration: 14,
        method: "drop_off",
        message: "আমার বাসার কাছেই থাকেন, নামিয়ে দিতে পারি।",
        urgency: "casual",
        status: "active",
        dueDate: daysFromNow(6),
        createdAt: daysAgo(8),
        respondedAt: daysAgo(7),
    })
    await ensureBorrowRequest({
        id: "c0000000-0000-4000-8000-000000000008",
        bookId: r5.book.id,
        ownerId: r5.reader.id,
        borrowerId: MAIN_ID,
        duration: 7,
        method: "mail",
        message: "এক সপ্তাহের জন্য নিলাম, ধন্যবাদ।",
        urgency: "casual",
        status: "completed",
        dueDate: daysAgo(12),
        createdAt: daysAgo(30),
        respondedAt: daysAgo(29),
    })
    await ensureBorrowRequest({
        id: "c0000000-0000-4000-8000-000000000009",
        bookId: mainBooks[3].id,
        ownerId: MAIN_ID,
        borrowerId: r5.reader.id,
        duration: 30,
        method: "meetup",
        message: "এক মাসের জন্য নিতে চাই।",
        urgency: "casual",
        status: "declined",
        createdAt: daysAgo(9),
        respondedAt: daysAgo(8),
    })
    await ensureBorrowRequest({
        id: "c0000000-0000-4000-8000-000000000010",
        bookId: r1.book.id,
        ownerId: r1.reader.id,
        borrowerId: MAIN_ID,
        duration: 5,
        method: "meetup",
        message: "৫ দিনের জন্য দরকার।",
        urgency: "urgent",
        status: "cancelled",
        createdAt: daysAgo(6),
        respondedAt: daysAgo(6),
    })

    // Keep book lending statuses consistent with active loans.
    await sql.query(`update books set lending_status = 'lent_out' where id in ($1, $2, $3)`, [
        r2.book.id,
        r3.book.id,
        mainBooks[2].id,
    ])

    // Manual lending record (lent to someone without an account).
    await ensureLending({
        id: "d0000000-0000-4000-8000-000000000001",
        bookId: mainBooks[4].id,
        ownerId: MAIN_ID,
        borrowerName: "নাফিসা আহমেদ",
        borrowerEmail: "nafisa.reader@example.com",
        dueDate: daysFromNow(10),
        notes: "অফিসের সহকর্মী, ফেরত দেওয়ার সময় জানাবে।",
        status: "active",
        lentAt: daysAgo(4),
    })
    await sql.query(`update books set lending_status = 'lent_out' where id = $1`, [mainBooks[4].id])

    // Conversations + messages
    const convA = "e0000000-0000-4000-8000-000000000001"
    await ensureConversation(convA, [MAIN_ID, r0.reader.id])
    await ensureMessage("f0000000-0000-4000-8000-000000000001", convA, r0.reader.id, "আসসালামু আলাইকুম! বইটির বাইন্ডিং কেমন? ছবি দেখে ভালো মনে হয়েছে।", daysAgo(2.2), mainBooks[0].id)
    await ensureMessage("f0000000-0000-4000-8000-000000000002", convA, MAIN_ID, "ওয়ালাইকুম আসসালাম। বাইন্ডিং একদম ভালো, কোনো দাগ নেই। দুই সপ্তাহের জন্য নিতে পারেন।", daysAgo(2.1), mainBooks[0].id)
    await ensureMessage("f0000000-0000-4000-8000-000000000003", convA, r0.reader.id, "ধন্যবাদ! কাল বিকেলে DQ Books-এ দেখা করতে পারি?", daysAgo(2.0), mainBooks[0].id)

    const convB = "e0000000-0000-4000-8000-000000000002"
    await ensureConversation(convB, [MAIN_ID, r2.reader.id])
    await ensureMessage("f0000000-0000-4000-8000-000000000004", convB, MAIN_ID, "বইটা পড়া শেষের দিকে, আর ৫ দিনের মতো লাগবে।", daysAgo(1.4), r2.book.id)
    await ensureMessage("f0000000-0000-4000-8000-000000000005", convB, r2.reader.id, "সমস্যা নেই, তাড়াহুড়ো করবেন না। ফেরত দেওয়ার সময় জানাবেন।", daysAgo(1.3), r2.book.id)

    const convC = "e0000000-0000-4000-8000-000000000003"
    await ensureConversation(convC, [MAIN_ID, r1.reader.id])
    await ensureMessage("f0000000-0000-4000-8000-000000000006", convC, MAIN_ID, "১০ দিনের অফারটা আমার জন্য ঠিক আছে, ধন্যবাদ!", daysAgo(0.9), r1.book.id)

    // Notifications for the main account
    await ensureNotification("a0000000-0000-4000-8000-000000000001", MAIN_ID, "borrow_request", `New borrow request for "${mainBooks[0].title}"`, "/dashboard/lending/requests/c0000000-0000-4000-8000-000000000001", false, daysAgo(2))
    await ensureNotification("a0000000-0000-4000-8000-000000000002", MAIN_ID, "friend_request", "Someone sent you a friend request", "/dashboard/connections", false, daysAgo(2))
    await ensureNotification("a0000000-0000-4000-8000-000000000003", MAIN_ID, "borrow_accepted", "Your borrow request was accepted", "/dashboard/lending/requests/c0000000-0000-4000-8000-000000000005", true, daysAgo(15))
    await ensureNotification("a0000000-0000-4000-8000-000000000004", MAIN_ID, "borrow_counter", "A counter offer was sent", "/dashboard/lending/requests/c0000000-0000-4000-8000-000000000004", false, daysAgo(1))

    // Incoming eLibrary requests for the main account
    await ensureLibraryRequest("11000000-0000-4000-8000-000000000001", r0.reader.id, MAIN_ID, mainBooks[5].title, mainBooks[5].author, daysAgo(3))
    await ensureLibraryRequest("11000000-0000-4000-8000-000000000002", r1.reader.id, MAIN_ID, mainBooks[6].title, mainBooks[6].author, daysAgo(2))
    await ensureLibraryRequest("11000000-0000-4000-8000-000000000003", r3.reader.id, MAIN_ID, mainBooks[7].title, mainBooks[7].author, daysAgo(1))

    const counts = await sql.query(
        `select
            (select count(*) from friendships) as friendships,
            (select count(*) from follows) as follows,
            (select count(*) from borrow_requests) as borrow_requests,
            (select count(*) from lendings) as lendings,
            (select count(*) from conversations) as conversations,
            (select count(*) from messages) as messages,
            (select count(*) from notifications) as notifications,
            (select count(*) from library_requests where owner_id = $1) as incoming_library_requests`,
        [MAIN_ID],
    )
    console.log("Seed complete:", counts[0])
}

main().catch((error) => {
    console.error(error)
    process.exit(1)
})
