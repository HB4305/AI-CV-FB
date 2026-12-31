import { useEffect, useState } from "react";
import { ErrorNotice } from "../components/ErrorNotice";
import { fetchUsage, type DayUsage } from "./api";
import { useProblem } from "./shared";
import { useAdminText, useFormats } from "./text";

const METRICS = [
  "upload",
  "review",
  "translation",
  "asked",
  "question",
  "helpful",
  "notHelpful",
  "serverErrors",
] as const;

export function UsageView({ onExpired }: { onExpired: () => void }) {
  const text = useAdminText();
  const { dayText, numberText } = useFormats();
  const [days, setDays] = useState<DayUsage[]>();
  const { problem, report } = useProblem(onExpired);

  useEffect(() => {
    fetchUsage().then((usage) => setDays(usage.days), report);
  }, [report]);

  if (!days) {
    return problem ? <ErrorNotice error={problem} /> : <p role="status">{text.loading}</p>;
  }

  // The newest day comes first. Days with nothing are not listed.
  const used = days.filter((day) => METRICS.some((metric) => day[metric] > 0));

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">{text.usageNote}</p>
      <table className="w-full">
        <caption className="pb-2 text-left text-lg font-semibold">{text.totals}</caption>
        <thead className="border-b border-slate-300 text-sm text-slate-600">
          <tr>
            <td />
            <th scope="col" className="py-1 pl-2 text-right font-semibold">
              {text.today}
            </th>
            <th scope="col" className="py-1 pl-2 text-right font-semibold">
              {text.lastDays(days.length)}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {METRICS.map((metric) => (
            <tr key={metric}>
              <th scope="row" className="py-2 text-left font-normal">
                {text.metrics[metric]}
              </th>
              <td className="py-2 pl-2 text-right tabular-nums">{numberText(days[0]![metric])}</td>
              <td className="py-2 pl-2 text-right tabular-nums">
                {numberText(days.reduce((sum, day) => sum + day[metric], 0))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {used.length === 0 ? (
        <p>{text.noUse(days.length)}</p>
      ) : (
        <section aria-labelledby="by-day" className="space-y-2">
          <h2 id="by-day" className="text-lg font-semibold">
            {text.byDay}
          </h2>
          <ul className="space-y-2">
            {used.map((day) => (
              <li key={day.date} className="rounded-xl border border-slate-300 p-3">
                <span className="block text-sm font-semibold">{dayText(day.date)}</span>
                <span className="block text-sm">
                  {METRICS.filter((metric) => day[metric] > 0)
                    .map((metric) => `${text.metrics[metric]}: ${numberText(day[metric])}`)
                    .join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
