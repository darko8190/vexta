import { TERMS_UPDATED, TERMS_VERSION, termsSections } from "@/lib/terms";

/** The terms of use, in full. Shared by the public page and the acceptance window. */
export function TermsText() {
  return (
    <div className="space-y-5 text-sm leading-relaxed text-foreground">
      <p className="text-xs text-muted-foreground">
        Version {TERMS_VERSION} — mise à jour le {TERMS_UPDATED}
      </p>
      {termsSections.map((section) => (
        <section key={section.title} className="space-y-2">
          <h2 className="text-sm font-semibold text-foreground">{section.title}</h2>
          {section.paragraphs.map((paragraph, index) => (
            <p key={index} className="text-muted-foreground">
              {paragraph}
            </p>
          ))}
        </section>
      ))}
    </div>
  );
}
