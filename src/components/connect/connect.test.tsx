// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/image", () => ({ default: () => null }));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ toast: vi.fn(), dismiss: vi.fn() }) }));
const openHelp = vi.hoisted(() => vi.fn());
vi.mock("@/lib/help/unread", () => ({ openHelp }));

import AiSpark from "./AiSpark";
import AiProfileRow from "./AiProfileRow";
import ConnectAiHost from "./ConnectAiHost";
import { AiBar } from "./AiNudge";
import { FRESH_MS, __resetAi } from "./aiStore";
import { AI_CACHE_KEY } from "@/lib/connect/ai";

/** What the server says next. */
let answer: Record<string, unknown> = { known: true, connected: false, ever: false, name: null };
const fetchMock = vi.fn(async () => ({ ok: true, json: async () => answer }));

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  window.sessionStorage.clear();
  answer = { known: true, connected: false, ever: false, name: null };
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  __resetAi();
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

/** Let the fetch and its state change land. */
const settle = async () => { await act(async () => { await vi.advanceTimersByTimeAsync(0); }); };

describe("Connect your AI", () => {
  it("is grey until an AI connects, and opens the three steps", async () => {
    render(<><AiSpark /><ConnectAiHost /></>);
    await settle();
    const spark = screen.getByTestId("ai-spark");
    expect(spark).toHaveAttribute("data-state", "off");
    expect(spark).toHaveAccessibleName("Connect your AI");
    expect(screen.queryByTestId("ai-box")).toBeNull();

    fireEvent.click(spark);
    const box = screen.getByTestId("ai-box");
    expect(box).toHaveAttribute("data-view", "steps");
    expect(box).toHaveTextContent("Copy Roam\u2019s link");
    expect(box).toHaveTextContent("planwithroam.com/api/mcp");
    expect(box).toHaveTextContent("Add it to your AI as a connector");
    expect(box).toHaveTextContent("Sign in to Roam, then Allow");
    expect(box).toHaveTextContent("Waiting for your AI");
  });

  it("copies the whole link", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<><AiBar /><ConnectAiHost /></>);
    await settle();
    fireEvent.click(screen.getByTestId("ai-bar"));
    await act(async () => { fireEvent.click(screen.getByTestId("ai-copy")); });
    expect(writeText).toHaveBeenCalledWith("https://planwithroam.com/api/mcp");
    expect(screen.getByTestId("ai-copy")).toHaveTextContent("Copied");
  });

  it("notices the AI connect while the box waits: the box says so, and the sparkle is green, then settles", async () => {
    render(<><AiSpark /><ConnectAiHost /></>);
    await settle();
    fireEvent.click(screen.getByTestId("ai-spark"));
    await settle();
    const asked = fetchMock.mock.calls.length;

    answer = { known: true, connected: true, ever: true, name: "Claude" };
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(fetchMock.mock.calls.length).toBeGreaterThan(asked);
    const box = screen.getByTestId("ai-box");
    expect(box).toHaveAttribute("data-view", "done");
    expect(box).toHaveAccessibleName("Connected to Claude");
    expect(box).toHaveTextContent("Tell Claude to use Roam");
    expect(box).toHaveTextContent("Anything you\u2019d do in Roam, just ask Claude to do it for you.");
    expect(screen.getByTestId("ai-spark")).toHaveAttribute("data-state", "fresh");

    fireEvent.click(screen.getByTestId("ai-done"));
    expect(screen.queryByTestId("ai-box")).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(FRESH_MS + 100); });
    expect(screen.getByTestId("ai-spark")).toHaveAttribute("data-state", "on");
    expect(screen.getByTestId("ai-spark")).toHaveAccessibleName("Connected to Claude");
  });

  it("stops asking once the box is closed", async () => {
    render(<><AiSpark /><ConnectAiHost /></>);
    await settle();
    fireEvent.click(screen.getByTestId("ai-spark"));
    await settle();
    fireEvent.click(screen.getByTestId("ai-dim"));
    const asked = fetchMock.mock.calls.length;
    await act(async () => { await vi.advanceTimersByTimeAsync(20000); });
    expect(fetchMock.mock.calls.length).toBe(asked);
  });

  it("an AI that never said its name is 'your AI'", async () => {
    answer = { known: true, connected: true, ever: true, name: null };
    render(<><AiSpark /><AiProfileRow /><ConnectAiHost /></>);
    await settle();
    expect(screen.getByTestId("profile-ai")).toHaveTextContent("Your AIConnected");
    fireEvent.click(screen.getByTestId("ai-spark"));
    expect(screen.getByTestId("ai-box")).toHaveTextContent("Tell your AI to use Roam");
  });

  it("help lists where each AI keeps it, and Ask a question opens Help", async () => {
    render(<><AiSpark /><ConnectAiHost /></>);
    await settle();
    fireEvent.click(screen.getByTestId("ai-spark"));
    fireEvent.click(screen.getByTestId("ai-help"));
    const box = screen.getByTestId("ai-box");
    for (const w of ["Claude", "ChatGPT", "Muse", "Gemini", "Another AI", "Not working?", "If it asks for a Client ID, type: roam"]) expect(box).toHaveTextContent(w);
    fireEvent.click(screen.getByText("Ask a question"));
    expect(openHelp).toHaveBeenCalled();
    expect(screen.queryByTestId("ai-box")).toBeNull();
  });

  it("Profile's row says which AI, or offers to connect, and closes Profile before the box opens", async () => {
    const onOpen = vi.fn();
    render(<><AiProfileRow onOpen={onOpen} /><ConnectAiHost /></>);
    await settle();
    expect(screen.getByTestId("profile-ai")).toHaveTextContent("Your AIConnect");
    fireEvent.click(screen.getByTestId("profile-ai"));
    expect(onOpen).toHaveBeenCalled();
    expect(screen.getByTestId("ai-box")).toBeInTheDocument();
  });

  it("a failed or unreadable answer changes nothing: a connected person is never told to connect", async () => {
    window.localStorage.setItem(AI_CACHE_KEY, JSON.stringify({ status: { connected: true, ever: true, name: "Muse" }, seen: 0 }));
    __resetAi();
    answer = { known: false, connected: false, ever: false, name: null };
    render(<><AiSpark /><ConnectAiHost /></>);
    await settle();
    expect(screen.getByTestId("ai-spark")).toHaveAttribute("data-state", "on");
  });

  it("counts one opening of Roam, however many times the server is asked", async () => {
    render(<><AiSpark /><ConnectAiHost /></>);
    await settle();
    fireEvent.click(screen.getByTestId("ai-spark"));
    await act(async () => { await vi.advanceTimersByTimeAsync(9000); });
    expect(JSON.parse(window.localStorage.getItem(AI_CACHE_KEY) ?? "{}").seen).toBe(1);
  });
});
