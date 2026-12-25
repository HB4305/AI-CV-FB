import type { ApiError } from "../api/types";

type Props = { error: ApiError; action?: { label: string; onClick: () => void } };

export function ErrorNotice({ error, action }: Props) {
  return (
    <div role="alert" className="rounded-xl border border-red-700 bg-red-50 p-4 text-red-900">
      <p>{error.message}</p>
      {action && (
        <button type="button" className="button mt-3 bg-white" onClick={action.onClick}>
          {action.label}
        </button>
      )}
    </div>
  );
}
