import React, { useMemo } from 'react';

interface DateStripProps {
  selectedDate: string; // YYYY-MM-DD
  todayDate: string; // YYYY-MM-DD
  onSelectDate: (isoDate: string) => void;
}

const DAY_LETTERS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function addDaysIso(baseIso: string, delta: number): string {
  const d = new Date(`${baseIso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export const DateStrip: React.FC<DateStripProps> = ({
  selectedDate,
  todayDate,
  onSelectDate,
}) => {
  const days = useMemo(() => {
    // Show 5 days before today through 1 day ahead (7 crisp buttons)
    const list: Array<{ iso: string; dayShort: string; dayNum: string; isToday: boolean }> = [];
    for (let offset = -5; offset <= 1; offset++) {
      const iso = addDaysIso(todayDate, offset);
      const d = new Date(`${iso}T12:00:00Z`);
      list.push({
        iso,
        dayShort: DAY_LETTERS[d.getUTCDay()],
        dayNum: String(d.getUTCDate()),
        isToday: iso === todayDate,
      });
    }
    return list;
  }, [todayDate]);

  return (
    <div
      className="flex items-center justify-between gap-1.5 overflow-x-auto no-scrollbar py-1"
      role="tablist"
      aria-label="Select tracking date"
    >
      {days.map((item) => {
        const active = item.iso === selectedDate;
        return (
          <button
            key={item.iso}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onSelectDate(item.iso)}
            className={`flex flex-col items-center justify-center flex-1 min-w-[44px] min-h-[58px] rounded-2xl px-2 py-2 transition-all active:scale-[0.96] whitespace-nowrap shrink-0 ${
              active
                ? 'bg-[#141816] text-white'
                : 'bg-white text-[#525B56] border border-[#E2E6E3] hover:border-[#141816]/30'
            }`}
          >
            <span
              className={`text-[11px] font-medium tracking-tight ${
                active ? 'text-[#10B981]' : item.isToday ? 'text-[#059669]' : 'text-[#525B56]'
              }`}
            >
              {item.isToday ? 'Today' : item.dayShort}
            </span>
            <span className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
              {item.dayNum}
            </span>
          </button>
        );
      })}
    </div>
  );
};
