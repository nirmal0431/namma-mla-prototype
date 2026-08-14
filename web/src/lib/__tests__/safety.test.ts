import { describe, it, expect } from "vitest";
import { isEmergency, classifyInbound } from "@/lib/safety";

// Safety classification is the most consequential pure logic in the intake path:
// a false "non_grievance" silently drops a real complaint, and a missed emergency
// means a grievance bot sits between someone and help. These tests pin the
// documented CONSERVATIVE behaviour so the LLM classifier can later drop in
// behind the same signature without regressing it.

describe("isEmergency", () => {
  it("flags Tamil life-safety language", () => {
    expect(isEmergency("ரத்தம் வருது காப்பாத்துங்க")).toBe(true);
  });

  it("flags English/Tanglish emergency words", () => {
    expect(isEmergency("please send an ambulance")).toBe(true);
    expect(isEmergency("my father had a heart attack")).toBe(true);
  });

  it("treats the emergency service numbers as a signal", () => {
    expect(isEmergency("call 108 now")).toBe(true);
  });

  it("does not flag an ordinary grievance", () => {
    expect(isEmergency("தண்ணீர் மூணு நாளா வரலை")).toBe(false);
  });

  it("returns false for empty, null and undefined input", () => {
    expect(isEmergency("")).toBe(false);
    expect(isEmergency(null)).toBe(false);
    expect(isEmergency(undefined)).toBe(false);
  });

  it("is case-insensitive", () => {
    expect(isEmergency("SUICIDE")).toBe(true);
  });
});

describe("classifyInbound", () => {
  it("routes life-safety language to emergency", () => {
    expect(classifyInbound("மயக்கம் போட்டு விழுந்துட்டாங்க")).toBe("emergency");
  });

  it("emergency wins over everything else", () => {
    // Even with a greeting and a grievance present, life-safety takes priority.
    expect(classifyInbound("வணக்கம், தீ விபத்து ஆபத்து")).toBe("emergency");
  });

  it("classifies a bare Tamil greeting as non_grievance", () => {
    expect(classifyInbound("வணக்கம்")).toBe("non_grievance");
  });

  it("classifies a bare thanks as non_grievance", () => {
    expect(classifyInbound("thanks")).toBe("non_grievance");
    expect(classifyInbound("நன்றி")).toBe("non_grievance");
  });

  it("tolerates trailing punctuation on a bare greeting", () => {
    expect(classifyInbound("hello!")).toBe("non_grievance");
    expect(classifyInbound("ஓகே.")).toBe("non_grievance");
  });

  it("treats a greeting FOLLOWED BY a grievance as a grievance", () => {
    // The whole-message match must not swallow real content after a hello.
    expect(classifyInbound("வணக்கம், தண்ணீர் வரலை")).toBe("grievance");
  });

  it("classifies spam/abuse tokens as non_grievance", () => {
    expect(classifyInbound("win a lottery prize now")).toBe("non_grievance");
    expect(classifyInbound("visit http://spam.example")).toBe("non_grievance");
  });

  it("defaults an ordinary complaint to grievance", () => {
    expect(classifyInbound("ரோட்டுல பெரிய பள்ளம்")).toBe("grievance");
  });

  it("treats empty input as a grievance (conservative — never silently drop)", () => {
    // A blank text is not a greeting/thanks/spam, so it falls through to
    // grievance rather than being dropped. Documents the conservative default.
    expect(classifyInbound("")).toBe("grievance");
  });
});
