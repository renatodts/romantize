import type { ScentNote } from "./reading";

export function ScentNotes({ aroma, notes }: { aroma: string; notes: ScentNote[] }) {
  return (
    <section className="scent" aria-labelledby="aroma-titulo">
      <h2 id="aroma-titulo">O aroma</h2>
      <p className="aroma-name">{aroma}</p>
      <ul className="notes">
        {notes.map(({ label, text, drawing }) => (
          <li key={label}>
            <svg viewBox="0 0 64 64" aria-hidden="true">
              {drawing}
            </svg>
            <div>
              <p className="kicker">{label}</p>
              <p className="note">{text}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="weight">Vela aromática · 150g</p>
    </section>
  );
}
