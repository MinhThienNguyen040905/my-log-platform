/** Closed envelope with a lime seal. Decorative: the text beside it says what it is. */
export function Envelope({ className = 'h-24' }: { className?: string }) {
  return (
    <svg viewBox="0 0 320 104" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className={`block w-full bg-secondary-fixed ${className}`}>
      <path d="M0 0h320L160 70z" className="fill-tertiary-container stroke-on-surface" strokeWidth="2" />
      <circle cx="160" cy="65" r="14" className="fill-primary-container stroke-on-surface" strokeWidth="2" />
    </svg>
  );
}
