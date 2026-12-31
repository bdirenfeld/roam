// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@/lib/sampleTrip/actions", () => ({ createSampleJourney: vi.fn() }));
vi.mock("@/components/overlays/AppOverlays", () => ({ NewJourneyLink: ({ children }: { children: React.ReactNode }) => <a href="/trips/new">{children}</a> }));
vi.mock("@/components/ui/TripCard", () => ({ default: ({ trip }: { trip: { title: string } }) => <div data-testid="trip-card">{trip.title}</div> }));
vi.mock("@/components/ui/TripCover", () => ({ default: () => <div /> }));
vi.mock("@/components/videos/FirstJourneyVideo", () => ({ default: () => null }));
vi.mock("@/components/connect/AiNudge", () => ({ AiHeroCard: () => <button data-testid="ai-hero">Connect your AI</button> }));

import FirstScreen from "./FirstScreen";

afterEach(cleanup);

describe("the first screen", () => {
  it("offers planning first, then the example", () => {
    render(<FirstScreen sample={null} free />);
    expect(screen.getByText("Plan a journey").closest("a")).toHaveAttribute("href", "/trips/new");
    expect(screen.getByText("Your first journey is free.")).toBeInTheDocument();
    expect(screen.getByTestId("sample-tile")).toHaveTextContent("ExampleParis and Normandy8 days · Look around");
  });

  it("shows the example as a normal card once it is built, so it can be deleted", () => {
    render(<FirstScreen sample={{ title: "Sample trip — look around" } as never} free />);
    expect(screen.getByTestId("trip-card")).toBeInTheDocument();
    expect(screen.queryByTestId("sample-tile")).toBeNull();
  });

  // 30 Dec 2026, inside the app: Connect your AI is the one first action, planning is a bar
  // under it, the example is a line. Never two buttons side by side fighting for the tap.
  it("leads with Connect your AI for someone whose AI isn't connected", () => {
    render(<FirstScreen sample={null} free ai="nudge" />);
    expect(screen.getByTestId("ai-hero")).toBeInTheDocument();
    expect(screen.getByText("Plan your first journey").closest("a")).toHaveAttribute("href", "/trips/new");
    expect(screen.queryByText("Where are you going?")).toBeNull();
    expect(screen.getByTestId("sample-link")).toHaveTextContent("See an example trip");
    expect(screen.queryByTestId("sample-tile")).toBeNull();
    const order = Array.from(screen.getByTestId("first-screen").querySelectorAll("[data-testid='ai-hero'], a, [data-testid='sample-link']")).map((e) => e.textContent);
    expect(order).toEqual(["Connect your AI", "Plan your first journey›", "See an example trip"]);
  });

  it("drops the ask once their AI is connected or they have passed on it", () => {
    render(<FirstScreen sample={null} free ai="plain" />);
    expect(screen.queryByTestId("ai-hero")).toBeNull();
    expect(screen.getByText("Where are you going?")).toBeInTheDocument();
    expect(screen.getByText("Plan a journey").closest("a")).toHaveAttribute("href", "/trips/new");
    expect(screen.getByTestId("sample-link")).toBeInTheDocument();
  });

  it("the example, once built, is a card there too", () => {
    render(<FirstScreen sample={{ title: "Sample trip — look around" } as never} free ai="nudge" />);
    expect(screen.getByTestId("trip-card")).toBeInTheDocument();
    expect(screen.queryByTestId("sample-link")).toBeNull();
  });

  it("does not tell someone who has paid that the first is free", () => {
    render(<FirstScreen sample={null} free={false} />);
    expect(screen.queryByText("Your first journey is free.")).toBeNull();
  });
});
