import { useId } from "react";
import { Field, FieldDescription, FieldError, FieldLabel } from "./ui/field";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";

interface Labeled {
  label: string;
  value: string;
  onValue: (value: string) => void;
  hint?: string;
  problem?: string;
}

type TextFieldProps = Labeled & Omit<React.ComponentProps<"input">, "onChange" | "value">;
type TextAreaProps = Labeled & Omit<React.ComponentProps<"textarea">, "onChange" | "value">;

export const TextField = (props: TextFieldProps) => <LabeledField {...props} as={Input} />;

/** For text in paragraphs. */
export const TextArea = (props: TextAreaProps) => <LabeledField {...props} as={Textarea} />;

interface LabeledFieldProps extends Labeled {
  as: React.ElementType;
  className?: string;
}

function LabeledField({ as: Control, label, value, onValue, hint, problem, className, ...input }: LabeledFieldProps) {
  const id = useId();
  const notes = [hint && `${id}-hint`, problem && `${id}-problem`].filter(Boolean).join(" ");
  return (
    <Field data-invalid={Boolean(problem)} className={className}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Control
        {...input}
        id={id}
        value={value}
        onChange={(event: React.ChangeEvent<HTMLInputElement>) => onValue(event.target.value)}
        aria-invalid={Boolean(problem)}
        aria-describedby={notes || undefined}
      />
      {hint && <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>}
      {problem && <FieldError id={`${id}-problem`}>{problem}</FieldError>}
    </Field>
  );
}
