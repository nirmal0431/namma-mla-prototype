import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy — Namma MLA",
  description:
    "How the Namma MLA constituency grievance service handles WhatsApp messages and personal data.",
};

const UPDATED = "12 August 2026";

export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-12">
      <div className="mb-8">
        <div className="flex items-center gap-2">
          <span className="inline-block h-3 w-3 rounded-full bg-teal" />
          <span className="inline-block h-3 w-3 rounded-full bg-gold" />
        </div>
        <h1 className="mt-3 text-2xl font-semibold text-foreground">
          Privacy Policy
        </h1>
        <p className="mt-1 text-sm text-muted">
          Namma MLA — constituency grievance service · Last updated {UPDATED}
        </p>
      </div>

      <div className="space-y-6 text-sm leading-relaxed text-foreground">
        <p>
          Namma MLA is a WhatsApp-based service that lets residents of a
          constituency report civic grievances (such as water, electricity,
          roads, drainage, ration, pension, and certificate issues) to their
          representative&apos;s office. This policy explains what information we
          collect when you message the service and how we use it.
        </p>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-foreground">
            Information we collect
          </h2>
          <ul className="list-disc space-y-1 pl-5 text-muted">
            <li>
              Your WhatsApp phone number, used to identify your report and send
              you status updates.
            </li>
            <li>
              The content of the messages you send — text, and voice notes,
              which are transcribed to text so staff can read them.
            </li>
            <li>
              Information you choose to include in your report, such as the type
              and location of the problem.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-foreground">
            How we use your information
          </h2>
          <ul className="list-disc space-y-1 pl-5 text-muted">
            <li>To register your grievance and give you a tracking reference.</li>
            <li>
              To route the issue to the representative&apos;s office and send you
              updates on its status via WhatsApp.
            </li>
            <li>
              To group similar reports so recurring problems can be resolved
              together.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-foreground">
            Sharing
          </h2>
          <p className="text-muted">
            We do not sell your personal information. Report details are shared
            only with the constituency office staff who act on grievances, and
            with the infrastructure providers that operate the service (such as
            WhatsApp/Meta for messaging and our hosting and database providers).
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-foreground">
            Retention
          </h2>
          <p className="text-muted">
            Reports and their voice recordings are kept as the official record
            of what was submitted, so a resident can prove what they reported and
            when. You may ask us to delete your data (see contact below).
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-foreground">
            Your choices
          </h2>
          <p className="text-muted">
            Messaging the service is voluntary. You can stop at any time by not
            sending further messages, and you can request access to or deletion
            of your information using the contact details below.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-foreground">
            Contact
          </h2>
          <p className="text-muted">
            For any privacy question or request, contact the service operator at{" "}
            <a
              href="mailto:nirmal.wbd@gmail.com"
              className="text-teal underline underline-offset-2"
            >
              nirmal.wbd@gmail.com
            </a>
            .
          </p>
        </section>

        <p className="border-t border-border pt-6 text-xs text-muted">
          This is a prototype service operated for demonstration and pilot
          purposes. This policy may be updated as the service develops.
        </p>
      </div>
    </main>
  );
}
