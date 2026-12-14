import { useState } from 'preact/hooks';
import type { Settings } from '../redirects';
import { AddRedirectForm } from './AddRedirectForm';
import { RedirectList } from './RedirectList';

export function App({ initialSettings }: { initialSettings: Settings }) {
  const [settings, setSettings] = useState(initialSettings);

  async function save(changes: Partial<Settings>) {
    await chrome.storage.sync.set<Settings>(changes);
    setSettings((current) => ({ ...current, ...changes }));
  }

  return (
    <main class={settings.enabled ? undefined : 'paused'}>
      <header>
        <h1>Domain Redirector</h1>
        <label class="switch" title="Enable or pause all redirects">
          <input
            type="checkbox"
            checked={settings.enabled}
            onChange={(event) => void save({ enabled: event.currentTarget.checked })}
          />
          <span class="track" aria-hidden="true" />
          <span class="visually-hidden">Redirects enabled</span>
        </label>
      </header>
      <p class="status">{settings.enabled ? 'Redirects are active' : 'Redirects are paused'}</p>

      <RedirectList
        redirects={settings.redirects}
        onRemove={(index) => void save({ redirects: settings.redirects.filter((_, i) => i !== index) })}
      />
      <AddRedirectForm
        existing={settings.redirects}
        onAdd={(redirect) => save({ redirects: [...settings.redirects, redirect] })}
      />
    </main>
  );
}
