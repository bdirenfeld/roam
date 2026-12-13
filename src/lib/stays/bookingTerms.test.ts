import { describe, it, expect } from "vitest";
import { asPayment, stayTerms, termsDetails, cancelLabel } from "./bookingTerms";

describe("asPayment", () => {
  it("reads the ways a booking or an AI says prepaid", () => {
    for (const v of ["prepaid", "Prepaid", "pre-paid", "paid", "Paid in full"]) expect(asPayment(v)).toBe("prepaid");
  });
  it("reads the ways it says pay at the hotel", () => {
    for (const v of ["pay_at_property", "Pay at property", "pay at the hotel", "pay on arrival", "pay later", "pay at check-in"]) expect(asPayment(v)).toBe("pay_at_property");
  });
  it("is null for anything else", () => {
    for (const v of ["", "deposit", "unknown", null, 3, undefined]) expect(asPayment(v)).toBeNull();
  });
});

describe("stayTerms", () => {
  it("keeps a real date, the payment and a one-line includes", () => {
    expect(stayTerms({ cancel_by: "2027-04-04", payment: "prepaid", includes: "  Breakfast for 2\n· $100 credit " }))
      .toEqual({ cancel_by: "2027-04-04", payment: "prepaid", includes: "Breakfast for 2 · $100 credit" });
  });
  it("takes the date off a date-time and drops a date that isn't one", () => {
    expect(stayTerms({ cancel_by: "2027-04-04T18:00:00" }).cancel_by).toBe("2027-04-04");
    expect(stayTerms({ cancel_by: "4 April" }).cancel_by).toBeNull();
    expect(stayTerms({ cancel_by: "2027-13-40" }).cancel_by).toBeNull();
  });
  it("is all null for no details", () => {
    expect(stayTerms(null)).toEqual({ cancel_by: null, payment: null, includes: null });
  });
  it("cuts a runaway includes line", () => {
    expect(stayTerms({ includes: "x".repeat(400) }).includes).toHaveLength(160);
  });
});

describe("termsDetails", () => {
  it("writes only what is set", () => {
    expect(termsDetails({ cancel_by: "2027-04-04", payment: "nonsense", includes: "" })).toEqual({ cancel_by: "2027-04-04" });
    expect(termsDetails({})).toEqual({});
  });
});

describe("cancelLabel", () => {
  it("says until on and before the day, ended after it", () => {
    expect(cancelLabel("2027-04-04", "2027-04-03")).toBe("Free cancellation until");
    expect(cancelLabel("2027-04-04", "2027-04-04")).toBe("Free cancellation until");
    expect(cancelLabel("2027-04-04", "2027-04-05")).toBe("Free cancellation ended");
  });
});
