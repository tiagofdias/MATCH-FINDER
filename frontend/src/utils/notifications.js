/**
 * Unified Local and Web Notifications Utility.
 * Supports:
 * - Capacitor local notifications for native Android builds (triggers even if app is closed/killed)
 * - Browser HTML5 Notification API for PC/Web version (scheduled via in-memory timeouts while tab is open)
 */
import { LocalNotifications } from '@capacitor/local-notifications';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { isChannelCanalAberto, getChannelUrl } from './channels';
import { matchDetail } from './sports';

const AppLauncher = registerPlugin('AppLauncher');

// In-memory registry of scheduled timeouts on the web platform (to allow cancellation)
const webTimeouts = new Map();

/**
 * Returns the free stream URL for a match if it has a free-to-air channel.
 * Prioritizes LIVEMODETV (YouTube stream), then resolves other free-to-air channels.
 */
export function getFreeStreamUrl(match) {
  const channels = match.channels || [];
  const freeChannels = channels.filter(ch => isChannelCanalAberto(ch, match));
  if (freeChannels.length === 0) return null;

  // Prioritize LivemodeTV (YouTube) first
  const hasLivemode = freeChannels.some(
    (ch) => ch.toUpperCase().trim() === 'LIVEMODETV' || ch.toLowerCase().includes('livemode')
  );
  if (hasLivemode) {
    return match.stream_url || 'https://www.youtube.com/channel/UCrYhacSar0c5Oq_Qdl3SH-g/live';
  }

  // Choose the first available URL for other free channels
  for (const ch of freeChannels) {
    const url = (match.free_channels?.[ch] && match.broadcast_urls?.[ch]) || getChannelUrl(ch);
    if (url) return url;
  }

  return null;
}

/**
 * Request notification permissions from native OS or browser.
 */
export async function requestNotificationPermission() {
  const isNative = Capacitor.isNativePlatform();
  if (isNative) {
    try {
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display !== 'granted') {
        await LocalNotifications.requestPermissions();
      }
    } catch (err) {
      console.warn('Native local notifications permission request failed:', err);
    }
  } else if ('Notification' in window) {
    try {
      if (Notification.permission === 'default') {
        await Notification.requestPermission();
      }
    } catch (err) {
      console.warn('Web notification permission request failed:', err);
    }
  }
}

/**
 * Check if notification permissions are currently granted.
 */
export async function checkNotificationPermission() {
  const isNative = Capacitor.isNativePlatform();
  if (isNative) {
    try {
      const perm = await LocalNotifications.checkPermissions();
      return perm.display === 'granted';
    } catch (err) {
      console.warn('Failed to check native notification permissions:', err);
      return false;
    }
  } else if ('Notification' in window) {
    return Notification.permission === 'granted';
  }
  return false;
}

/**
 * Unified notification trigger to handle clicking a notification.
 */
export function handleNotificationClick(streamUrl) {
  if (!streamUrl) return;
  const isNative = Capacitor.isNativePlatform();
  if (isNative) {
    AppLauncher.openChooser({ url: streamUrl }).catch((err) => {
      console.error('Failed to open app chooser on notification click:', err);
      try {
        window.open(streamUrl, '_system');
      } catch {
        window.open(streamUrl, '_blank');
      }
    });
  } else {
    try {
      window.focus();
    } catch (e) {}
    window.open(streamUrl, '_blank');
  }
}

/**
 * Register background and foreground click handlers for native local notifications.
 */
export function registerNativeNotificationListener() {
  if (!Capacitor.isNativePlatform()) return;
  try {
    LocalNotifications.addListener('localNotificationActionPerformed', (action) => {
      const { notification } = action;
      if (notification?.extra?.streamUrl) {
        handleNotificationClick(notification.extra.streamUrl);
      }
    });
  } catch (err) {
    console.warn('Failed to register native local notification listener:', err);
  }
}

/**
 * Schedule a notification for a match.
 */
export async function scheduleMatchNotification(match, lang = 'pt') {
  const kickoff = new Date(match.kickoff_time);
  const now = new Date();
  if (kickoff <= now) return; // In the past

  const freeUrl = getFreeStreamUrl(match);
  const title = lang === 'pt' ? 'Jogo a começar!' : 'Match starting!';
  const channelsStr = match.channels ? match.channels.join(', ') : '';
  const body = lang === 'pt'
    ? `${match.home_team} vs ${match.away_team} (${matchDetail(match, lang)}) está prestes a começar em ${channelsStr}.`
    : `${match.home_team} vs ${match.away_team} (${matchDetail(match, lang)}) is about to start on ${channelsStr}.`;

  const isNative = Capacitor.isNativePlatform();

  if (isNative) {
    try {
      // Schedule native notification
      await LocalNotifications.schedule({
        notifications: [
          {
            id: match.id,
            title,
            body,
            schedule: { at: kickoff },
            extra: {
              matchId: match.id,
              streamUrl: freeUrl || '',
            },
            sound: null,
            attachments: null,
            actionTypeId: '',
          },
        ],
      });
      console.log(`[Native] Scheduled notification for ${match.home_team} vs ${match.away_team} at ${kickoff}`);
    } catch (err) {
      console.error('Native notification scheduling failed:', err);
    }
  } else {
    // Schedule Web notification using setTimeout
    if ('Notification' in window && Notification.permission === 'granted') {
      // Cancel previous if any
      cancelMatchNotification(match.id);

      const delay = kickoff.getTime() - now.getTime();
      const timeoutId = setTimeout(() => {
        try {
          const notification = new Notification(title, {
            body,
            icon: '/icon-192x192.png',
          });
          notification.onclick = (e) => {
            e.preventDefault();
            handleNotificationClick(freeUrl);
            notification.close();
          };
        } catch (err) {
          console.error('Failed to trigger Web notification:', err);
        }
        webTimeouts.delete(match.id);
      }, delay);

      webTimeouts.set(match.id, timeoutId);
      console.log(`[Web] Scheduled notification for ${match.home_team} vs ${match.away_team} in ${delay}ms`);
    }
  }
}

/**
 * Cancel a scheduled notification.
 */
export async function cancelMatchNotification(matchId) {
  const isNative = Capacitor.isNativePlatform();
  if (isNative) {
    try {
      await LocalNotifications.cancel({
        notifications: [{ id: matchId }],
      });
    } catch (err) {
      console.error('Failed to cancel native notification:', err);
    }
  } else {
    if (webTimeouts.has(matchId)) {
      clearTimeout(webTimeouts.get(matchId));
      webTimeouts.delete(matchId);
      console.log(`[Web] Cancelled scheduled notification for match ${matchId}`);
    }
  }
}

/**
 * Synchronizes scheduled notifications for all active favorited matches.
 * Useful on app boot or data reload.
 */
export async function syncAllNotifications(matches, starredIds, lang = 'pt') {
  const isNative = Capacitor.isNativePlatform();
  const now = new Date();

  // Clear existing web timeouts first
  if (!isNative) {
    for (const [id, timeoutId] of webTimeouts.entries()) {
      clearTimeout(timeoutId);
    }
    webTimeouts.clear();
  }

  // Extract matches in the dataset that are starred and in the future
  const upcomingFavorites = [];
  for (const match of matches) {
    if (starredIds.includes(match.id) && new Date(match.kickoff_time) > now) {
      upcomingFavorites.push(match);
    }
  }

  if (isNative) {
    try {
      // Get currently pending native notifications
      const pending = await LocalNotifications.getPending();
      const pendingIds = pending.notifications.map((n) => n.id);

      // Clean native notifications that are no longer starred
      const toCancel = pendingIds.filter((id) => !starredIds.includes(id));
      if (toCancel.length > 0) {
        await LocalNotifications.cancel({
          notifications: toCancel.map((id) => ({ id })),
        });
      }

      // Schedule any favorites that aren't already scheduled
      for (const match of upcomingFavorites) {
        if (!pendingIds.includes(match.id)) {
          await scheduleMatchNotification(match, lang);
        }
      }
    } catch (err) {
      console.error('Failed to sync native notifications:', err);
    }
  } else {
    // Schedule all upcoming favorites for the web version
    if ('Notification' in window && Notification.permission === 'granted') {
      for (const match of upcomingFavorites) {
        await scheduleMatchNotification(match, lang);
      }
    }
  }
}
