/** Shared hardening for LLM tool output: models occasionally emit strings. */
export function coerceSubmitObject(
  raw: unknown,
  what: string,
): Record<string, unknown> {
  let value = raw
  if (typeof value === "string") {
    try {
      value = JSON.parse(value)
    } catch {
      throw new Error(`The agent submitted ${what} as unparseable text`)
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`The agent submitted ${what} in an invalid shape`)
  }
  return value as Record<string, unknown>
}

export function optionalNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}
