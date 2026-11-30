import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main id="main" className="mx-auto max-w-xl px-4 py-24 text-center">
      <p className="text-muted text-sm font-semibold tracking-widest uppercase">Error 404</p>
      <h1 className="mt-4 text-3xl font-semibold">Page not found</h1>
      <p className="text-muted mt-3">
        This page doesn&apos;t exist, or you don&apos;t have access to it.
      </p>
      <Button asChild className="mt-8">
        <Link href="/admin">Go to the inbox</Link>
      </Button>
    </main>
  );
}
