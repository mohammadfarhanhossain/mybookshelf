import { describe, it, expect } from 'vitest'
import {
    users,
    sessions,
    oauthAccounts,
    profiles,
    books,
    readingJourneys,
    readingSessions,
    readingThoughts,
    posts,
    postComments,
    postLikes,
    postBookmarks,
    postReposts,
    notifications,
    aiUsage,
    aiInsights,
} from '@/lib/db/schema'
import { getTableColumns } from 'drizzle-orm'

describe('Drizzle & Neon Database Schema', () => {
    it('should define core auth tables (users, sessions, oauthAccounts) for Neon', () => {
        const userCols = getTableColumns(users)
        expect(userCols.id).toBeDefined()
        expect(userCols.email).toBeDefined()
        expect(userCols.passwordHash).toBeDefined()

        const sessionCols = getTableColumns(sessions)
        expect(sessionCols.id).toBeDefined()
        expect(sessionCols.userId).toBeDefined()
        expect(sessionCols.token).toBeDefined()
        expect(sessionCols.expiresAt).toBeDefined()

        const oauthCols = getTableColumns(oauthAccounts)
        expect(oauthCols.id).toBeDefined()
        expect(oauthCols.userId).toBeDefined()
        expect(oauthCols.provider).toBeDefined()
        expect(oauthCols.providerAccountId).toBeDefined()
    })

    it('should define profiles table with expected primary key and fields', () => {
        const columns = getTableColumns(profiles)
        expect(columns.id).toBeDefined()
        expect(columns.username).toBeDefined()
        expect(columns.email).toBeDefined()
        expect(columns.yearlyGoal).toBeDefined()
    })

    it('should define books table with proper references', () => {
        const columns = getTableColumns(books)
        expect(columns.id).toBeDefined()
        expect(columns.userId).toBeDefined()
        expect(columns.title).toBeDefined()
        expect(columns.isbn).toBeDefined()
        expect(columns.readingStatus).toBeDefined()
    })

    it('should define journeys and reading sessions tables', () => {
        const journeyCols = getTableColumns(readingJourneys)
        expect(journeyCols.id).toBeDefined()
        expect(journeyCols.bookId).toBeDefined()
        expect(journeyCols.status).toBeDefined()

        const sessionCols = getTableColumns(readingSessions)
        expect(sessionCols.id).toBeDefined()
        expect(sessionCols.journeyId).toBeDefined()
        expect(sessionCols.startPage).toBeDefined()
        expect(sessionCols.endPage).toBeDefined()

        const thoughtCols = getTableColumns(readingThoughts)
        expect(thoughtCols.id).toBeDefined()
        expect(thoughtCols.thought).toBeDefined()
    })

    it('should define social tables (posts, comments, likes, bookmarks, reposts)', () => {
        expect(getTableColumns(posts).id).toBeDefined()
        expect(getTableColumns(postComments).id).toBeDefined()
        expect(getTableColumns(postLikes).userId).toBeDefined()
        expect(getTableColumns(postBookmarks).userId).toBeDefined()
        expect(getTableColumns(postReposts).userId).toBeDefined()
        expect(getTableColumns(notifications).userId).toBeDefined()
    })

    it('should define AI tables (aiUsage, aiInsights)', () => {
        const usageCols = getTableColumns(aiUsage)
        expect(usageCols.userId).toBeDefined()
        expect(usageCols.feature).toBeDefined()

        const insightsCols = getTableColumns(aiInsights)
        expect(insightsCols.ownerId).toBeDefined()
        expect(insightsCols.kind).toBeDefined()
        expect(insightsCols.refId).toBeDefined()
        expect(insightsCols.content).toBeDefined()
    })
})
