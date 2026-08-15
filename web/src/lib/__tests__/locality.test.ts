import { describe, it, expect } from "vitest";
import { matchLocality, filterLocalities, localityById, LOCALITIES } from "@/lib/locality";

describe("matchLocality — Tamil script", () => {
  it("matches a bare Tamil village name", () => {
    expect(matchLocality("காஞ்சிபுரம்")?.id).toBe("kancheepuram");
  });

  it("matches an inflected Tamil form (locative suffix)", () => {
    // 'in Kolivakkam, there's a water problem' — name carries a case suffix
    const m = matchLocality("கோலிவாக்கத்துல தண்ணீர் பிரச்சனை");
    expect(m?.id).toBe("kolivakkam");
    expect(m?.method).toBe("ta");
  });

  it("matches Uthiramerur inside a Tamil sentence", () => {
    expect(matchLocality("உத்திரமேரூர்ல ரோடு மோசமா இருக்கு")?.id).toBe("uthiramerur");
  });
});

describe("matchLocality — romanized (Tanglish / English)", () => {
  it("matches an English/Tanglish token", () => {
    expect(matchLocality("Kolivakkam la thanni prachanai")?.id).toBe("kolivakkam");
  });

  it("matches via a spelling-variant alias", () => {
    // 'Manampathi' is an alias of canonical 'Manampathy'
    expect(matchLocality("problem in Manampathi")?.id).toBe("manampathy");
  });

  it("matches a multi-word village by its lead word", () => {
    const m = matchLocality("water issue in Kavanur");
    expect(m?.id).toBe("kavanur-puducheri");
  });
});

describe("matchLocality — fuzzy (ASR drift)", () => {
  it("matches a mildly misspelt name", () => {
    const m = matchLocality("kolivaakam street light not working");
    expect(m?.id).toBe("kolivakkam");
    expect(m?.method).toBe("fuzzy");
  });
});

describe("matchLocality — negatives", () => {
  it("returns null when no locality is named", () => {
    expect(matchLocality("தண்ணீர் வரலை ரொம்ப நாளா")).toBeNull();
    expect(matchLocality("street light not working")).toBeNull();
  });

  it("returns null on empty / blank input", () => {
    expect(matchLocality("")).toBeNull();
    expect(matchLocality("   ")).toBeNull();
    expect(matchLocality(null)).toBeNull();
    expect(matchLocality(undefined)).toBeNull();
  });

  it("does not match a bare 'nagar' / common word", () => {
    expect(matchLocality("nagar la current illa")).toBeNull();
  });
});

describe("matchLocality — specificity", () => {
  it("prefers the more specific village on overlap", () => {
    // 'Chinna Iyyankulam' should win over 'Iyyangarkulam' when named explicitly
    expect(matchLocality("Chinna Iyyankulam la prachanai")?.id).toBe("chinna-iyyankulam");
  });
});

describe("filterLocalities — type-to-filter fallback", () => {
  it("surfaces prefix matches first, biggest village first", () => {
    const res = filterLocalities("kav");
    expect(res.length).toBeGreaterThan(0);
    // the top result must be a genuine prefix match (rank 2 beats 'contains')
    expect(res[0].en.toLowerCase().startsWith("kav")).toBe(true);
    // and among the prefix matches, the higher booth count comes first
    const prefixes = res.filter((l) => l.en.toLowerCase().startsWith("kav"));
    for (let i = 1; i < prefixes.length; i++) {
      expect(prefixes[i - 1].boothCount).toBeGreaterThanOrEqual(prefixes[i].boothCount);
    }
  });

  it("prefix-matches Tamil input", () => {
    const res = filterLocalities("காஞ்");
    expect(res.some((l) => l.id === "kancheepuram")).toBe(true);
  });

  it("caps at the requested limit", () => {
    expect(filterLocalities("a", 5).length).toBeLessThanOrEqual(5);
  });

  it("returns nothing for blank input", () => {
    expect(filterLocalities("")).toEqual([]);
  });
});

describe("gazetteer integrity", () => {
  it("loaded 130 localities, all with id + en + ta", () => {
    expect(LOCALITIES.length).toBe(130);
    for (const l of LOCALITIES) {
      expect(l.id).toBeTruthy();
      expect(l.en).toBeTruthy();
      expect(l.ta).toBeTruthy();
    }
  });

  it("localityById resolves a known id", () => {
    expect(localityById("uthiramerur")?.ta).toBe("உத்திரமேரூர்");
    expect(localityById("nope")).toBeUndefined();
    expect(localityById(null)).toBeUndefined();
  });
});
