import type { TimezoneMode } from "../types/market";

export function formatUnixTime(tsSec: number, timezone: TimezoneMode, withDate = true): string {
  const date = new Date(tsSec * 1000);
  const tz = timezone === "local" ? undefined : timezone;
  const opts: Intl.DateTimeFormatOptions = withDate
    ? {
        timeZone: tz,
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }
    : {
        timeZone: tz,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      };
  return new Intl.DateTimeFormat("zh-CN", opts).format(date);
}

export function formatPrice(price: number | null | undefined): string {
  if (price === null || price === undefined || Number.isNaN(price)) return "--";
  if (Math.abs(price) >= 1000) return price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (Math.abs(price) >= 1) return price.toFixed(2);
  return price.toFixed(4);
}

export function formatVolume(vol: number | null | undefined): string {
  if (vol === null || vol === undefined || Number.isNaN(vol)) return "--";
  if (vol >= 1e9) return `${(vol / 1e9).toFixed(2)}B`;
  if (vol >= 1e6) return `${(vol / 1e6).toFixed(2)}M`;
  if (vol >= 1e3) return `${(vol / 1e3).toFixed(2)}K`;
  return vol.toFixed(0);
}
