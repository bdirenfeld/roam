import { describe, it, expect } from "vitest";
import { connectorCallAtRoot } from "./rootAddress";

const h = (o: Record<string, string>) => new Headers(o);

describe("the connector at the bare address (5 Dec 2026: Muse asked for a Client ID)", () => {
  it("hands an app's call at / to the connector", () => {
    expect(connectorCallAtRoot("POST", "/", h({ "content-type": "application/json", accept: "application/json, text/event-stream" }))).toBe(true);
    expect(connectorCallAtRoot("OPTIONS", "/", h({}))).toBe(true);
    expect(connectorCallAtRoot("GET", "/", h({ accept: "text/event-stream" }))).toBe(true);
  });
  it("leaves the front page alone for people and its own forms", () => {
    expect(connectorCallAtRoot("GET", "/", h({ accept: "text/html,application/xhtml+xml,*/*" }))).toBe(false);
    expect(connectorCallAtRoot("POST", "/", h({ "next-action": "abc123", "content-type": "text/plain;charset=UTF-8" }))).toBe(false);
    expect(connectorCallAtRoot("POST", "/", h({ "content-type": "multipart/form-data; boundary=x" }))).toBe(false);
    expect(connectorCallAtRoot("POST", "/trips", h({ "content-type": "application/json" }))).toBe(false);
  });
});
