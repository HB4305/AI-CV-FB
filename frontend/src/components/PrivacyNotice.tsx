import { useText } from "../i18n";

export function PrivacyNotice() {
  const text = useText();
  return (
    <div className="space-y-2 text-sm text-slate-600">
      <p>{text.privacy}</p>
      <p>
        {text.agree}{" "}
        {/* A new tab: this one may hold a job description that is not sent yet. */}
        <a className="link" href="/privacy/" target="_blank" rel="noopener">
          {text.privacyLink}
        </a>
      </p>
    </div>
  );
}
