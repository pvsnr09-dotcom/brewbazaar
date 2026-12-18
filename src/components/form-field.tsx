type Props = {
  label: string;
  name: string;
  type?: "text" | "email" | "password" | "tel";
  inputMode?: "text" | "numeric" | "tel";
  maxLength?: number;
  placeholder?: string;
  autoComplete?: string;
  error?: string;
  hint?: string;
  required?: boolean;
  testId?: string;
};

/** Labelled input with its error linked via aria-describedby. */
export function FormField({
  label,
  name,
  type = "text",
  inputMode,
  maxLength,
  placeholder,
  autoComplete,
  error,
  hint,
  required = true,
  testId,
}: Props) {
  const id = `field-${name}`;
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null]
    .filter(Boolean)
    .join(" ");
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
        {!required && (
          <span className="font-normal text-brown-muted"> (optional)</span>
        )}
      </label>
      <input
        id={id}
        name={name}
        type={type}
        inputMode={inputMode}
        maxLength={maxLength}
        placeholder={placeholder}
        autoComplete={autoComplete}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        data-testid={testId}
        className="mt-1 block min-h-11 w-full rounded-lg border border-line bg-white px-3 py-2 text-brown focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brown aria-invalid:border-coffee"
      />
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-brown-muted">
          {hint}
        </p>
      )}
      {error && (
        <p
          id={`${id}-error`}
          className="mt-1 text-sm text-coffee"
          data-testid={`${name}-error`}
        >
          {error}
        </p>
      )}
    </div>
  );
}
