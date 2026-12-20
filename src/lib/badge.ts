/** Toolbar badge + daily reminder, shared by the background script. */
import { dueCount, getSettings } from './storage';

export async function updateBadge(): Promise<number> {
  const n = await dueCount();
  await browser.action.setBadgeText({ text: n ? String(Math.min(n, 99)) : '' });
  await browser.action.setBadgeBackgroundColor({ color: '#6d4aff' });
  return n;
}

/** Next local time at `hour`:00 after `now`, epoch ms. */
export function nextAt(hour: number, now = Date.now()): number {
  const d = new Date(now);
  d.setHours(hour, 0, 0, 0);
  if (d.getTime() <= now) d.setDate(d.getDate() + 1);
  return d.getTime();
}

export async function scheduleDaily(): Promise<void> {
  const s = await getSettings();
  await browser.alarms.clear('daily');
  if (s.notifications) browser.alarms.create('daily', { when: nextAt(s.notifyHour), periodInMinutes: 24 * 60 });
}

export async function remindIfDue(): Promise<void> {
  const n = await updateBadge();
  if (!n) return;
  browser.notifications.create('due', {
    type: 'basic',
    iconUrl: browser.runtime.getURL('/icon/128.png'),
    title: 'Recall Loop',
    message: `${n} question${n === 1 ? '' : 's'} ready to review. A few minutes now helps it stick.`,
  });
}
