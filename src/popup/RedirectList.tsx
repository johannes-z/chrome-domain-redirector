import type { Redirect } from '../redirects';
import { Switch } from './Switch';

interface RedirectListProps {
  redirects: Redirect[];
  onToggle: (index: number, enabled: boolean) => void;
  onRemove: (index: number) => void;
}

export function RedirectList({ redirects, onToggle, onRemove }: RedirectListProps) {
  if (redirects.length === 0) return <p class="empty">No redirects yet.</p>;

  return (
    <ul class="redirects">
      {redirects.map((redirect, index) => (
        <li key={redirect.source} class={redirect.enabled ? undefined : 'disabled'}>
          <Switch
            checked={redirect.enabled}
            label={`Redirect from ${redirect.source}`}
            onChange={(enabled) => onToggle(index, enabled)}
          />
          <span class="mapping" title={`${redirect.source} → ${redirect.target}`}>
            <span>{redirect.source}</span>
            <span class="target">→ {redirect.target}</span>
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
      ))}
    </ul>
  );
}
