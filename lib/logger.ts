type Level = "info" | "warn" | "error"

/**
 * Structured one-line JSON logs so production output stays machine-readable.
 */
export function log(level: Level, event: string, fields: Record<string, unknown> = {}) {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    ...fields,
  })
  if (level === "error") console.error(line)
  else if (level === "warn") console.warn(line)
  else console.log(line)
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
