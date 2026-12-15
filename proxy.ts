import { NextResponse, type NextRequest } from "next/server"
import { jwtVerify } from "jose"

const SESSION_COOKIE = "ls_session"

const PROTECTED = [
  "/dashboard",
  "/api/agents",
  "/api/baseline",
  "/api/upload",
  "/api/ocr",
  "/api/trajectories",
  "/api/files",
]

const AUTH_PAGES = ["/login", "/register"]

const DEV_SECRET = "ledgersentry-dev-secret-change-me-in-production-0123456789"

function secret() {
  const value = process.env.AUTH_SECRET
  if (!value) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("AUTH_SECRET must be set in production")
    }
    return new TextEncoder().encode(DEV_SECRET)
  }
  return new TextEncoder().encode(value)
}

async function isValidSession(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value
  if (!token) return false
  try {
    await jwtVerify(token, secret())
    return true
  } catch {
    return false
  }
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  const isProtected = PROTECTED.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  )
  const isAuthPage = AUTH_PAGES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  )

  const authed = await isValidSession(request)

  if (isProtected && !authed) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { ok: false, error: "Sign in to continue." },
        { status: 401 },
      )
    }
    const url = request.nextUrl.clone()
    url.pathname = "/login"
    url.search = `next=${encodeURIComponent(pathname + search)}`
    return NextResponse.redirect(url)
  }

  if (isAuthPage && authed) {
    const url = request.nextUrl.clone()
    url.pathname = "/dashboard"
    url.search = ""
    return NextResponse.redirect(url)
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/api/agents/:path*",
    "/api/baseline/:path*",
    "/api/upload/:path*",
    "/api/ocr/:path*",
    "/api/trajectories/:path*",
    "/api/files/:path*",
    "/login",
    "/register",
  ],
}
