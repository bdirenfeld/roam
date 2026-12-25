import { notFound } from "next/navigation";
import { stopAllowed } from "@/lib/admin/stop";

export const dynamic = "force-dynamic";
export const metadata = { title: "Roam", robots: { index: false } };

/** Where "Stop emails from Roam" in an email lands (25 Dec 2026). A button, not the link itself: mail scanners open every link. */
export default function StopPage({ searchParams }: { searchParams: { u?: string; k?: string; done?: string } }) {
  const { u, k, done } = searchParams;
  if (!stopAllowed(u, k)) notFound();
  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-5 px-6 text-center" style={{ background: "#F5F1EA", color: "#1A1A2E" }}>
      <a href="/" className="font-display text-[26px]">Roam</a>
      {done === "1" ? <p className="text-[16px]">No more emails from Roam.</p> : (
        <form method="post" action="/api/stop" className="flex flex-col items-center gap-4">
          <input type="hidden" name="u" value={u} /><input type="hidden" name="k" value={k} />
          <p className="text-[16px]">{done === "0" ? "Couldn't save that. Try again." : "Stop emails from Roam?"}</p>
          <button type="submit" className="h-12 px-7 rounded-full text-[15px] font-semibold" style={{ background: "#1A1A2E", color: "#fff" }}>Stop emails</button>
        </form>
      )}
    </main>
  );
}
