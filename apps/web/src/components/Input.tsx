interface InputProps {
  id: string;
  label: string;
  value: string;
  onChange: (newValue: string) => void;
  placeholder?: string;
  hint?: string;
  error?: string | undefined;
}

export function Input({ id, label, value, onChange, placeholder, hint, error }: InputProps) {
  let inputClasses = "field-input";
  if (error) {
    inputClasses = "field-input field-input-error";
  }

  return (
    <div>
      <label htmlFor={id} className="field-label">
        {label}
      </label>

      <input
        id={id}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : false}
        aria-describedby={id + "-message"}
        className={inputClasses}
      />

      {error && (
        <p id={id + "-message"} className="field-error">
          {error}
        </p>
      )}

      {!error && hint && (
        <p id={id + "-message"} className="field-hint">
          {hint}
        </p>
      )}
    </div>
  );
}
