import { expect, test } from "@playwright/test"

test.describe("API contract & error handling", () => {
  test("GET /api/auth/me returns the signed-in reviewer", async ({ request }) => {
    const res = await request.get("/api/auth/me")
    expect(res.status()).toBe(200)
    const body = await res.json()
    expect(body).toMatchObject({ ok: true, user: { email: expect.stringContaining("@") } })
    expect(body.user).not.toHaveProperty("passwordHash")
  })

  test("agent endpoint rejects malformed JSON with 400", async ({ request }) => {
    const res = await request.post("/api/agents/reconcile", {
      headers: { "content-type": "application/json" },
      data: Buffer.from("{not json"),
    })
    expect(res.status()).toBe(400)
    expect(await res.json()).toMatchObject({ ok: false, error: "Invalid JSON body" })
  })

  test("agent endpoint validates the required invoiceId", async ({ request }) => {
    const res = await request.post("/api/agents/reconcile", { data: {} })
    expect(res.status()).toBe(400)
    expect((await res.json()).error).toContain("invoiceId")
  })

  test("agent endpoint answers 404 for an invoice that does not exist", async ({
    request,
  }) => {
    const res = await request.post("/api/agents/reconcile", {
      data: { invoiceId: "cm00000000000000000000000" },
    })
    expect(res.status()).toBe(404)
    const body = await res.json()
    expect(body.ok).toBe(false)
    expect(body.error).not.toMatch(/prisma|stack|at .*route/i)
  })

  test("compliance agent validates the required documentId", async ({ request }) => {
    const res = await request.post("/api/agents/compliance", { data: {} })
    expect(res.status()).toBe(400)
  })

  test("trajectory export returns 404 for an unknown run", async ({ request }) => {
    const res = await request.get("/api/trajectories/cm00000000000000000000000")
    expect(res.status()).toBe(404)
  })

  test("baseline reconciliation runs over the ledger and reports a count", async ({
    request,
  }) => {
    const res = await request.post("/api/baseline/reconcile")
    expect(res.status()).toBe(200)
    const body = await res.json()
    expect(body.ok).toBe(true)
    expect(body.count).toBeGreaterThan(0)
  })

  test("invoice upload rejects a non-image payload disguised as PNG", async ({
    request,
  }) => {
    const res = await request.post("/api/upload/invoice", {
      multipart: {
        file: {
          name: "fake.png",
          mimeType: "image/png",
          buffer: Buffer.from("this is definitely not a png"),
        },
        vendor: "QA Fake Vendor",
        amount: "100.00",
        issueDate: "2026-01-01",
        dueDate: "2026-02-01",
      },
    })
    expect(res.status()).toBe(400)
    const body = await res.json()
    expect(body.ok).toBe(false)
    expect(body.error).not.toMatch(/prisma|stack/i)
  })

  test("invoice upload rejects missing business fields", async ({ request }) => {
    const res = await request.post("/api/upload/invoice", {
      multipart: {
        file: {
          name: "fake.png",
          mimeType: "image/png",
          buffer: Buffer.from("x"),
        },
        vendor: "",
        amount: "-5",
        issueDate: "not-a-date",
        dueDate: "2026-02-01",
      },
    })
    expect(res.status()).toBe(400)
  })

  test("policy upload rejects a non-PDF payload", async ({ request }) => {
    const res = await request.post("/api/upload/policy", {
      multipart: {
        file: {
          name: "not-a.pdf",
          mimeType: "application/pdf",
          buffer: Buffer.from("plain text pretending to be a pdf"),
        },
        vendor: "QA Vendor",
        text: "some text",
      },
    })
    expect(res.status()).toBe(400)
  })

  test("login is injection-safe and never 500s on hostile input", async ({ request }) => {
    for (const email of [
      "' OR 1=1 --",
      "admin@ledgersentry.test'--",
      "{\"$gt\": \"\"}@x.com",
      "a@b.c\u0000",
    ]) {
      const res = await request.post("/api/auth/login", {
        data: { email, password: "' OR '1'='1" },
      })
      expect([400, 401]).toContain(res.status())
    }
  })

  test("unknown API routes return 404, not a rendered page", async ({ request }) => {
    const res = await request.get("/api/does-not-exist")
    expect(res.status()).toBe(404)
  })
})
