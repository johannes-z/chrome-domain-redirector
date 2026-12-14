import { useEffect, useRef, useState } from 'preact/hooks';
import { type Redirect, RedirectValidationError } from '../redirects';

interface RedirectFormProps {
  editing: Redirect | undefined;
  apply: (source: string, target: string) => Redirect[];
  onSave: (redirects: Redirect[]) => Promise<void>;
  onCancel: () => void;
}

export function RedirectForm({ editing, apply, onSave, onCancel }: RedirectFormProps) {
  const [error, setError] = useState('');
  const sourceInput = useRef<HTMLInputElement>(null);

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
          redirects = apply(text('source'), text('target'));
        } catch (validationError) {
          if (!(validationError instanceof RedirectValidationError)) throw validationError;
          setError(validationError.message);
          return;
        }
        setError('');
        await onSave(redirects);
        form.reset();
      }}
    >
      <input
        ref={sourceInput}
        name="source"
        placeholder="Source, e.g. www.youtube.com/watch"
        defaultValue={editing?.source}
        required
        autocomplete="off"
      />
      <input
        name="target"
        placeholder="Target, e.g. yt.example.org/watch"
        defaultValue={editing?.target}
        required
        autocomplete="off"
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
