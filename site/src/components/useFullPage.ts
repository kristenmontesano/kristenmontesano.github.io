import { useEffect, useRef } from "react";

/** While active, locks page scrolling and calls `onExit` when Escape is pressed. */
export function useFullPage(active: boolean, onExit: () => void) {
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
    };
  }, [active]);
}
