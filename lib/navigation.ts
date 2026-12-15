/**
 * Only same-origin absolute paths are valid post-login return targets. This
 * blocks `//evil.com`, `https://evil.com` and backslash tricks (open redirect).
 */
export function safeReturnPath(value: unknown, fallback = "/dashboard"): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 2000) return fallback
  if (!value.startsWith("/")) return fallback
  if (value.startsWith("//") || value.startsWith("/\\")) return fallback
  if (value.includes("\\") || /[\u0000-\u001f\u007f]/.test(value)) return fallback
  return value
}
