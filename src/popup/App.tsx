import { useState } from 'preact/hooks';
import { assertRegexSupported, createRedirect, type Settings, updateRedirect } from '../redirects';
import { RedirectForm } from './RedirectForm';
import { RedirectList } from './RedirectList';
import { Switch } from './Switch';

export function App({ initialSettings }: { initialSettings: Settings }) {
  const [settings, setSettings] = useState(initialSettings);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const { redirects } = settings;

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
        redirects={redirects}
        editingIndex={editingIndex}
        onToggle={(index, enabled) =>
          void save({ redirects: redirects.map((redirect, i) => (i === index ? { ...redirect, enabled } : redirect)) })
        }
        onEdit={setEditingIndex}
        onRemove={(index) => {
          setEditingIndex(null);
          void save({ redirects: redirects.filter((_, i) => i !== index) });
        }}
      />
      <RedirectForm
        key={editingIndex ?? 'new'}
        editing={editingIndex === null ? undefined : redirects[editingIndex]}
        apply={async (kind, source, target) => {
          const updated =
            editingIndex === null
              ? [...redirects, createRedirect(kind, source, target, redirects)]
              : updateRedirect(redirects, editingIndex, kind, source, target);
          await assertRegexSupported(updated);
          return updated;
        }}
        onSave={async (updated) => {
          await save({ redirects: updated });
          setEditingIndex(null);
        }}
        onCancel={() => setEditingIndex(null)}
      />
    </main>
  );
}
