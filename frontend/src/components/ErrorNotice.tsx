import { useEffect, useState } from "react";
import type { ApiError } from "../api/types";
import { useText } from "../i18n";

type Props = { error: ApiError; action?: { label: string; onClick: () => void } };

// Counts down to a moment, not by ticks: a browser slows the timers of a hidden tab.
function useSecondsLeft(seconds: number): number {
  const [end] = useState(() => Date.now() + seconds * 1000);
  const [left, setLeft] = useState(seconds);

  const over = left <= 0;
  useEffect(() => {
    if (over) return;
    const timer = setInterval(() => setLeft(Math.ceil((end - Date.now()) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [end, over]);

  return left;
}

function timeText(left: number, text: ReturnType<typeof useText>): string {
  if (left < 60) return `${left} s`;
  return left <= 3600 ? text.minutes(Math.ceil(left / 60)) : text.hours(Math.ceil(left / 3600));
}

// For an error without a button, such as a refused upload.
function WaitingTime({ wait }: { wait: number }) {
  const left = useSecondsLeft(wait);
  const text = useText();
  return left > 0 && <p className="mt-2">{text.tryAgainIn(timeText(left, text))}</p>;
}

// The button waits as long as the server asked for.
function ActionButton({ label, onClick, wait }: NonNullable<Props["action"]> & { wait: number }) {
  const left = useSecondsLeft(wait);
  const text = useText();

  return (
    <button type="button" className="button mt-3 bg-white" disabled={left > 0} onClick={onClick}>
      {left > 0 ? text.retryIn(label, timeText(left, text)) : label}
    </button>
  );
}

export function ErrorNotice({ error, action }: Props) {
  const message = useText().errors[error.code] ?? error.message;
  const wait = error.retryAfterSeconds ?? 0;
  return (
    <div role="alert" className="rounded-xl border border-red-700 bg-red-50 p-4 text-red-900">
      <p>{message}</p>
      {action && <ActionButton {...action} wait={wait} />}
      {!action && wait > 0 && <WaitingTime wait={wait} />}
    </div>
  );
}
