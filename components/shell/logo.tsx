export function LogoMark({ className = "size-6" }: { className?: string }) {
  // Original mark: two offset rounded frames.
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect x="3" y="7" width="20" height="20" rx="5" fill="none" stroke="currentColor" strokeWidth="2.5" opacity="0.45" />
      <rect x="9" y="3" width="20" height="20" rx="5" fill="currentColor" />
      <path d="M14 10h10M14 14h10M14 18h6" stroke="var(--background, #fff)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
