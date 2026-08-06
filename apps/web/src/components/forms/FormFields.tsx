import type { InputHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

type TextInputProps = InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  hint?: string;
};

export function TextInput({ label, hint, className, id, ...props }: TextInputProps) {
  const inputId = id ?? label?.toLowerCase().replace(/\s+/g, '-');

  return (
    <label className="block" htmlFor={inputId}>
      {label ? <span className="ref-type-muted mb-1 block text-sm">{label}</span> : null}
      <input
        id={inputId}
        className={cn('ref-field-input w-full', className)}
        {...props}
      />
      {hint ? <span className="ref-type-muted mt-1 block text-xs">{hint}</span> : null}
    </label>
  );
}

type TextAreaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label?: string;
  hint?: string;
};

export function TextArea({ label, hint, className, id, ...props }: TextAreaProps) {
  const inputId = id ?? label?.toLowerCase().replace(/\s+/g, '-');

  return (
    <label className="block" htmlFor={inputId}>
      {label ? <span className="ref-type-muted mb-1 block text-sm">{label}</span> : null}
      <textarea
        id={inputId}
        className={cn('ref-field-input ref-field-input--area w-full', className)}
        {...props}
      />
      {hint ? <span className="ref-type-muted mt-1 block text-xs">{hint}</span> : null}
    </label>
  );
}
