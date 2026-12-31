import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, statSync } from "node:fs";
import { SIGNATURE_HTML, SIGNATURE_IMAGE, SIGNATURE_PREVIEW, SIGNATURE_TEXT, signedHtml, wordsHtml } from "./signature";

describe("his email signature (31 Dec 2026)", () => {
  it("is his own: the words, the two links and the picture", () => {
    for (const w of ["Best regards,", "Brennan Direnfeld", "Founder, Roam", "planwithroam.com", "https://www.linkedin.com/in/brennandirenfeld/"]) expect(SIGNATURE_HTML).toContain(w);
    expect(SIGNATURE_TEXT).toBe("Best regards,\n\nBrennan Direnfeld\nFounder, Roam\nplanwithroam.com");
    expect(SIGNATURE_PREVIEW).toContain('"Roam" signature');
  });

  it("the picture is on Roam's own address, in the app's public files, and small", () => {
    expect(SIGNATURE_IMAGE).toBe("https://planwithroam.com/mail/roam-icon.png");
    expect(SIGNATURE_HTML).toContain(`src="${SIGNATURE_IMAGE}"`);
    expect(SIGNATURE_HTML).not.toMatch(/src="(?!https:\/\/planwithroam\.com\/)/);
    expect(existsSync("public/mail/roam-icon.png")).toBe(true);
    expect(statSync("public/mail/roam-icon.png").size).toBeLessThan(50_000);
  });

  it("the sign-in check lets the picture through to people who aren't signed in", () => {
    expect(readFileSync("src/middleware.ts", "utf8")).toMatch(/svg\|png\|/);
  });

  it("puts the words first, the signature next and the line under it last", () => {
    const html = signedHtml("Hey Sam,\n\nOne line.\nNext line.", "Not interested? Reply 'no thanks'.");
    const words = html.indexOf("Hey Sam,"), sig = html.indexOf("Best regards,"), under = html.indexOf("Not interested?");
    expect(words).toBeGreaterThan(-1);
    expect(sig).toBeGreaterThan(words);
    expect(under).toBeGreaterThan(html.indexOf("planwithroam.com</a></font>"));
    expect(html).toContain("One line.<br>Next line.");
  });

  it("with nothing to go under it, the signature is last", () => {
    expect(signedHtml("Hi").endsWith("</table></div>")).toBe(true);
  });

  it("never lets typed words become markup", () => {
    expect(wordsHtml(`<b>x</b> & "y"`)).toContain("&lt;b&gt;x&lt;/b&gt; &amp; &quot;y&quot;");
  });
});
