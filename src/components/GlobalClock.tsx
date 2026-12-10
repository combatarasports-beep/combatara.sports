import React, { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';

interface MarketZone {
  id: string;
  city: string;
  code: string;
  timeZone: string;
  isOrigin?: boolean;
}

const OUTREACH_ZONES: MarketZone[] = [
  { id: 'skt', city: 'Sialkot', code: 'PKT', timeZone: 'Asia/Karachi', isOrigin: true },
  { id: 'lon', city: 'London', code: 'UK', timeZone: 'Europe/London' },
  { id: 'nyc', city: 'New York', code: 'US', timeZone: 'America/New_York' },
  { id: 'muc', city: 'Munich', code: 'EU', timeZone: 'Europe/Berlin' },
];

function formatZoneSnapshot(date: Date, timeZone: string) {
  const timeStr = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    hour: 'numeric',
    hour12: false,
  }).formatToParts(date);

  const weekday = parts.find((p) => p.type === 'weekday')?.value ?? '';
  const hourNum = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
  const isWeekend = weekday === 'Sat' || weekday === 'Sun';
  const isBusinessHours = !isWeekend && hourNum >= 9 && hourNum < 18;

  return { timeStr, weekday, isBusinessHours };
}

export const GlobalClock: React.FC = () => {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(new Date());
    }, 15000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="mt-2.5 pt-2.5 border-t border-white/10">
      <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-wider text-slate-400 mb-1.5">
        <span className="inline-flex items-center gap-1.5">
          <Clock className="w-3 h-3 text-amber-400" aria-hidden="true" />
          Outreach Schedule
        </span>
        <span className="text-slate-500 normal-case tracking-normal">9–18h Desk Window</span>
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
        {OUTREACH_ZONES.map((zone) => {
          const { timeStr, weekday, isBusinessHours } = formatZoneSnapshot(now, zone.timeZone);
          return (
            <div
              key={zone.id}
              className="flex items-baseline justify-between border-b border-white/5 pb-1"
            >
              <div className="min-w-0">
                <span
                  className={`text-[11px] font-medium ${
                    zone.isOrigin ? 'text-amber-300' : 'text-slate-200'
                  }`}
                >
                  {zone.city}
                </span>
                <span className="ml-1 text-[10px] text-slate-500">{zone.code}</span>
              </div>
              <div className="text-right tabular-nums shrink-0">
                <span className="text-[11px] font-semibold text-white">{timeStr}</span>
                <span
                  className={`ml-1 text-[9px] font-medium ${
                    isBusinessHours ? 'text-emerald-400' : 'text-slate-500'
                  }`}
                  title={`${zone.city} (${weekday}) ${
                    isBusinessHours ? 'within 09:00–18:00 business hours' : 'outside business hours'
                  }`}
                >
                  {isBusinessHours ? 'Open' : weekday}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
