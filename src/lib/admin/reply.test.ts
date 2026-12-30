import { beforeEach, describe, expect, it } from "vitest";
import { fake, fakeDb, writes, type FakeDb } from "@/components/admin/fakeDb";
import { keepMailReply, replyInHelp } from "./reply";

const A = "11111111-1111-4111-8111-111111111111", ME = "99999999-9999-4999-8999-999999999999", R = "22222222-2222-4222-8222-222222222222", TRIP = "33333333-3333-4333-8333-333333333333";
let s: FakeDb;
beforeEach(() => { s = fake({ tables: { help_messages: [{ id: "h1", user_id: A, trip_id: null, from_admin: false, body: "Help" }] } }); });

describe("the owner's answer in Help", () => {
  it("goes into the thread they wrote in, as his", async () => {
    expect(await replyInHelp(fakeDb(s), ME, { id: R, userId: A, tripId: null, body: "  On it.  " })).toEqual({ sent: true });
    expect(writes(s)).toEqual([["insert", "help_messages", { id: R, user_id: A, trip_id: null, from_admin: true, body: "On it.", context: { by: ME } }]]);
  });
  it("only where they have written: another thread, another person or an empty reply sends nothing", async () => {
    expect(await replyInHelp(fakeDb(s), ME, { id: R, userId: A, tripId: TRIP, body: "Hi" })).toMatchObject({ status: 404 });
    expect(await replyInHelp(fakeDb(s), ME, { id: R, userId: ME, tripId: null, body: "Hi" })).toMatchObject({ status: 404 });
    for (const bad of [{ id: R, userId: A, body: "  " }, { id: "x", userId: A, body: "Hi" }, { id: R, userId: "x", body: "Hi" }, { id: R, userId: A, tripId: "x", body: "Hi" }]) expect(await replyInHelp(fakeDb(s), ME, bad)).toMatchObject({ status: 400 });
    s.broken = ["help_messages"];
    expect(await replyInHelp(fakeDb(s), ME, { id: R, userId: A, tripId: null, body: "Hi" })).toMatchObject({ status: 503 });
    expect(writes(s)).toEqual([]);
  });
});

describe("an email answered from the mailbox", () => {
  it("is kept in their history as his own words, by email", async () => {
    expect(await keepMailReply(fakeDb(s), { id: R, userId: A, subject: "RE: Hello", body: "Thanks" })).toBe(true);
    expect(writes(s)[0]).toEqual(["insert", "admin_messages", expect.objectContaining({ id: R, user_id: A, step: "Note", channel: "email", subject: "RE: Hello", body: "Thanks", status: "sent" })]);
    s.broken = ["admin_messages"];
    expect(await keepMailReply(fakeDb(s), { id: R, userId: A, subject: "x", body: "y" })).toBe(false);
  });
});
