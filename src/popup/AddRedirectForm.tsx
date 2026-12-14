import { useState } from 'preact/hooks';
import { createRedirect, type Redirect } from '../redirects';

interface AddRedirectFormProps {
  existing: Redirect[];
  onAdd: (redirect: Redirect) => Promise<void>;
}

export function AddRedirectForm({ existing, onAdd }: AddRedirectFormProps) {
  const [error, setError] = useState('');

  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        let redirect: Redirect;
        try {
          redirect = createRedirect(String(data.get('source')), String(data.get('target')), existing);
        } catch (validationError) {
          if (!(validationError instanceof Error)) throw validationError;
          setError(validationError instanceof TypeError ? 'Enter a valid domain or URL.' : validationError.message);
          return;
        }
        setError('');
        await onAdd(redirect);
        form.reset();
      }}
    >
      <input name="source" placeholder="Source, e.g. www.youtube.com/watch" required autocomplete="off" />
      <input name="target" placeholder="Target, e.g. yt.example.org/watch" required autocomplete="off" />
      <button type="submit">Add redirect</button>
      <p class="error" role="alert">
        {error}
      </p>
    </form>
  );
}
