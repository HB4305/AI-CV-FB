// The improved CV, as it will look in the PDF. Every line can be changed by clicking on it.
import "computer-modern/cmu-serif.css";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { CvDraft, Line, Review } from "../api/types";
import { useText } from "../i18n";
import { saveFile } from "../utils/saveFile";
import { EditableLine } from "./EditableLine";
import { applyEdits, fileNameOf, gapsOf, type Edits } from "./edits";
import { GAP, MARGIN, SIZE } from "./layout";

type Props = {
  draft: CvDraft;
  fixes: Review["fixes"];
  edits: Edits;
  onEdit: (path: string, text: string) => void;
  onBack: () => void;
};

const pt = (points: number) => `calc(var(--pt) * ${points})`;
const size = ([font, line]: readonly [number, number]): CSSProperties => ({
  fontSize: pt(font),
  lineHeight: line / font,
});

export function CvEditor({ draft, fixes, edits, onEdit, onBack }: Props) {
  const text = useText();
  const [editing, setEditing] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const gaps = gapsOf(draft, edits);

  // The button that opened this is gone, so the focus needs a place.
  useEffect(() => scroller.current?.focus(), []);

  const field = (path: string, line: Line | string) => {
    const now = typeof line === "string" ? { text: line } : line;
    return (
      <EditableLine
        key={path}
        line={now}
        value={edits[path] ?? now.text}
        editing={editing === path}
        onOpen={() => setEditing(path)}
        onChange={(next) => onEdit(path, next)}
        onClose={() => setEditing((open) => (open === path ? undefined : open))}
      />
    );
  };

  function openGap() {
    // The next one after the line that is open, or the first one.
    const next = gaps.find((path) => path !== editing) ?? gaps[0];
    setEditing(next);
    // The box gets the focus by itself, which also scrolls it into view.
  }

  async function exportPdf() {
    setFailed(false);
    setBusy(true);
    try {
      const cv = applyEdits(draft, edits);
      const { makePdf } = await import("./CvPdf");
      saveFile(await makePdf(cv), fileNameOf(cv.name));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div
        ref={scroller}
        role="region"
        aria-label={text.cvPreview}
        tabIndex={0} // so that the keyboard can scroll it
        className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-700"
      >
        <button type="button" className="button bg-white" onClick={onBack}>
          {text.backToReview}
        </button>
        <p>{text.cvHelp}</p>
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-700">
          <li className="flex items-center gap-2">
            <span aria-hidden className="h-4 w-4 border-l-4 border-sky-600 bg-sky-50" />
            {text.cvLegendChanged}
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden className="h-4 w-4 rounded-sm bg-amber-300" />
            {text.cvLegendGap}
          </li>
        </ul>
        <details className="rounded-xl border border-slate-300 bg-white p-4 text-sm wrap-anywhere">
          <summary className="cursor-pointer font-medium">{text.cvFixes}</summary>
          <p className="mt-2">{text.cvFixesHelp}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {fixes.map(({ title, detail }, index) => (
              <li key={index}>
                <span className="font-medium">{title}</span>: {detail}
              </li>
            ))}
          </ul>
        </details>
        {draft.missing.length > 0 && (
          <div className="rounded-xl bg-amber-100 p-4 text-sm wrap-anywhere text-amber-950">
            <p className="font-medium">{text.cvMissing}</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {draft.missing.map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="cv-sheet">
          <div
            className="cv-page"
            style={{ padding: `${pt(MARGIN.top)} min(${pt(MARGIN.side)}, 8cqw)`, ...size(SIZE.body) }}
          >
            <div className="text-center" style={{ marginBottom: pt(GAP.header) }}>
              <div className="font-bold" style={size(SIZE.name)}>
                {field("name", draft.name)}
              </div>
              <div className="font-bold" style={{ ...size(SIZE.headline), marginTop: pt(GAP.headline) }}>
                {field("headline", draft.headline)}
              </div>
              <div style={{ ...size(SIZE.contact), marginTop: pt(GAP.contact) }}>
                {field("contact", draft.contact.join(" | "))}
              </div>
            </div>

            {draft.sections.map(({ title, education, lines, entries }, s) => (
              <section key={s} style={{ marginTop: pt(GAP.section) }}>
                <h2
                  className="border-b border-black font-bold"
                  style={{ ...size(SIZE.title), paddingBottom: pt(GAP.rule), marginBottom: pt(GAP.afterRule) }}
                >
                  {field(`s${s}.title`, title)}
                </h2>
                <Stack>{lines.map((line, l) => field(`s${s}.l${l}`, line))}</Stack>
                {entries.map(({ name, date, meta, bullets }, e) => {
                  const path = `s${s}.e${e}`;
                  return (
                    <div key={e} style={{ marginTop: pt(education ? 0 : GAP.entry) }}>
                      <div className="flex flex-wrap items-baseline justify-between" style={{ columnGap: pt(12) }}>
                        <div
                          className="min-w-0 flex-1 basis-60 font-bold"
                          style={size(education ? SIZE.body : SIZE.entry)}
                        >
                          {field(`${path}.name`, name)}
                        </div>
                        <div
                          className={`${education ? "" : "font-bold"} ${editing === `${path}.date` ? "basis-full" : ""}`}
                          style={size(education ? SIZE.body : SIZE.date)}
                        >
                          {field(`${path}.date`, date)}
                        </div>
                      </div>
                      <div
                        style={{
                          ...size(education ? SIZE.body : SIZE.meta),
                          marginTop: pt(education ? GAP.detail : GAP.meta),
                        }}
                      >
                        {field(`${path}.meta`, meta)}
                      </div>
                      <ul style={{ marginTop: pt(GAP.bullets) }}>
                        {bullets.map((line, b) => (
                          <li key={b} className="flex" style={{ marginBottom: pt(GAP.line) }}>
                            <span aria-hidden className="shrink-0" style={{ width: pt(GAP.indent) }}>
                              •
                            </span>
                            <div className="min-w-0 flex-1 sm:text-justify">
                              {field(`${path}.b${b}`, line)}
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </section>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-slate-300 p-3 short:p-2">
        <p role="status" className="mr-auto">
          {busy ? text.makingPdf : gaps.length ? text.cvGapsLeft(gaps.length) : text.cvReady}
        </p>
        {failed && (
          <p role="alert" className="basis-full text-red-900">
            {text.pdfFailed}
          </p>
        )}
        {gaps.length ? (
          <button type="button" className="button bg-white" onClick={openGap}>
            {text.fillIn}
          </button>
        ) : (
          <button
            type="button"
            className="button bg-white"
            disabled={busy}
            onClick={() => void exportPdf()}
          >
            {text.exportPdf}
          </button>
        )}
      </div>
    </>
  );
}

// Lines with the space of the template between them.
function Stack({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col sm:text-justify" style={{ gap: pt(GAP.line) }}>
      {children}
    </div>
  );
}
