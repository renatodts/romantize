import { useId } from "react";
import { Field, FieldDescription, FieldError, FieldLabel } from "./ui/field";
import { Input } from "./ui/input";

interface TextFieldProps extends Omit<React.ComponentProps<"input">, "onChange" | "value"> {
  label: string;
  value: string;
  onValue: (value: string) => void;
  hint?: string;
  problem?: string;
}

export function TextField({ label, value, onValue, hint, problem, className, ...input }: TextFieldProps) {
  const id = useId();
  const notes = [hint && `${id}-hint`, problem && `${id}-problem`].filter(Boolean).join(" ");
  return (
    <Field data-invalid={Boolean(problem)} className={className}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        {...input}
        id={id}
        value={value}
        onChange={(event) => onValue(event.target.value)}
        aria-invalid={Boolean(problem)}
        aria-describedby={notes || undefined}
      />
      {hint && <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>}
      {problem && <FieldError id={`${id}-problem`}>{problem}</FieldError>}
    </Field>
  );
}
