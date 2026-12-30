import { describe, expect, it } from "vitest";
import { screenName } from "./screen";

describe("screenName", () => {
  it("names the kind of screen and nothing about whose", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect([`/trips`, `/trips/`, `/trips/${id}/days/${id}?card=${id}`, `/trips/${id}/map?stays=1`, `/trips/${id}/plan`, `/trips/${id}/estimate`, `/trips/${id}/settings#entry`, `/trips/${id}`, `/world`, `/profile`, `/share?url=x`, `/admin/feedback`, `/pass`, `/`].map(screenName))
      .toEqual(["journeys", "journeys", "day", "map", "plan", "budget", "settings", "other", "world", "profile", "share", "admin", "other", "other"]);
  });
  it("only ever gives words the database accepts", () => {
    for (const p of ["/trips/x/days/y", "/Trips/X", "/a b/c", "/trips/x/<script>", ""]) expect(screenName(p)).toMatch(/^[a-z_]{1,20}$/);
  });
});
