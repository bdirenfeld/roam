// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/image", () => ({ default: () => null }));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ toast: vi.fn(), dismiss: vi.fn() }) }));
const openHelp = vi.hoisted(() => vi.fn());
vi.mock("@/lib/help/unread", () => ({ openHelp }));

import AiMark from "./AiMark";
import AiSpark from "./AiSpark";
import AiProfileRow from "./AiProfileRow";
import ConnectAiHost from "./ConnectAiHost";
import { FRESH_MS, __resetAi, openAsk, openConnect } from "./aiStore";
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
/** Open the box and say which AI. */
const openFor = (name: string) => {
  act(() => { openConnect(); });
  fireEvent.click(screen.getByTestId(`ai-pick-${name}`));
};

describe("Connect your AI", () => {
  it("draws nothing at the top until an AI is connected (31 Dec 2026)", async () => {
    render(<><AiMark /><AiSpark /><ConnectAiHost /></>);
    await settle();
    expect(screen.queryByTestId("ai-mark")).toBeNull();
    expect(screen.queryByTestId("ai-spark")).toBeNull();
    expect(screen.queryByTestId("ai-box")).toBeNull();
  });

  it("asks which AI first, then gives that AI's three steps, and can go back", async () => {
    render(<ConnectAiHost />);
    await settle();
    act(() => { openConnect(); });
    const box = screen.getByTestId("ai-box");
    expect(box).toHaveAttribute("data-view", "pick");
    expect(box).toHaveTextContent("Which AI do you use?");
    for (const n of ["Claude", "ChatGPT", "Muse", "Another AI"]) expect(screen.getByTestId(`ai-pick-${n}`)).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("ai-pick-ChatGPT"));
    expect(box).toHaveAttribute("data-view", "steps");
    expect(box).toHaveAccessibleName("Connect ChatGPT");
    expect(box).toHaveTextContent("Copy Roam\u2019s link");
    expect(box).toHaveTextContent("planwithroam.com/api/mcp");
    expect(box).toHaveTextContent("Add it to ChatGPT as a connector");
    expect(box).toHaveTextContent("Plugins, Add, Add custom MCP server.");
    expect(box).toHaveTextContent("Sign in to Roam, then Allow");
    expect(box).toHaveTextContent("Waiting for your AI");

    fireEvent.click(screen.getByTestId("ai-change"));
    expect(box).toHaveAttribute("data-view", "pick");
    fireEvent.click(screen.getByTestId("ai-pick-Another AI"));
    expect(box).toHaveAccessibleName("Connect your AI");
    expect(box).toHaveTextContent("Add it to your AI as a connector");
  });

  it("Muse's step says what to type if it asks for a Client ID", async () => {
    render(<ConnectAiHost />);
    await settle();
    openFor("Muse");
    expect(screen.getByTestId("ai-box")).toHaveTextContent("If it asks for a Client ID, type: roam");
  });

  it("copies the whole link", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<ConnectAiHost />);
    await settle();
    openFor("Claude");
    await act(async () => { fireEvent.click(screen.getByTestId("ai-copy")); });
    expect(writeText).toHaveBeenCalledWith("https://planwithroam.com/api/mcp");
    expect(screen.getByTestId("ai-copy")).toHaveTextContent("Copied");
  });

  it("notices the AI connect while the box waits: the box says so, and the mark is green, then the title's ink", async () => {
    render(<><AiMark /><AiSpark /><ConnectAiHost /></>);
    await settle();
    openFor("Claude");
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
    expect(screen.getByTestId("ai-mark")).toHaveAttribute("data-state", "fresh");
    expect(screen.getByTestId("ai-spark")).toHaveAttribute("data-state", "fresh");

    fireEvent.click(screen.getByTestId("ai-done"));
    expect(screen.queryByTestId("ai-box")).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(FRESH_MS + 100); });
    expect(screen.getByTestId("ai-mark")).toHaveAttribute("data-state", "on");
    expect(screen.getByTestId("ai-mark")).toHaveAccessibleName("Connected to Claude");
    expect(screen.getByTestId("ai-spark")).toHaveAttribute("data-state", "on");
  });

  it("the mark opens the box, which says which AI is connected", async () => {
    answer = { known: true, connected: true, ever: true, name: "Muse" };
    render(<><AiMark /><ConnectAiHost /></>);
    await settle();
    fireEvent.click(screen.getByTestId("ai-mark"));
    expect(screen.getByTestId("ai-box")).toHaveAccessibleName("Connected to Muse");
  });

  it("stops asking once the box is closed", async () => {
    render(<ConnectAiHost />);
    await settle();
    openFor("Claude");
    await settle();
    fireEvent.click(screen.getByTestId("ai-dim"));
    const asked = fetchMock.mock.calls.length;
    await act(async () => { await vi.advanceTimersByTimeAsync(20000); });
    expect(fetchMock.mock.calls.length).toBe(asked);
  });

  it("an AI that never said its name is 'your AI'", async () => {
    answer = { known: true, connected: true, ever: true, name: null };
    render(<><AiMark /><AiProfileRow /><ConnectAiHost /></>);
    await settle();
    expect(screen.getByTestId("profile-ai")).toHaveTextContent("Connected AI");
    expect(screen.queryByTestId("profile-ai-name")).toBeNull();
    fireEvent.click(screen.getByTestId("ai-mark"));
    expect(screen.getByTestId("ai-box")).toHaveTextContent("Tell your AI to use Roam");
  });

  it("help lists where each AI keeps it, and Ask a question opens Help", async () => {
    render(<ConnectAiHost />);
    await settle();
    openFor("Claude");
    fireEvent.click(screen.getByTestId("ai-help"));
    const box = screen.getByTestId("ai-box");
    for (const w of ["Claude", "ChatGPT", "Muse", "Gemini", "Another AI", "Not working?", "If it asks for a Client ID, type: roam"]) expect(box).toHaveTextContent(w);
    fireEvent.click(screen.getByText("Ask a question"));
    expect(openHelp).toHaveBeenCalled();
    expect(screen.queryByTestId("ai-box")).toBeNull();
  });

  it("Profile's row is one plain line: it names the AI once connected, and closes Profile before the box opens", async () => {
    const onOpen = vi.fn();
    render(<><AiProfileRow onOpen={onOpen} /><ConnectAiHost /></>);
    await settle();
    expect(screen.getByTestId("profile-ai")).toHaveTextContent("Connected AI");
    expect(screen.queryByTestId("profile-ai-name")).toBeNull();
    fireEvent.click(screen.getByTestId("profile-ai"));
    expect(onOpen).toHaveBeenCalled();
    expect(screen.getByTestId("ai-box")).toHaveAttribute("data-view", "pick");

    answer = { known: true, connected: true, ever: true, name: "Claude" };
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(screen.getByTestId("profile-ai-name")).toHaveTextContent("Claude");
  });

  it("a failed or unreadable answer changes nothing: a connected person keeps their mark", async () => {
    window.localStorage.setItem(AI_CACHE_KEY, JSON.stringify({ status: { connected: true, ever: true, name: "Muse" }, seen: 0 }));
    __resetAi();
    answer = { known: false, connected: false, ever: false, name: null };
    render(<><AiMark /><ConnectAiHost /></>);
    await settle();
    expect(screen.getByTestId("ai-mark")).toHaveAttribute("data-state", "on");
  });

  it("counts one opening of Roam, however many times the server is asked", async () => {
    render(<ConnectAiHost />);
    await settle();
    openFor("Claude");
    await act(async () => { await vi.advanceTimersByTimeAsync(9000); });
    expect(JSON.parse(window.localStorage.getItem(AI_CACHE_KEY) ?? "{}").seen).toBe(1);
  });
});

describe("the small window at sign-in (31 Dec 2026)", () => {
  it("asks once per opening of Roam, and Not now closes it", async () => {
    render(<ConnectAiHost />);
    await settle();
    act(() => { openAsk(); });
    const ask = screen.getByTestId("ai-ask");
    expect(ask).toHaveAccessibleName("Plan your trips with your AI");
    expect(ask).toHaveTextContent("Works with Claude, ChatGPT, Muse and others.");
    fireEvent.click(screen.getByTestId("ai-ask-no"));
    expect(screen.queryByTestId("ai-ask")).toBeNull();

    // The same opening never asks twice.
    act(() => { openAsk(); });
    expect(screen.queryByTestId("ai-ask")).toBeNull();
  });

  it("its button goes on to 'Which AI do you use?'", async () => {
    render(<ConnectAiHost />);
    await settle();
    act(() => { openAsk(); });
    fireEvent.click(screen.getByTestId("ai-ask-go"));
    expect(screen.queryByTestId("ai-ask")).toBeNull();
    expect(screen.getByTestId("ai-box")).toHaveAttribute("data-view", "pick");
  });

  it("never opens over the box, and a tap outside closes it", async () => {
    render(<ConnectAiHost />);
    await settle();
    act(() => { openConnect(); });
    act(() => { openAsk(); });
    expect(screen.queryByTestId("ai-ask")).toBeNull();
    fireEvent.click(screen.getByTestId("ai-dim"));
    act(() => { openAsk(); });
    fireEvent.click(screen.getByTestId("ai-ask-dim"));
    expect(screen.queryByTestId("ai-ask")).toBeNull();
  });
});
