import "dotenv/config"

import { mkdir, readdir, rename, rm } from "node:fs/promises"
import path from "node:path"

import { PrismaPg } from "@prisma/adapter-pg"
import { PrismaClient } from "../generated/client"

/**
 * One-time, idempotent data migration: uploaded documents move from the public
 * web root to private storage and their DB paths switch to the authenticated
 * file route. Safe to re-run.
 */
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
})

const source = path.join(process.cwd(), "public", "uploads")
const target = path.join(process.cwd(), "storage", "uploads")

async function moveFiles() {
  await mkdir(target, { recursive: true })
  let names: string[] = []
  try {
    names = await readdir(source)
  } catch {
    return 0
  }
  let moved = 0
  for (const name of names) {
    try {
      await rename(path.join(source, name), path.join(target, name))
      moved++
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code === "EEXIST") continue
      throw error
    }
  }
  await rm(source, { recursive: true, force: true })
  return moved
}

async function rewritePaths() {
  const invoices = await prisma.invoice.findMany({
    where: { imagePath: { startsWith: "/uploads/" } },
    select: { id: true, imagePath: true },
  })
  for (const invoice of invoices) {
    await prisma.invoice.update({
      where: { id: invoice.id },
      data: { imagePath: invoice.imagePath!.replace("/uploads/", "/api/files/uploads/") },
    })
  }

  const documents = await prisma.policyDocument.findMany({
    where: { pdfPath: { startsWith: "/uploads/" } },
    select: { id: true, pdfPath: true },
  })
  for (const document of documents) {
    await prisma.policyDocument.update({
      where: { id: document.id },
      data: { pdfPath: document.pdfPath!.replace("/uploads/", "/api/files/uploads/") },
    })
  }

  return { invoices: invoices.length, documents: documents.length }
}

const moved = await moveFiles()
const rewritten = await rewritePaths()
console.log({ moved, ...rewritten })
await prisma.$disconnect()
