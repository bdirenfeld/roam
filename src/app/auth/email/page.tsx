import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { readLink } from "@/lib/signin/link";

// The link works once, and some mail systems open every link to check it. So opening the page spends nothing: the tap does.
export const metadata: Metadata = { title: "Sign in to Roam", robots: { index: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

export default async function EmailSignIn({ searchParams }: { searchParams: Promise<{ t?: string; k?: string }> }) {
  const { t, k } = await searchParams, link = readLink(t, k);
  if (!link) redirect("/login?error=auth_failed");
  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center gap-7 bg-white px-6" style={{ color: "#1A1A2E" }}>
      <h1 className="text-[32px] font-bold">Roam</h1>
      <form method="post" action="/auth/email/open" className="w-full max-w-[320px]">
        <input type="hidden" name="t" value={link.token_hash} /><input type="hidden" name="k" value={link.type} />
        <button type="submit" className="h-[52px] w-full rounded-full text-[16px] font-semibold text-white" style={{ background: "#1A1A2E" }}>Sign in</button>
      </form>
    </main>
  );
}
