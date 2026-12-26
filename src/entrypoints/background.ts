import { remindIfDue, scheduleDaily, updateBadge } from '@/lib/badge';

export default defineBackground(() => {
  // The toolbar icon opens the side panel, which works on any tab (due reviews are global).
  browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

  browser.runtime.onInstalled.addListener(({ reason }) => {
    // First install: a short welcome page (how to open it, privacy, and whether this computer can run Gemini Nano).
    if (reason === 'install') browser.tabs.create({ url: browser.runtime.getURL('/welcome.html') });
    browser.alarms.create('badge', { periodInMinutes: 30 });
    scheduleDaily();
    updateBadge();
  });
  browser.runtime.onStartup.addListener(() => {
    scheduleDaily();
    updateBadge();
  });

  browser.alarms.onAlarm.addListener((a) => {
    if (a.name === 'badge') updateBadge();
    if (a.name === 'daily') remindIfDue();
  });

  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.cards) updateBadge();
    if (area === 'sync' && changes.settings) scheduleDaily();
  });

  // Notification click: open the review hub in a tab (the side panel can't be opened from here).
  browser.notifications.onClicked.addListener((id) => {
    if (id === 'due') browser.tabs.create({ url: `${browser.runtime.getURL('/sidepanel.html')}?view=review` });
    browser.notifications.clear(id);
  });
});
