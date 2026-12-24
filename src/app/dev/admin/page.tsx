import { notFound } from "next/navigation";
import { devPreviewAllowed } from "@/app/dev/phone/devOnly";
import { madeUp } from "@/components/admin/fixture";
import AdminApp from "@/components/admin/AdminApp";

/** The admin over 1,000 made-up people, in `next dev` only: a 404 on the live site. */
export default function DevAdmin({ searchParams }: { searchParams: { n?: string } }) {
  if (!devPreviewAllowed()) notFound();
  return <AdminApp snapshot={madeUp(Number(searchParams.n ?? 1000), "2026-12-24")} today="2026-12-24" leaveOut={[]} waiting={2} />;
}
