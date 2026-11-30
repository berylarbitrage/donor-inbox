import type { Metadata } from "next";
import Link from "next/link";
import { lookupSetupToken, MIN_PASSWORD_LENGTH } from "@/lib/account-setup";
import { RegisterForm } from "@/components/forms/register-form";
import { Button } from "@/components/ui/button";
import { SITE } from "@/config/site";

export const metadata: Metadata = {
  title: "Create your password",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

/** Landing page for team invitation links ("create your password"). */
export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ t?: string }>;
}) {
  const { t } = await searchParams;
  const found = await lookupSetupToken(t);

  if (!found.ok || found.token.purpose !== "team") {
    const used = found.ok ? false : found.reason === "used";
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="text-3xl font-semibold">
          {used ? "You're already registered" : "This link has expired"}
        </h1>
        <p className="text-muted mt-4">
          {used
            ? "This link has already been used to create your password. Please sign in."
            : "For your security, invitation links work once and expire after a while. Ask an admin to invite you again."}
        </p>
        <div className="mt-8 flex justify-center">
          <Button asChild>
            <Link href="/admin/login">Sign in</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <h1 className="text-3xl font-semibold">Create your password</h1>
      <p className="text-muted mt-2 mb-6">Set a password for your {SITE.brand} team account.</p>
      <RegisterForm token={t!} email={found.token.email} minLength={MIN_PASSWORD_LENGTH} />
    </div>
  );
}
