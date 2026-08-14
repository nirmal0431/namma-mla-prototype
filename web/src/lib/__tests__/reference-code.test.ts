import { describe, it, expect, vi } from "vitest";

// reference-code.ts imports @/db at module load (nextReferenceCode needs it),
// and @/db throws + opens a postgres connection on import. We only test the pure
// parser here, so stub the db module before importing.
vi.mock("@/db", () => ({ db: {}, client: {} }));

import { parseReferenceCode } from "@/lib/reference-code";

// The status-check flow lives or dies on this parser: a citizen forwards their
// confirmation message back and it must find the TN code inside arbitrary text.
// The "TN" marker is required so a grievance that merely mentions numbers is not
// mistaken for a status check.

describe("parseReferenceCode", () => {
  it("reads a clean code", () => {
    expect(parseReferenceCode("TN-2451")).toBe("TN-2451");
  });

  it("is case-insensitive and tolerates the separator style", () => {
    expect(parseReferenceCode("tn2451")).toBe("TN-2451");
    expect(parseReferenceCode("TN 2451")).toBe("TN-2451");
    expect(parseReferenceCode("tn-2451")).toBe("TN-2451");
  });

  it("extracts the code from a forwarded confirmation message", () => {
    const forwarded =
      "உங்கள் புகார் பதிவாகிவிட்டது. உங்கள் எண்: TN-2451. நன்றி.";
    expect(parseReferenceCode(forwarded)).toBe("TN-2451");
  });

  it("left-pads a short numeric part to 4 digits", () => {
    expect(parseReferenceCode("TN-451")).toBe("TN-0451");
  });

  it("preserves codes longer than 4 digits", () => {
    expect(parseReferenceCode("TN-12345")).toBe("TN-12345");
  });

  it("requires the TN marker — bare numbers are not a status check", () => {
    expect(parseReferenceCode("2451")).toBeNull();
    expect(parseReferenceCode("என் வீட்டு எண் 2451")).toBeNull();
  });

  it("returns null when no code is present", () => {
    expect(parseReferenceCode("தண்ணீர் வரலை")).toBeNull();
    expect(parseReferenceCode("")).toBeNull();
    expect(parseReferenceCode(null)).toBeNull();
    expect(parseReferenceCode(undefined)).toBeNull();
  });
});
