import { type ComponentProps, useId } from "react";

interface FieldProps extends Omit<ComponentProps<"input">, "id" | "onChange" | "value"> {
  label: string;
  name: string;
  value: string;
  onValue: (value: string) => void;
  hint?: string;
  problem?: string;
}

/** A line to type on, with its name above and what is wrong with it below. */
export function Field({ label, value, onValue, hint, problem, className = "", ...input }: FieldProps) {
  const id = useId();
  const note = problem ?? hint;
  return (
    <div className={`field ${className}`}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        value={value}
        onChange={(event) => onValue(event.target.value)}
        aria-invalid={Boolean(problem)}
        aria-describedby={note ? `${id}-note` : undefined}
        {...input}
      />
      {note && (
        <p id={`${id}-note`} className={problem ? "field-problem" : "field-hint"}>
          {note}
        </p>
      )}
    </div>
  );
}
