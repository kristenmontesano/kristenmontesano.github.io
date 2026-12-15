export function ExitFullPage({ onExit }: { onExit: () => void }) {
  return (
    <button
      type="button"
      className="game-exit"
      aria-label="Exit full page"
      title="Exit (Esc)"
      onClick={onExit}
    >
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
        <path
          d="M6 6l12 12M18 6L6 18"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>
    </button>
  );
}
