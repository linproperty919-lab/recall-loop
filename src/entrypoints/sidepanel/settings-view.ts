/** Settings: daily reminder, goal, session size, and backup (export / import). */
import { clear, h } from '@/lib/dom';
import { exportBackup, getSettings, importBackup, saveSettings, type Settings } from '@/lib/storage';
import { app } from './ui';

export const PRIVACY_URL = 'https://github.com/linproperty919-lab/recall-loop/blob/main/PRIVACY.md';
export const FEEDBACK_URL = 'https://github.com/linproperty919-lab/recall-loop/issues/new';

function hourLabel(h: number): string {
  return new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' });
}

export async function renderSettings(): Promise<void> {
  const s = await getSettings();
  clear(app);
  const save = async (patch: Partial<Settings>) => {
    Object.assign(s, patch);
    await saveSettings(s);
    saved.textContent = 'Saved.';
    setTimeout(() => (saved.textContent = ''), 1500);
  };
  const saved = h('span', { class: 'small muted', role: 'status' });

  const notify = h('input', { type: 'checkbox', id: 'set-notify' }) as HTMLInputElement;
  notify.checked = s.notifications;
  const hour = h('select', { id: 'set-hour' }, ...Array.from({ length: 24 }, (_, i) => h('option', { value: String(i) }, hourLabel(i)))) as HTMLSelectElement;
  hour.value = String(s.notifyHour);
  hour.disabled = !s.notifications;
  notify.addEventListener('change', () => {
    hour.disabled = !notify.checked;
    save({ notifications: notify.checked });
  });
  hour.addEventListener('change', () => save({ notifyHour: Number(hour.value) }));

  const goal = h('select', { id: 'set-goal' }, ...[5, 10, 15, 20, 30].map((n) => h('option', { value: String(n) }, `${n} reviews`))) as HTMLSelectElement;
  goal.value = String(s.dailyGoal);
  if (goal.value !== String(s.dailyGoal)) goal.append(h('option', { value: String(s.dailyGoal), selected: true }, `${s.dailyGoal} reviews`));
  goal.addEventListener('change', () => save({ dailyGoal: Number(goal.value) }));

  const size = h('select', { id: 'set-size' }, ...[5, 10, 15, 20].map((n) => h('option', { value: String(n) }, `${n} questions`))) as HTMLSelectElement;
  size.value = String(s.sessionSize);
  size.addEventListener('change', () => save({ sessionSize: Number(size.value) }));

  // Backup
  const status = h('div', { class: 'small', role: 'status', style: 'margin-top:8px' });
  const exportBtn = h('button', { class: 'secondary' }, 'Export backup');
  exportBtn.addEventListener('click', async () => {
    const b = await exportBackup();
    const url = URL.createObjectURL(new Blob([JSON.stringify(b)], { type: 'application/json' }));
    const a = h('a', { href: url, download: `recall-loop-backup-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    status.textContent = 'Backup saved to your Downloads folder.';
  });
  const file = h('input', { type: 'file', accept: 'application/json,.json', id: 'set-import', hidden: true }) as HTMLInputElement;
  const importBtn = h('button', { class: 'secondary' }, 'Import backup');
  importBtn.addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    try {
      const n = await importBackup(await f.text());
      status.textContent = `Imported ${n} video${n === 1 ? '' : 's'}. Videos already here keep the backup's progress.`;
    } catch (e) {
      status.textContent = (e as Error).message;
    }
  });

  const field = (label: string, control: HTMLElement, id: string) => h('div', { class: 'field' }, h('label', { for: id }, label), control);

  app.append(
    h('div', { class: 'card' },
      h('h2', {}, 'Reminders and goals'),
      h('div', { class: 'field' }, h('label', { for: 'set-notify' }, notify, ' Daily reminder when reviews are due')),
      field('Reminder time', hour, 'set-hour'),
      field('Daily goal', goal, 'set-goal'),
      field('Questions per review session', size, 'set-size'),
      saved,
    ),
    h('div', { class: 'card' },
      h('h2', {}, 'Your data'),
      h('div', { class: 'muted' }, 'Your library, questions and progress live only in this browser, on this computer. Nothing is uploaded and there is no account, so uninstalling Recall Loop or clearing browser data deletes them. Export a backup to keep them or move them to another computer.'),
      h('div', { class: 'row', style: 'margin-top:10px' }, exportBtn, importBtn, file),
      status,
    ),
    h('div', { class: 'card' },
      h('h2', {}, 'About'),
      h('div', { class: 'muted small' }, `Recall Loop ${browser.runtime.getManifest().version}. Questions are written on this device by Chrome's built-in Gemini Nano. English videos with captions only for now.`),
      h('div', { class: 'row', style: 'margin-top:8px' },
        h('a', { class: 'secondary', href: PRIVACY_URL, target: '_blank', rel: 'noopener' }, 'Privacy policy'),
        h('a', { class: 'secondary', href: FEEDBACK_URL, target: '_blank', rel: 'noopener' }, 'Send feedback'),
      ),
    ),
  );
}
