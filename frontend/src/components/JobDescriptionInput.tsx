import { useText } from "../i18n";

const MAX_CHARS = 10_000;

type Props = {
  value: string;
  onChange: (value: string) => void;
};

export function JobDescriptionInput({ value, onChange }: Props) {
  const text = useText();
  const atLimit = value.length >= MAX_CHARS;
  return (
    <div className="space-y-1">
      <label htmlFor="job-description" className="block text-sm font-medium text-slate-700">
        {text.addJobDescription}
      </label>
      {atLimit && (
        <p role="status" className="text-sm text-amber-700">
          {text.jobDescriptionTruncated}
        </p>
      )}
      <textarea
        id="job-description"
        className="w-full rounded-lg border border-slate-500 bg-white px-3 py-2 short:h-16 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        rows={4}
        maxLength={MAX_CHARS}
        placeholder={text.jobDescriptionPlaceholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
