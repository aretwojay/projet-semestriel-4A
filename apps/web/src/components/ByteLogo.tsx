export function ByteLogo({ className = "" }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label="byte"
      className={"inline-flex items-start font-brand leading-none font-semibold tracking-brand " + className}
    >
      <span aria-hidden="true">byte</span>
      <svg viewBox="0 0 32 32" aria-hidden="true" className="mt-[-0.06em] ml-[0.03em] h-[0.42em] w-[0.42em]">
        <path d="M31 2 23.2 12.6Q21.6 14.6 19 14.6H5.6l5.9-9.8Q13.2 2 16.2 2Z" fill="var(--accent)" />
        <path d="M25.6 17.4 17.8 28Q16.2 30 13.6 30H.2l5.9-9.8q1.7-2.8 4.7-2.8Z" fill="var(--accent)" />
      </svg>
    </span>
  );
}
