import { neon } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-http'
import * as schema from './schema'

/**
 * Neon Serverless Database Client with Drizzle ORM.
 * Reads DATABASE_URL from environment variables (e.g. postgresql://user:pass@ep-xyz.us-east-2.aws.neon.tech/neondb?sslmode=require).
 */
const connectionString = process.env.DATABASE_URL || 'postgresql://placeholder:placeholder@ep-dummy.us-east-2.aws.neon.tech/neondb?sslmode=require'

const sql = neon(connectionString)

export const db = drizzle(sql, { schema })

export * from './schema'
