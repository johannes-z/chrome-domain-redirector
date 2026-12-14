import type { Redirect } from '../redirects';

interface RedirectListProps {
  redirects: Redirect[];
  onRemove: (index: number) => void;
}

export function RedirectList({ redirects, onRemove }: RedirectListProps) {
  if (redirects.length === 0) return <p class="empty">No redirects yet.</p>;

  return (
    <ul class="redirects">
      {redirects.map((redirect, index) => {
        const mapping = `${redirect.source} → ${redirect.target}`;
        return (
          <li key={redirect.source}>
            <span class="mapping" title={mapping}>
              {mapping}
            </span>
            <button
              type="button"
              class="remove"
              aria-label={`Remove redirect from ${redirect.source}`}
              onClick={() => onRemove(index)}
            >
              ✕
            </button>
          </li>
        );
      })}
    </ul>
  );
}
