import { describe, it, expect } from "vitest";
import { coverSource } from "./coverSource";

const O = "https://roam-roan.vercel.app";

describe("coverSource", () => {
  it("takes the covers his journeys really have", () => {
    expect(coverSource("https://images.unsplash.com/photo-1552598715-7eeb9232a2ac?q=80&w=1080", O)).toMatchObject({ own: false });
    expect(coverSource("https://cdn.audleytravel.com/1050/750/79/1018521-rome-skyline-italy.webp", O)?.url).toContain("audleytravel");
    expect(coverSource("https://images.pexels.com/photos/33619986/pexels-photo-33619986.jpeg", O)).not.toBeNull();
  });
  it("turns one of Roam's own paths into a full address", () => {
    expect(coverSource("/api/places/photo?place_id=2f228035-22fb-497e-862a-f18dd9e97e51", O))
      .toEqual({ url: `${O}/api/places/photo?place_id=2f228035-22fb-497e-862a-f18dd9e97e51`, own: true });
  });
  it("has nothing to fetch when there is no cover", () => {
    expect(coverSource(null, O)).toBeNull();
    expect(coverSource("  ", O)).toBeNull();
    expect(coverSource("not a url", O)).toBeNull();
  });
  it("will not fetch this machine, a private network, or anything but https", () => {
    for (const bad of [
      "http://images.unsplash.com/x.jpg", "https://localhost/x.jpg", "https://127.0.0.1/x.jpg", "https://169.254.169.254/latest/meta-data",
      "https://10.0.0.5/x.jpg", "https://[::1]/x.jpg", "https://db.internal/x.jpg", "https://printer.local/x.jpg",
      "https://user:pw@images.unsplash.com/x.jpg", "//evil.example/x.jpg", "file:///etc/passwd", "data:image/png;base64,AAAA",
    ]) expect(coverSource(bad, O), bad).toBeNull();
  });
});
