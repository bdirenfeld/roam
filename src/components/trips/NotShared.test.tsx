// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import NotShared from "./NotShared";

const toast = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ toast }) }));
beforeEach(() => toast.mockClear());

it("says why they landed on Trips, once, and tidies the address", () => {
  window.history.replaceState(null, "", "/trips?unshared=1");
  render(<NotShared />);
  expect(toast).toHaveBeenCalledTimes(1);
  expect(window.location.search).toBe("");
  render(<NotShared />);
  expect(toast).toHaveBeenCalledTimes(1);
});
it("says nothing on an ordinary visit", () => {
  window.history.replaceState(null, "", "/trips");
  render(<NotShared />);
  expect(toast).not.toHaveBeenCalled();
});
