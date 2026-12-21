import type { ReactNode } from "react";

function NatalDivider({ children }: { children: ReactNode }) {
  return (
    <div className="natal-divider" aria-hidden="true">
      <svg viewBox="0 0 240 32" fill="none" xmlns="http://www.w3.org/2000/svg">
        {children}
      </svg>
    </div>
  );
}

export function StarDivider() {
  return (
    <NatalDivider>
      <path d="M8 16H96" stroke="#e4c9a4" strokeOpacity="0.85" />
      <path
        d="M120 4l2.2 8.2L130.4 16 122.2 18.2 120 26.4 117.8 18.2 109.6 16l8.2-3.8L120 4z"
        fill="#e4c9a4"
      />
      <path d="M144 16h88" stroke="#e4c9a4" strokeOpacity="0.85" />
    </NatalDivider>
  );
}

export function BellDivider() {
  return (
    <NatalDivider>
      <path d="M8 16H98" stroke="#e4c9a4" strokeWidth="1.15" />
      <path
        fill="#e4c9a4"
        d="M118.3 5.4a1.7 1.7 0 1 1 3.4 0 1.7 1.7 0 1 1-3.4 0zM120 8.4c-7.6 1.4-11.4 6.8-11.4 11.6l-2.6 2.8h28l-2.6-2.8c0-4.8-3.8-10.2-11.4-11.6zM107.6 24h24.8v1.7h-24.8zM117 26.2a3 3.3 0 1 0 6 0 3 3.3 0 1 0-6 0z"
      />
      <path d="M142 16h90" stroke="#e4c9a4" strokeWidth="1.15" />
    </NatalDivider>
  );
}
