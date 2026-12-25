// The review as four cards. All of it is text from a model, shown as plain text.
import type { ReactNode } from "react";
import type { Review } from "../api/types";
import { CopyButton } from "./CopyButton";

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-300 bg-white p-4">
      <h2 className="mb-2 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Points({ points }: { points: Review["strengths"] }) {
  return (
    <ol className="list-decimal space-y-3 pl-5">
      {points.map((point, index) => (
        <li key={index}>
          <h3 className="font-medium">{point.title}</h3>
          <p className="text-slate-700">{point.detail}</p>
        </li>
      ))}
    </ol>
  );
}

export function ReviewCards({ review, truncated }: { review: Review; truncated: boolean }) {
  return (
    // wrap-anywhere: a long link must not make a phone scroll sideways.
    <div className="space-y-4 wrap-anywhere">
      {truncated && (
        <p className="rounded-xl bg-amber-100 p-4 text-amber-950">
          Your CV is long, so we only read the first 12,000 characters.
        </p>
      )}
      <Card title="Verdict">
        <p>{review.verdict}</p>
      </Card>
      <Card title="Strengths">
        <Points points={review.strengths} />
      </Card>
      <Card title="Fixes">
        <Points points={review.fixes} />
      </Card>
      <Card title="Rewritten bullets">
        <ul className="divide-y divide-slate-200">
          {review.rewrittenBullets.map((bullet, index) => (
            <li key={index} className="space-y-2 py-3 first:pt-0 last:pb-0">
              <p className="text-slate-600">
                <span className="font-medium">Before: </span>
                {bullet.original}
              </p>
              <p className="font-medium">{bullet.rewritten}</p>
              <p className="text-sm text-slate-600">{bullet.reason}</p>
              <CopyButton text={bullet.rewritten} />
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
