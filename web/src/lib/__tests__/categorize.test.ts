import { describe, it, expect } from "vitest";
import { categorize } from "@/lib/categorize";

// The keyword categoriser is the offline default that the LLM classifier will
// replace behind the same signature. These tests pin the documented behaviour:
// one bucket per message, water-before-drainage ordering, urgency detection, and
// a safe "other" fallback. Both fields are staff-overridable, so the contract we
// protect is "deterministic and predictable", not "always right".

describe("categorize — category", () => {
  it("maps Tamil water words to water", () => {
    expect(categorize("குடிநீர் மூணு நாளா வரலை").category).toBe("water");
  });

  it("maps Tanglish to the right bucket", () => {
    expect(categorize("street light not working, no power").category).toBe("electricity");
    expect(categorize("big pothole on the road").category).toBe("roads");
  });

  it("maps each remaining category from a representative keyword", () => {
    expect(categorize("சாக்கடை நிரம்பி வழியுது").category).toBe("drainage");
    expect(categorize("ரேஷன் கார்டு பிரச்சனை").category).toBe("ration");
    expect(categorize("விதவை ஓய்வூதியம் வரலை").category).toBe("pension");
    expect(categorize("பட்டா சான்றிதழ் வேணும்").category).toBe("certificates");
  });

  it("prefers water over drainage when both appear (documented ordering)", () => {
    // CONTEXT.md: a message with both drainage and water words tags water first;
    // staff override handles the rare ambiguous case.
    expect(categorize("தண்ணீர் சாக்கடையில் கலக்குது").category).toBe("water");
  });

  it("falls back to other for an unrecognised grievance", () => {
    expect(categorize("பூங்காவில் மரம் விழுந்திருக்கு").category).toBe("other");
  });

  it("returns other for empty, null and undefined input", () => {
    expect(categorize("").category).toBe("other");
    expect(categorize(null).category).toBe("other");
    expect(categorize(undefined).category).toBe("other");
  });
});

describe("categorize — urgency", () => {
  it("marks danger/immediacy language urgent", () => {
    // Exact documented stems from URGENT_HINTS.
    expect(categorize("ரோட்டுல ஆபத்து இருக்கு").urgency).toBe("urgent");
    expect(categorize("this is urgent, accident prone spot").urgency).toBe("urgent");
  });

  it("defaults to normal urgency", () => {
    expect(categorize("குடிநீர் வரலை").urgency).toBe("normal");
  });

  // KNOWN GAP (documented, not aspirational): the matcher keys on the noun stem
  // "ஆபத்து", so the everyday inflected adjective "ஆபத்தான" ("dangerous …") is
  // NOT caught and scores normal. Urgency is staff-overridable so this is cheap,
  // but it is a real recall gap the LLM classifier (or a shorter "ஆபத்" stem)
  // should close. This test pins the CURRENT behaviour; flip it when fixed.
  it("does NOT yet catch the inflected form 'ஆபத்தான' (known recall gap)", () => {
    expect(categorize("ரோட்டுல ஆபத்தான பள்ளம்").urgency).toBe("normal");
  });
});
