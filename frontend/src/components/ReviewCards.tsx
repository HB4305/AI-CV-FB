// The review as four cards. All of it is text from a model, shown as plain text.
import type { ReactNode } from "react";
import type { Review } from "../api/types";
import { useText } from "../i18n";
import { CopyButton } from "./CopyButton";

type CardProps = { title: string; className?: string; children: ReactNode };

function Card({ title, className = "", children }: CardProps) {
  return (
    <section className={`rounded-xl border border-line bg-sheet p-4 ${className}`}>
      <h2 className="mb-2 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Points({ points }: { points: Review["strengths"] }) {
  return (
    <ol className="list-decimal space-y-3 pl-5 marker:font-semibold marker:text-pen">
      {points.map((point, index) => (
        <li key={index}>
          <h3 className="font-medium">{point.title}</h3>
          <p className="text-muted">{point.detail}</p>
        </li>
      ))}
    </ol>
  );
}

export function ReviewCards({ review, truncated }: { review: Review; truncated: boolean }) {
  const text = useText();
  return (
    // wrap-anywhere: a long link must not make a phone scroll sideways.
    <div className="review space-y-4 wrap-anywhere">
      {truncated && (
        <p className="rounded-xl bg-amber-100 p-4 text-amber-950">
          {text.truncated}
        </p>
      )}
      <Card title={text.verdict} className="border-l-4 border-l-pen">
        <p>{review.verdict}</p>
      </Card>
      <Card title={text.strengths}>
        <Points points={review.strengths} />
      </Card>
      <Card title={text.fixes}>
        <Points points={review.fixes} />
      </Card>
      <Card title={text.rewrittenBullets}>
        <ul className="divide-y divide-line">
          {review.rewrittenBullets.map((bullet, index) => (
            <li key={index} className="space-y-2 py-3 first:pt-0 last:pb-0">
              <p className="border-l-2 border-line pl-3 text-muted">
                <span className="font-medium">{text.before}</span>
                {bullet.original}
              </p>
              <p className="font-medium">
                <span className="box-decoration-clone bg-mark px-1">{bullet.rewritten}</span>
              </p>
              <p className="text-sm text-muted">{bullet.reason}</p>
              <CopyButton text={bullet.rewritten} />
            </li>
          ))}
        </ul>
      </Card>
      {review.tokens && <p className="text-sm text-muted">{text.tokensUsed(review.tokens)}</p>}
    </div>
  );
}
