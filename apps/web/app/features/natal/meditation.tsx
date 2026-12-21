import { PAUSE, type Reading } from "./reading";

export function Meditation({ parts }: { parts: Reading["meditation"] }) {
  return (
    <div className="meditation">
      {/* biome-ignore lint/suspicious/noArrayIndexKey: the text never changes order */}
      {parts.map((part, index) => (part === PAUSE ? <Pause key={index} /> : <p key={index}>{part}</p>))}
    </div>
  );
}

function Pause() {
  return (
    <p className="pause" aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <path
          fill="currentColor"
          d="M12 1.5 13.2 10.2 22.5 12 13.2 13.8 12 22.5 10.8 13.8 1.5 12 10.8 10.2Z"
        />
      </svg>
    </p>
  );
}
