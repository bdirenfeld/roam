import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { isPhone } from "@/lib/device";
import { tripDoor } from "@/lib/trips/door";

interface Props {
  params: Promise<{ tripId: string }>;
}

export default async function TripPage({ params }: Props) {
  const { tripId } = await params;
  const supabase = await createClient();

  // A browser is sent on before this page is ever drawn (lib/supabase/middleware);
  // this answers a tap inside the app, by the same rules.
  const h = await headers();
  const to = await tripDoor(supabase, tripId, isPhone(h.get("user-agent"), h.get("sec-ch-ua-mobile")));
  if (to) redirect(to);

  // No days — show a placeholder
  return (
    <div className="flex items-center justify-center h-64">
      <p className="text-gray-400 text-sm">No days in this trip yet.</p>
    </div>
  );
}
