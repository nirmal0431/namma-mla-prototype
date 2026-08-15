// Normalized inbound message — the shape the intake pipeline works with,
// independent of Meta's wire format. The route handler translates a Meta webhook
// payload into this; the simulator constructs it directly.

export type InboundKind = "text" | "voice" | "image" | "interactive" | "unsupported";

export interface NormalizedInbound {
  messageId: string; // Meta wamid, or a synthetic id in simulation
  from: string; // sender phone in E.164, e.g. "+919812345678"
  timestamp: Date;
  kind: InboundKind;

  // text messages — also carries a photo's caption for kind "image"
  text?: string;

  // voice notes AND photos (kind "voice" | "image")
  media?: {
    id: string; // Meta media id (download handle)
    mimeType: string; // e.g. "audio/ogg", "image/jpeg"
    durationSeconds?: number; // voice only, when Meta reports it
  };

  // interactive: a tap on a button / list row we sent (locality fallback). The
  // row id is a locality gazetteer id; the title is the label the citizen saw.
  interactiveReplyId?: string;
  interactiveReplyTitle?: string;

  // unsupported: image | video | document | sticker | location | contacts | ...
  unsupportedType?: string;

  // Optional ward for the report. Live intake CANNOT auto-detect ward (ward
  // auto-detection is explicitly out of scope), so the real Meta parser leaves
  // this undefined and the ticket is created ward-less — staff assign the ward
  // in the dashboard. The offline simulator sets it so the Phase 4 category+ward
  // auto-dedup can be exercised (e.g. a new water/ward_1 report folding into the
  // seeded 42-ticket cluster).
  ward?: string;

  // ONLY set by the offline simulator — never by the real Meta parser. Lets the
  // ASR stub return a known transcript so the loop is testable without Sarvam.
  simulated?: {
    transcript: string;
    confidence: number;
    language: string; // ta | ta_latn | en | mixed
  };
}
