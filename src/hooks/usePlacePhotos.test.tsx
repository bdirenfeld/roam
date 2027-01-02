// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { usePlacePhotos } from "./usePlacePhotos";

// The server side: a place with three photos, none of them bought yet. Each photo it has to
// buy to answer a request is counted: that number is the Google bill.
let bought = 0;
const asked: string[] = [];
beforeEach(() => {
  bought = 0; asked.length = 0;
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url);
    const count = Number(/count=(\d)/.exec(url)?.[1] ?? 1);
    bought = Math.max(bought, count);
    return new Response(JSON.stringify({ urls: Array.from({ length: bought }, (_, i) => `u${i}`), thumbs: ["t0"], tried: bought, total: 3 }));
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

let show: (i: number) => void = () => {};
function Probe() {
  const p = usePlacePhotos("ChIJplace0001", { searchKey: null });
  show = p.show;
  return <p data-testid="s">{p.slides === null ? "wait" : p.slides.map((u) => u ?? "-").join(",")}</p>;
}

describe("photos for a place someone opened (1 Jan 2027, the Google bill)", () => {
  it("opening buys the cover alone; each swipe buys one more; looking again buys nothing", async () => {
    render(<Probe />);
    await waitFor(() => expect(screen.getByTestId("s").textContent).toBe("u0,-,-"));
    expect(bought).toBe(1);
    act(() => show(0));
    expect(asked.length).toBe(1);
    act(() => show(1));
    await waitFor(() => expect(screen.getByTestId("s").textContent).toBe("u0,u1,-"));
    expect(bought).toBe(2);
    act(() => show(1));
    act(() => show(0));
    expect(asked.length).toBe(2);
    act(() => show(2));
    await waitFor(() => expect(screen.getByTestId("s").textContent).toBe("u0,u1,u2"));
    expect(bought).toBe(3);
    expect(asked.every((u) => !u.includes("kept=1"))).toBe(true);
  });
});
