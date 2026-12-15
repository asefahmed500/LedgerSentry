import type { Metadata } from "next"

import { AuthForm } from "@/components/auth/auth-form"
import { safeReturnPath } from "@/lib/navigation"

export const metadata: Metadata = {
  title: "Create account",
}

export default async function RegisterPage({
  searchParams,
}: PageProps<"/register">) {
  const { next } = await searchParams
  return <AuthForm mode="register" next={safeReturnPath(next)} />
}
