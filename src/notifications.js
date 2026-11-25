import {execFile} from 'node:child_process';
import {join} from 'node:path';

export function createMessageAlerts(startedAt = Math.floor(Date.now() / 1000)) {
  const seen = new Set();

  function remember(id) {
    seen.add(id);
    if (seen.size > 2048) seen.delete(seen.values().next().value);
  }

  return update => {
    if (update._ === 'updateActiveNotifications') {
      for (const group of update.groups) {
        for (const notification of group.notifications) remember(notification.id);
      }
    }
    if (update._ !== 'updateNotificationGroup') return;

    let latest;
    let audible = false;
    const hasSound = Boolean(Number(update.notification_sound_id));
    for (const entry of update.added_notifications) {
      if (seen.has(entry.id)) continue;
      remember(entry.id);
      if (entry.date < startedAt || entry.type._ !== 'notificationTypeNewMessage' || entry.type.message.is_outgoing) continue;
      if (!latest || entry.id > latest.id) latest = entry;
      audible ||= hasSound && !entry.is_silent;
    }
    if (latest) return {id: latest.id, chatId: update.chat_id, sender: latest.type.message.sender_id, audible};
  };
}

export function playWindowsNotification() {
  if (process.platform !== 'win32') return;
  const executable = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  execFile(executable, ['-NoProfile', '-NonInteractive', '-Command',
    '$ErrorActionPreference = "Stop"\n[System.Media.SystemSounds]::Asterisk.Play()\nStart-Sleep -Milliseconds 900'],
  {windowsHide: true, timeout: 5000}, () => {});
}
