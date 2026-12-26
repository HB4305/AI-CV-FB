import { useText } from "../i18n";

export function PrivacyNotice() {
  return <p className="text-sm text-slate-600">{useText().privacy}</p>;
}
