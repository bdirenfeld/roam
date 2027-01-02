// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * The gallery, rendered. On 15 Sept 2026 a change meant to cap the DOTS at
 * five capped the PHOTOS at five too — the two lists were built the same
 * way — and every card with more than five photos opened onto a grey strip.
 * 451 tests were green. Nothing had ever rendered this component.
 */

let PHOTOS: unknown[] = [];
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () => Promise.resolve({ data: { photos: PHOTOS }, error: null }),
        }),
      }),
    }),
  }),
}));

import PlacePhotoGallery from "./PlacePhotoGallery";

function show(placeId: string, n: number) {
  PHOTOS = Array.from({ length: n }, (_, i) => ({ ref: `r${i}` }));
  return render(
    <PlacePhotoGallery placeId={placeId} hasGooglePhotos={true} fallbackLat={43.84} fallbackLng={10.5} title="Villa Bottino" height={220} />,
  );
}

describe("PlacePhotoGallery", () => {
  it("shows three slides at most, however many photos Google has (1 Dec 2026, the Google bill)", async () => {
    const { container } = show("place-ten", 10);
    await waitFor(() => expect(container.querySelectorAll(".snap-start").length).toBe(3));
    // No "1/10" on the photo (6 Oct 2026); the next arrow is the other door.
    expect(screen.queryByText("1/10")).toBeNull();
    expect(screen.getByLabelText("Next photo")).toBeInTheDocument();
  });

  it("prints no counter and drops a credit that is only the place's own name", async () => {
    PHOTOS = [
      { html_attributions: ['<a href="x">Villa Bottino</a>'] },
      { html_attributions: ['<a href="y">Francisco Pardo</a>'] },
    ];
    const { container } = render(
      <PlacePhotoGallery placeId="place-credit" hasGooglePhotos={true} fallbackLat={null} fallbackLng={null} title="Villa Bottino" height={220} />,
    );
    await waitFor(() => expect(container.querySelectorAll(".snap-start").length).toBe(2));
    expect(screen.queryByText("1/2")).toBeNull();
    expect(container.querySelector('a[href="x"]')).toBeNull();
  });

  it("keeps a photographer's credit", async () => {
    PHOTOS = [
      { html_attributions: ['<a href="y">Francisco Pardo</a>'] },
      { html_attributions: ['<a href="x">Villa Bottino</a>'] },
    ];
    const { container } = render(
      <PlacePhotoGallery placeId="place-credit-b" hasGooglePhotos={true} fallbackLat={null} fallbackLng={null} title="Villa Bottino" height={220} />,
    );
    await waitFor(() => expect(container.querySelectorAll(".snap-start").length).toBe(2));
    expect(container.querySelector('a[href="y"]')?.textContent).toBe("Francisco Pardo");
  });

  it("buys only the cover on opening; the next photo only when it is swiped to (1 Jan 2027, the Google bill)", async () => {
    const { container } = show("place-ten-c", 10);
    await waitFor(() => expect(container.querySelectorAll(".snap-start").length).toBe(3));
    const srcs = () => Array.from(container.querySelectorAll(".snap-start img")).map((i) => i.getAttribute("src"));
    const link = (i: number) => `/api/places/photo?place_id=place-ten-c&index=${i}`;
    // Each of these links is a paid Google request for a photo we hold no copy of.
    expect(srcs()).toEqual([link(0)]);
    // jsdom lays nothing out: say the strip is 300 wide and has been swiped one photo along.
    const strip = screen.getByRole("region");
    Object.defineProperty(strip, "clientWidth", { value: 300, configurable: true });
    Object.defineProperty(strip, "scrollLeft", { value: 300, configurable: true });
    fireEvent.scroll(strip);
    await waitFor(() => expect(srcs()).toEqual([link(0), link(1)]));
  });

  it("shows a dot per slide", async () => {
    const three = show("place-three", 3);
    await waitFor(() => expect(three.container.querySelectorAll(".snap-start").length).toBe(3));
    expect(three.container.querySelectorAll('[aria-label^="Photo "]').length).toBe(3);
    three.unmount();

    const ten = show("place-ten-b", 10);
    await waitFor(() => expect(ten.container.querySelectorAll(".snap-start").length).toBe(3));
    expect(ten.container.querySelectorAll('[aria-label^="Photo "]').length).toBe(3);
  });
});
