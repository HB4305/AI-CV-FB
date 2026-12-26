// The two flags, drawn here: Windows shows flag emoji as two letters.
import type { Language } from "../api/types";

export function Flag({ language }: { language: Language }) {
  return (
    <svg viewBox="0 0 30 20" className="h-6 w-9 shrink-0 rounded-sm" aria-hidden="true">
      {language === "vi" ? (
        <>
          <rect width="30" height="20" fill="#da251d" />
          <polygon
            fill="#ffdf00"
            points="15,4 16.35,8.15 20.71,8.15 17.18,10.71 18.53,14.85 15,12.29 11.47,14.85 12.82,10.71 9.29,8.15 13.65,8.15"
          />
        </>
      ) : (
        <>
          <rect width="30" height="20" fill="#fff" />
          {/* 13 stripes: the red ones are every second one. */}
          <path stroke="#b22234" strokeWidth="1.54" d="M0 .77h30M0 3.85h30M0 6.92h30M0 10h30M0 13.08h30M0 16.15h30M0 19.23h30" />
          <rect width="13" height="10.77" fill="#3c3b6e" />
          {/* The stars, as dots: at this size nobody can count their points. */}
          <path stroke="#fff" strokeWidth="1.3" strokeLinecap="round" strokeDasharray="0 3" d="M2 2h10M3.5 4.2h8M2 6.4h10M3.5 8.6h8" />
        </>
      )}
    </svg>
  );
}
