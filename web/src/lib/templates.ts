// Fixed Tamil message templates. CONTEXT.md rule: no LLM-generated text is ever
// sent to a citizen, and we NEVER echo the ASR transcript back ("you said: X").
// Every citizen-facing string lives here, with only the ticket ID and status
// substituted in. Keep them short — Lakshmi reads Tamil slowly.
//
// Each template has a stable `key` (logged on OutboundMessage.templateKey) so we
// can prove exactly what was sent. English glosses are comments for us, never
// sent.

export type TemplateKey =
  | "greeting" // first contact, explains what the number does
  | "confirmation" // receipt + ticket ID, sent within 10s
  | "unsupported_media" // only text and voice are supported
  | "follow_up_attached"; // a quick follow-up was added to the same ticket

// First-contact greeting. Explains this is the office's grievance line and that
// they can send a voice note in Tamil. (What the number does — not a menu.)
export function greeting(): string {
  return [
    "வணக்கம்! இது அலுவலகத்தின் புகார் பதிவு எண்.",
    "உங்கள் பிரச்சினையை தமிழில் குரல் பதிவாகவோ அல்லது எழுத்தாகவோ அனுப்பலாம்.",
  ].join("\n");
}

// Receipt confirmation. Contains the ID and tells them to send the ID back to
// check status. Confirms RECEIPT, not comprehension — no transcript echoed.
export function confirmation(referenceCode: string): string {
  return [
    `உங்கள் புகார் பதிவாகிவிட்டது.`,
    `உங்கள் எண்: ${referenceCode}`,
    `நிலையை அறிய இந்த எண்ணை மீண்டும் அனுப்பவும்.`,
  ].join("\n");
}

// Reply for images / video / documents / stickers / location.
export function unsupportedMedia(): string {
  return "மன்னிக்கவும், உரை மற்றும் குரல் பதிவு மட்டுமே ஏற்கப்படும். உங்கள் பிரச்சினையை தமிழில் பேசி அனுப்பவும்.";
}

// A follow-up within the window was attached to the existing ticket. No new ID.
export function followUpAttached(referenceCode: string): string {
  return `உங்கள் கூடுதல் தகவல் ${referenceCode} எண்ணுடன் சேர்க்கப்பட்டது.`;
}
