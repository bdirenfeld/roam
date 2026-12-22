import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * A page likely to be opened next, fetched in full so the tap does not wait on the server.
 * The router keeps a full fetch 60 s (next.config staleTimes): asked again every 50 s while on
 * screen, ten minutes at most.
 */
export function useFreshPage(href: string, wanted: () => boolean = () => true): void {
  const router = useRouter();
  useEffect(() => {
    if (!wanted()) return;
    const full = { kind: "full" } as unknown as Parameters<typeof router.prefetch>[1];
    const ask = () => { if (!document.hidden) router.prefetch(href, full); };
    ask();
    const every = setInterval(ask, 50_000);
    const stop = setTimeout(() => clearInterval(every), 10 * 60_000);
    return () => { clearInterval(every); clearTimeout(stop); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [href]);
}
