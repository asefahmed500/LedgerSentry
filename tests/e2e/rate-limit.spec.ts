import { expect, test } from "@playwright/test"

import { qaSuffix } from "../helpers/db"

test.describe("rate limiting", () => {
  test("repeated failed sign-ins for one account are throttled with 429", async ({
    request,
  }) => {
    const email = `qa-throttle-${qaSuffix()}@ledgersentry.test`
    const statuses: number[] = []
    for (let i = 0; i < 12; i++) {
      const res = await request.post("/api/auth/login", {
        data: { email, password: "wrong-password" },
      })
      statuses.push(res.status())
      if (res.status() === 429) {
        expect(res.headers()["retry-after"]).toBeTruthy()
        break
      }
    }
    expect(statuses[statuses.length - 1]).toBe(429)
    expect(statuses.filter((s) => s === 429)).toHaveLength(1)
    expect(statuses.length).toBeLessThanOrEqual(12)
  })
})
