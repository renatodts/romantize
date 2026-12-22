import type { ComponentProps, FormEvent, ReactNode } from "react";
import { Field } from "../store/field";
import type { Form } from "./use-account";

interface AccountFormProps {
  form: Form;
  onSend: () => Promise<void>;
  /** The button, and what it says meanwhile. */
  action: string;
  busy: string;
  /** Beside what went wrong. */
  help?: ReactNode;
  /** Below the button. */
  after?: ReactNode;
  children: ReactNode;
}

export function AccountForm({ form, onSend, action, busy, help, after, children }: AccountFormProps) {
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!form.sending) void onSend();
  }
  return (
    // "post" keeps a password out of the address, whatever happens.
    <form ref={form.element} className="account-form" method="post" onSubmit={submit} noValidate>
      <fieldset disabled={!form.ready}>
        {children}
        {form.failure && (
          <div className="account-failure" role="alert" tabIndex={-1}>
            <p>{form.failure}</p>
            {help}
          </div>
        )}
        <button type="submit" className="button" disabled={form.sending}>
          {form.sending ? busy : action}
        </button>
        {after}
      </fieldset>
    </form>
  );
}

type FormFieldProps = Omit<ComponentProps<typeof Field>, "problem"> & { within: Form };

export function FormField({ within, onValue, ...field }: FormFieldProps) {
  return (
    <Field
      {...field}
      problem={within.problem(field.name)}
      onValue={(value) => {
        within.clear(field.name);
        onValue(value);
      }}
    />
  );
}
