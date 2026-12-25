// Keeps the newest text in view, until the user scrolls up to read something else.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

const NEAR_END_PX = 48;

export function useAutoScroll(contentKey: unknown) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [atBottom, setAtBottom] = useState(true);
  const follow = useRef(true);
  const shown = useRef(contentKey);
  // Where the box was, and how long its content was, when last looked at.
  const last = useRef({ top: 0, height: 0 });

  const remember = useCallback((box: HTMLDivElement) => {
    last.current = { top: box.scrollTop, height: box.scrollHeight };
  }, []);

  const scrollToEnd = useCallback(
    (box: HTMLDivElement) => {
      box.scrollTop = box.scrollHeight;
      remember(box);
    },
    [remember],
  );

  useEffect(() => {
    const box = containerRef.current;
    if (!box) return;
    const onScroll = () => {
      const below = box.scrollHeight - box.scrollTop - box.clientHeight;
      follow.current = below <= NEAR_END_PX;
      setAtBottom(follow.current);
      remember(box);
    };
    box.addEventListener("scroll", onScroll, { passive: true });
    return () => box.removeEventListener("scroll", onScroll);
  }, [remember]);

  // A layout effect runs before the browser paints, so the new text never flashes out of view.
  useLayoutEffect(() => {
    // Not on the first screen: the review is read from its top.
    if (Object.is(shown.current, contentKey)) return;
    shown.current = contentKey;
    const box = containerRef.current;
    if (!box) return;

    // The user may have just scrolled up: the browser reports that only with its next frame,
    // and new text can arrive first. The smaller height covers content that got shorter.
    const height = Math.min(last.current.height, box.scrollHeight);
    const below = height - box.scrollTop - box.clientHeight;
    if (box.scrollTop < last.current.top && below > NEAR_END_PX) follow.current = false;

    if (follow.current) scrollToEnd(box);
  }, [contentKey, scrollToEnd]);

  const jumpToLatest = useCallback(() => {
    follow.current = true;
    setAtBottom(true);
    if (containerRef.current) scrollToEnd(containerRef.current);
  }, [scrollToEnd]);

  return { containerRef, atBottom, jumpToLatest };
}
