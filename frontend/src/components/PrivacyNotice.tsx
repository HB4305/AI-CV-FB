export function PrivacyNotice() {
  return (
    <p className="text-sm text-slate-600">
      Your CV text is deleted when you start over or close the chat, or after 30 minutes of
      inactivity. We send it to Google Gemini or Cloudflare to generate feedback. On the free tier,
      Google may use this content to improve its products.
    </p>
  );
}
