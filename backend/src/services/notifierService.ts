import { Event } from '../types/models';

const DISCORD_API_BASE = 'https://discord.com/api/v10';
const DEFAULT_TIMEZONE = 'Asia/Ho_Chi_Minh';
const DEFAULT_EMBED_COLOR = 0x3b82f6;
const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const HEX_COLOR_REGEX = /^#?([0-9a-fA-F]{6})$/;

export interface DiscordReminderPayload {
  event: Event;
  occurrenceStart: string;
  minutesBefore: number;
  calendarName?: string;
  targetUserId?: string;
}

export interface DiscordMessageBody {
  content?: string;
  embeds?: unknown[];
}

export interface NotifyResult {
  status: 'sent' | 'skipped' | 'failed';
  reason?: string;
}

interface DiscordEmbedField {
  name: string;
  value: string;
  inline?: boolean;
}

interface DiscordEmbed {
  title: string;
  description?: string;
  color: number;
  fields: DiscordEmbedField[];
  footer: { text: string };
  timestamp: string;
}

const dmChannelCache = new Map<string, string>();

export function clearDmChannelCache(): void {
  dmChannelCache.clear();
}

function hexToDiscordColor(hex?: string): number {
  if (!hex) {
    return DEFAULT_EMBED_COLOR;
  }
  const match = HEX_COLOR_REGEX.exec(hex.trim());
  if (!match) {
    return DEFAULT_EMBED_COLOR;
  }
  return Number.parseInt(match[1], 16);
}

function extractChannelId(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) {
    return null;
  }
  const record = data as Record<string, unknown>;
  if (typeof record.id === 'string' && record.id.trim() !== '') {
    return record.id.trim();
  }
  return null;
}

export function formatReminderTime(
  value: string,
  isAllDay: boolean,
  timeZone?: string
): string {
  const effectiveTimeZone =
    timeZone?.trim() || process.env.REMINDER_TIMEZONE?.trim() || DEFAULT_TIMEZONE;

  if (isAllDay) {
    const dateMatch = DATE_ONLY_REGEX.exec(value.trim());
    if (dateMatch) {
      return `Cả ngày (${dateMatch[3]}/${dateMatch[2]}/${dateMatch[1]})`;
    }

    const parsedAllDay = new Date(value);
    if (!Number.isNaN(parsedAllDay.getTime())) {
      const formattedDate = new Intl.DateTimeFormat('vi-VN', {
        timeZone: effectiveTimeZone,
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
      }).format(parsedAllDay);
      return `Cả ngày (${formattedDate})`;
    }

    return `Cả ngày (${value})`;
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: effectiveTimeZone,
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour12: false
  }).format(parsed);
}

export async function openDiscordDmChannel(
  botToken: string,
  userId: string
): Promise<string> {
  const cached = dmChannelCache.get(userId);
  if (cached) {
    return cached;
  }

  const response = await globalThis.fetch(`${DISCORD_API_BASE}/users/@me/channels`, {
    method: 'POST',
    headers: {
      Authorization: `Bot ${botToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ recipient_id: userId }),
    signal: AbortSignal.timeout(5000)
  });

  if (!response.ok) {
    throw new Error(`Discord API failed to open DM channel (HTTP ${response.status})`);
  }

  const payload: unknown = await response.json();
  const channelId = extractChannelId(payload);

  if (!channelId) {
    throw new Error('Discord API returned invalid DM channel response (missing id)');
  }

  dmChannelCache.set(userId, channelId);
  return channelId;
}

export async function sendDiscordDm(
  body: DiscordMessageBody,
  targetUserId?: string
): Promise<NotifyResult> {
  const botToken = process.env.DISCORD_BOT_TOKEN?.trim();
  const userId = (targetUserId ?? process.env.DISCORD_USER_ID)?.trim();

  if (!botToken || !userId) {
    console.warn(
      '[Notifier] DISCORD_BOT_TOKEN or DISCORD_USER_ID is not configured; skipping Discord DM.'
    );
    return {
      status: 'skipped',
      reason: 'DISCORD_BOT_TOKEN or DISCORD_USER_ID is not configured'
    };
  }

  try {
    const channelId = await openDiscordDmChannel(botToken, userId);

    const response = await globalThis.fetch(
      `${DISCORD_API_BASE}/channels/${encodeURIComponent(channelId)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bot ${botToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(5000)
      }
    );

    if (response.ok) {
      return { status: 'sent' };
    }

    if (response.status === 403 || response.status === 404) {
      dmChannelCache.delete(userId);
    }

    const detail = await response.text().catch(() => '');
    const suffix = detail ? `: ${detail.slice(0, 200)}` : '';
    return {
      status: 'failed',
      reason: `Discord API failed to send DM (HTTP ${response.status})${suffix}`
    };
  } catch (error) {
    const rawReason =
      error instanceof Error ? error.message : 'Unknown network error sending Discord DM';
    const sanitizedReason = rawReason.split(botToken).join('[REDACTED]');
    return {
      status: 'failed',
      reason: sanitizedReason
    };
  }
}

export async function sendDiscordReminder(
  payload: DiscordReminderPayload
): Promise<NotifyResult> {
  const { event, occurrenceStart, minutesBefore, calendarName, targetUserId } = payload;

  const formattedTime = formatReminderTime(occurrenceStart, event.isAllDay);
  const leadTimeLabel =
    minutesBefore > 0 ? `Còn ${minutesBefore} phút nữa` : 'Đang diễn ra';

  const fields: DiscordEmbedField[] = [
    { name: 'Thời gian', value: formattedTime, inline: true },
    { name: 'Mốc nhắc', value: leadTimeLabel, inline: true }
  ];

  if (calendarName && calendarName.trim() !== '') {
    fields.push({ name: 'Lịch', value: calendarName.trim(), inline: true });
  }

  if (event.location && event.location.trim() !== '') {
    fields.push({ name: 'Địa điểm', value: event.location.trim(), inline: false });
  }

  const trimmedDescription = event.description?.trim() ?? '';
  const shortDescription =
    trimmedDescription.length > 300
      ? `${trimmedDescription.slice(0, 297)}...`
      : trimmedDescription;

  const embed: DiscordEmbed = {
    title: `🔔 Nhắc lịch: ${event.title}`,
    ...(shortDescription ? { description: shortDescription } : {}),
    color: hexToDiscordColor(event.color),
    fields,
    footer: { text: 'Calendar & Event Tracker' },
    timestamp: new Date().toISOString()
  };

  return sendDiscordDm({ embeds: [embed] }, targetUserId);
}
