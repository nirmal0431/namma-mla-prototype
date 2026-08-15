import { describe, it, expect } from "vitest";
import {
  categoryLabel,
  wardLabel,
  statusLabel,
  closeReasonLabel,
  ageInDays,
  CATEGORY_KEYS,
  WARD_KEYS,
} from "@/lib/reference";

// Reference lookups turn stable DB keys into human labels. The behaviour worth
// protecting is the graceful-fallback contract: an unknown or null key must
// never throw or render blank in the staff UI.

describe("categoryLabel", () => {
  it("returns bilingual labels for a known key", () => {
    expect(categoryLabel("water")).toEqual({ en: "Water", ta: "தண்ணீர்" });
  });

  it("has a label for every category key", () => {
    for (const key of CATEGORY_KEYS) {
      expect(categoryLabel(key).en).not.toBe("");
    }
  });

  it("falls back to a placeholder for null/undefined", () => {
    expect(categoryLabel(null).en).toBe("Uncategorised");
    expect(categoryLabel(undefined).en).toBe("Uncategorised");
  });

  it("echoes an unknown key rather than throwing", () => {
    expect(categoryLabel("mystery")).toEqual({ en: "mystery", ta: "mystery" });
  });
});

describe("wardLabel", () => {
  it("returns bilingual labels for a known ward", () => {
    expect(wardLabel("ward_1").en).toBe("Gandhi Nagar");
  });

  it("has a label for every ward key", () => {
    for (const key of WARD_KEYS) {
      expect(wardLabel(key).en).not.toBe("");
    }
  });

  it("falls back to 'No locality' for null", () => {
    expect(wardLabel(null).en).toBe("No locality");
    expect(wardLabel(null).ta).toBe("பகுதி இல்லை");
  });
});

describe("statusLabel", () => {
  it("returns a tone the UI can colour-map", () => {
    expect(statusLabel("in_progress")).toEqual({
      en: "In progress",
      ta: "நடவடிக்கையில்",
      tone: "progress",
    });
  });

  it("falls back to a received-tone for an unknown status", () => {
    expect(statusLabel("weird").tone).toBe("received");
  });
});

describe("closeReasonLabel", () => {
  it("resolves a known close reason", () => {
    expect(closeReasonLabel("not_our_jurisdiction")).toBe(
      "Not within the office's jurisdiction",
    );
  });

  it("returns an empty string for a null reason", () => {
    expect(closeReasonLabel(null)).toBe("");
  });
});

describe("ageInDays", () => {
  it("floors whole days since a timestamp", () => {
    const threeDaysAgo = new Date(Date.now() - 3.9 * 24 * 60 * 60 * 1000);
    expect(ageInDays(threeDaysAgo)).toBe(3);
  });

  it("is 0 for a just-now timestamp", () => {
    expect(ageInDays(new Date())).toBe(0);
  });
});
