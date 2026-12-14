import { useEffect, useRef, useState } from 'preact/hooks';
import { type Redirect, type RedirectKind, RedirectValidationError } from '../redirects';

interface RedirectFormProps {
  editing: Redirect | undefined;
  apply: (kind: RedirectKind, source: string, target: string) => Promise<Redirect[]>;
  onSave: (redirects: Redirect[]) => Promise<void>;
  onCancel: () => void;
}

const placeholders: Record<RedirectKind, { source: string; target: string }> = {
  simple: { source: 'Source, e.g. www.youtube.com/watch', target: 'Target, e.g. yt.example.org/watch' },
  regex: {
    source: 'Pattern, e.g. ^https?://www\\.youtube\\.com/@(.*)$',
    target: 'Target, e.g. https://yt.example.org/@$1',
  },
};

export function RedirectForm({ editing, apply, onSave, onCancel }: RedirectFormProps) {
  const [kind, setKind] = useState<RedirectKind>(editing?.kind ?? 'simple');
  const [error, setError] = useState('');
  const sourceInput = useRef<HTMLInputElement>(null);
  const targetInput = useRef<HTMLInputElement>(null);

  // Mount-only: App remounts the form per edited entry, and autoFocus has no effect on inserted elements.
  useEffect(() => {
    if (editing) sourceInput.current?.select();
  }, []);

  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        const text = (name: string) => {
          const value = data.get(name);
          if (typeof value !== 'string') throw new Error(`Form has no text field "${name}".`);
          return value;
        };
        let redirects: Redirect[];
        try {
          redirects = await apply(kind, text('source'), text('target'));
        } catch (validationError) {
          if (!(validationError instanceof RedirectValidationError)) throw validationError;
          setError(validationError.message);
          return;
        }
        setError('');
        await onSave(redirects);
        // Not form.reset(): it would also uncheck the type radios, whose state lives in `kind`.
        for (const input of [sourceInput.current, targetInput.current]) if (input) input.value = '';
      }}
    >
      <div class="kinds" role="radiogroup" aria-label="Entry type">
        {(['simple', 'regex'] as const).map((option) => (
          <label key={option}>
            <input
              type="radio"
              name="kind"
              value={option}
              checked={kind === option}
              onChange={() => {
                setKind(option);
                setError('');
              }}
            />
            {option === 'simple' ? 'Domain / path' : 'Regex'}
          </label>
        ))}
      </div>
      <input
        ref={sourceInput}
        name="source"
        class={kind === 'regex' ? 'mono' : undefined}
        placeholder={placeholders[kind].source}
        defaultValue={editing?.source}
        required
        autocomplete="off"
        spellcheck={false}
      />
      <input
        ref={targetInput}
        name="target"
        class={kind === 'regex' ? 'mono' : undefined}
        placeholder={placeholders[kind].target}
        defaultValue={editing?.target}
        required
        autocomplete="off"
        spellcheck={false}
      />
      <div class="actions">
        <button type="submit">{editing ? 'Save changes' : 'Add redirect'}</button>
        {editing && (
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
      <p class="error" role="alert">
        {error}
      </p>
    </form>
  );
}
