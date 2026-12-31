// The page at /privacy/. It has its own HTML file, so the app does not load its words.
import { useEffect, useState } from "react";
import type { Language } from "../api/types";
import { LanguageMenu } from "../components/LanguageMenu";
import { initialLanguage, LanguageContext, saveLanguage, TEXT } from "../i18n";
import { CONTACT_EMAIL, PRIVACY, type Part } from "./text";

export function PrivacyPage() {
  const [language, setLanguage] = useState(initialLanguage);
  const text = PRIVACY[language];

  useEffect(() => {
    document.documentElement.lang = language;
    document.title = `${text.title} - ${TEXT[language].title}`;
  }, [language, text]);

  function changeLanguage(next: Language) {
    saveLanguage(next);
    setLanguage(next);
  }

  return (
    <LanguageContext value={language}>
      <div className="safe-area sheet mx-auto min-h-dvh max-w-3xl">
        <header className="flex items-center gap-2 border-b border-line px-4 py-3">
          <h1 className="title mr-auto text-xl font-semibold sm:text-2xl">{text.title}</h1>
          <LanguageMenu onChange={changeLanguage} />
        </header>
        <main className="space-y-8 p-4">
          <p>
            <a className="link" href="/">
              {text.back}
            </a>
          </p>
          <p>{text.intro}</p>
          <PartText part={text.privacy} />
          <PartText part={text.terms} />
          <section className="space-y-2">
            <h2 className="text-xl font-semibold">{text.contact}</h2>
            <p>
              {text.contactText}{" "}
              <a className="link" href={`mailto:${CONTACT_EMAIL}`}>
                {CONTACT_EMAIL}
              </a>
            </p>
          </section>
          <p className="text-sm text-muted">{text.updated}</p>
        </main>
      </div>
    </LanguageContext>
  );
}

function PartText({ part }: { part: Part }) {
  return (
    <section className="space-y-4">
      <h2 className="text-xl font-semibold">{part.title}</h2>
      {part.sections.map(({ title, points }) => (
        <div key={title} className="space-y-2">
          <h3 className="font-semibold">{title}</h3>
          <ul className="list-disc space-y-1 pl-5">
            {points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
