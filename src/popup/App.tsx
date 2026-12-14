import { useState } from 'preact/hooks';
import type { Settings } from '../redirects';
import { AddRedirectForm } from './AddRedirectForm';
import { RedirectList } from './RedirectList';
import { Switch } from './Switch';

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
        <Switch checked={settings.enabled} label="All redirects" onChange={(enabled) => void save({ enabled })} />
      </header>
      <p class="status">{settings.enabled ? 'Redirects are active' : 'Redirects are paused'}</p>

      <RedirectList
        redirects={settings.redirects}
        onToggle={(index, enabled) =>
          void save({ redirects: settings.redirects.map((redirect, i) => (i === index ? { ...redirect, enabled } : redirect)) })
        }
        onRemove={(index) => void save({ redirects: settings.redirects.filter((_, i) => i !== index) })}
      />
      <AddRedirectForm
        existing={settings.redirects}
        onAdd={(redirect) => save({ redirects: [...settings.redirects, redirect] })}
      />
    </main>
  );
}
