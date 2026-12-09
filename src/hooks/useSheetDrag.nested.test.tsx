// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup } from "@testing-library/react";
import Overlay, { NESTED_SHEET_ATTR } from "@/components/ui/Overlay";
import { useSheetDrag } from "./useSheetDrag";

// 9 Dec 2026: pulling Bookings (or Copy to new dates) down closed Settings with
// it, so there was no way back to Settings. One swipe moves one sheet.

function Inner({ onClose }: { onClose: () => void }) {
  const drag = useSheetDrag(onClose);
  return (
    <div {...NESTED_SHEET_ATTR} className="fixed inset-0">
      <div data-testid="inner-backdrop" />
      <div ref={drag.sheetRef} data-testid="inner" onTouchStart={drag.onTouchStart} onTouchMove={drag.onTouchMove} onTouchEnd={drag.onTouchEnd}>
        Bookings
      </div>
    </div>
  );
}

function swipeDown(el: Element) {
  fireEvent.touchStart(el, { touches: [{ clientX: 100, clientY: 100 }] });
  fireEvent.touchMove(el, { touches: [{ clientX: 100, clientY: 140 }] });
  fireEvent.touchMove(el, { touches: [{ clientX: 100, clientY: 300 }] });
  fireEvent.touchEnd(el, { changedTouches: [{ clientX: 100, clientY: 300 }] });
  act(() => { vi.advanceTimersByTime(400); });
}

describe("a sheet opened on top of Settings", () => {
  const width = window.innerWidth;
  beforeEach(() => { vi.useFakeTimers(); Object.defineProperty(window, "innerWidth", { value: 375, configurable: true }); });
  afterEach(() => { cleanup(); vi.useRealTimers(); Object.defineProperty(window, "innerWidth", { value: width, configurable: true }); });

  function open() {
    const closeSettings = vi.fn();
    const closeInner = vi.fn();
    render(
      <Overlay label="Journey settings" onClose={closeSettings}>
        <p data-testid="settings-body">Settings</p>
        <Inner onClose={closeInner} />
      </Overlay>,
    );
    return { closeSettings, closeInner };
  }

  it("pulling it down closes it and leaves Settings open", () => {
    const { closeSettings, closeInner } = open();
    swipeDown(screen.getByTestId("inner"));
    expect(closeInner).toHaveBeenCalledTimes(1);
    expect(closeSettings).not.toHaveBeenCalled();
  });

  it("a swipe on its dimmed backdrop doesn't close Settings either", () => {
    const { closeSettings } = open();
    swipeDown(screen.getByTestId("inner-backdrop"));
    expect(closeSettings).not.toHaveBeenCalled();
  });

  it("pulling Settings itself down still closes Settings", () => {
    const { closeSettings } = open();
    swipeDown(screen.getByTestId("settings-body"));
    expect(closeSettings).toHaveBeenCalledTimes(1);
  });
});
