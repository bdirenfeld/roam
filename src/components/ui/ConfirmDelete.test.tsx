// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";
import ConfirmDelete from "./ConfirmDelete";

// Brennan, 20 Dec 2026: the delete box was "too big and cumbersome and clunky",
// and it was copied in three places. One small box now; this keeps it that way.
describe("the one delete box", () => {
  it("is small: no full-width sheet, no big title", () => {
    render(<ConfirmDelete title="Test" onConfirm={() => {}} onCancel={() => {}} />);
    const box = screen.getByRole("alertdialog");
    expect(box.className).toContain("max-w-[340px]");
    expect(box.innerHTML).not.toMatch(/text-\[22px\]|py-3\.5|w-full/);
  });

  it("its words are centred (Brennan, 20 Dec 2026)", () => {
    render(<ConfirmDelete title="Paris" onConfirm={() => {}} onCancel={() => {}} />);
    expect(screen.getAllByRole("alertdialog").at(-1)!.className).toContain("text-center");
  });

  it("Delete deletes, Cancel and tapping outside close", () => {
    const yes = vi.fn(), no = vi.fn();
    const { container } = render(<ConfirmDelete title="Test" onConfirm={yes} onCancel={no} />);
    fireEvent.click(screen.getByText("Delete"));
    fireEvent.click(screen.getByText("Cancel"));
    fireEvent.click(container.querySelector(".fixed.inset-0")!);
    expect(yes).toHaveBeenCalledTimes(1);
    expect(no).toHaveBeenCalledTimes(2);
  });

  it("no other component draws its own delete confirmation", () => {
    const files: string[] = [];
    const walk = (d: string) => readdirSync(d).forEach((f) => { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.tsx$/.test(f) && !/\.test\.tsx$/.test(f)) files.push(p); });
    walk(join(process.cwd(), "src"));
    const own = files.filter((p) => !p.endsWith(join("ui", "ConfirmDelete.tsx")) && /can(’|')t be undone/.test(readFileSync(p, "utf8")));
    expect(own, `Use components/ui/ConfirmDelete instead in: ${own.join(", ")}`).toEqual([]);
  });
});
