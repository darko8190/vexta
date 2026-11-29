"use client";

import { useTermsText } from "@/hooks/use-terms-text";

/** The terms of use, in full. Shared by the public page and the acceptance window. */
export function TermsText() {
  const { version, updated, sections } = useTermsText();
  return (
    <div className="space-y-5 text-sm leading-relaxed text-foreground">
      <p className="text-xs text-muted-foreground">
        Version {version} — mise à jour le {updated}
      </p>
      {sections.map((section, sectionIndex) => (
        <section key={sectionIndex} className="space-y-2">
          <h2 className="text-sm font-semibold text-foreground">{section.title}</h2>
          {section.paragraphs.map((paragraph, index) => (
            <p key={index} className="whitespace-pre-line text-muted-foreground">
              {paragraph}
            </p>
          ))}
        </section>
      ))}
    </div>
  );
}
