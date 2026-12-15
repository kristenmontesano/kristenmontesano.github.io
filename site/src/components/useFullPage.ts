import { useEffect, useRef, type RefObject } from "react";

/** While active, locks page scrolling and calls `onExit` when Escape is pressed.
 *  When leaving full page, scrolls `scrollRef` back into view. */
export function useFullPage(
  active: boolean,
  onExit: () => void,
  scrollRef?: RefObject<HTMLElement | null>,
) {
  const exitRef = useRef(onExit);
  exitRef.current = onExit;

  useEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    root.classList.add("is-game-fullpage");
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") exitRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      root.classList.remove("is-game-fullpage");
      window.removeEventListener("keydown", onKey);
      // Wait a frame so the game is back in normal flow before scrolling to it.
      requestAnimationFrame(() => {
        scrollRef?.current?.scrollIntoView({ block: "center", behavior: "auto" });
      });
    };
  }, [active, scrollRef]);
}
