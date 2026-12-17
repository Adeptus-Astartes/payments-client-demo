import 'server-only'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../generated/prisma/client'

function createClient() {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) throw new Error('DATABASE_URL is required for the identity database')

  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) })
}

const globalForDb = globalThis as typeof globalThis & { db?: PrismaClient }

export const db = globalForDb.db ?? createClient()

if (process.env.NODE_ENV !== 'production') globalForDb.db = db
