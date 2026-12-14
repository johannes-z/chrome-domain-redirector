import type { Redirect } from '../redirects';
import { Switch } from './Switch';

interface RedirectListProps {
  redirects: Redirect[];
  editingIndex: number | null;
  onToggle: (index: number, enabled: boolean) => void;
  onEdit: (index: number) => void;
  onRemove: (index: number) => void;
}

export function RedirectList({ redirects, editingIndex, onToggle, onEdit, onRemove }: RedirectListProps) {
  if (redirects.length === 0) return <p class="empty">No redirects yet.</p>;

  return (
    <ul class="redirects">
      {redirects.map((redirect, index) => (
        <li
          key={`${redirect.kind}:${redirect.source}`}
          class={[redirect.enabled ? '' : 'disabled', index === editingIndex ? 'editing' : ''].join(' ').trim()}
        >
          <Switch
            checked={redirect.enabled}
            label={`Redirect from ${redirect.source}`}
            onChange={(enabled) => onToggle(index, enabled)}
          />
          <span
            class={redirect.kind === 'regex' ? 'mapping mono' : 'mapping'}
            title={`${redirect.source} → ${redirect.target}`}
          >
            <span>
              {redirect.kind === 'regex' && <span class="badge">regex</span>}
              {redirect.source}
            </span>
            <span class="target">→ {redirect.target}</span>
          </span>
          <button
            type="button"
            class="icon"
            aria-label={`Edit redirect from ${redirect.source}`}
            aria-pressed={index === editingIndex}
            onClick={() => onEdit(index)}
          >
            ✎
          </button>
          <button
            type="button"
            class="icon remove"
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
