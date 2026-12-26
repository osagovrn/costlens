export function LogoMark({ size = 36 }: { size?: number }) {
  return (
    <svg
      className="logo-mark"
      width={size}
      height={size}
      viewBox="0 0 40 40"
      role="img"
      aria-hidden="true"
    >
      <circle cx="17" cy="17" r="10.5" fill="none" stroke="currentColor" strokeWidth="3.2" />
      <path d="m24.5 24.5 9.2 9.2" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="17" cy="17" r="3.2" fill="#238d80" />
      <path d="M11 17.2c1.4-3.1 4-4.9 7.2-5" fill="none" stroke="#b9853e" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

export function Logo() {
  return <LogoMark size={38} />;
}
