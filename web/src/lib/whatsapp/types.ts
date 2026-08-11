// Normalized inbound message — the shape the intake pipeline works with,
// independent of Meta's wire format. The route handler translates a Meta webhook
// payload into this; the simulator constructs it directly.

export type InboundKind = "text" | "voice" | "unsupported";

export interface NormalizedInbound {
  messageId: string; // Meta wamid, or a synthetic id in simulation
  from: string; // sender phone in E.164, e.g. "+919812345678"
  timestamp: Date;
  kind: InboundKind;

  // text messages
  text?: string;

  // voice notes
  media?: {
    id: string; // Meta media id (download handle)
    mimeType: string; // e.g. "audio/ogg"
    durationSeconds?: number; // when Meta reports it
  };

  // unsupported: image | video | document | sticker | location | contacts | ...
  unsupportedType?: string;

  // ONLY set by the offline simulator — never by the real Meta parser. Lets the
  // ASR stub return a known transcript so the loop is testable without Sarvam.
  simulated?: {
    transcript: string;
    confidence: number;
    language: string; // ta | ta_latn | en | mixed
  };
}
