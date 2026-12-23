export type Review = { day: string; due: string; stage: number; points: number };
export type Ledger = Record<string, Review>;

export function localDay(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-');
}

export function shiftDay(day: string, by: number) {
  const date = new Date(day+'T12:00:00Z');
  date.setUTCDate(date.getUTCDate()+by);
  return date.toISOString().slice(0,10);
}

export function streak(days: string[], today = localDay()) {
  const unique = new Set(days);
  let cursor = unique.has(today) ? today : shiftDay(today,-1);
  let count = 0;
  while (unique.has(cursor)) {
    count++;
    cursor = shiftDay(cursor,-1);
  }
  return count;
}

export function record(previous: Review | undefined, day: string, independent: boolean, reward: number): Review {
  if (previous && previous.day >= day) return previous;
  const due = !previous || previous.due <= day;
  const stage = !independent ? 0 : Math.min(2,(previous?.stage ?? -1)+(due ? 1 : 0));
  return {
    day, stage,
    due: !due && independent ? previous!.due : shiftDay(day,[1,3,7][stage]),
    points: !previous ? Math.max(0,Math.floor(reward)) : due ? 5 : 0,
  };
}

export function pathKey(id?: string) {
  return 'ti_learning_path_state:v2:' + (id ? 'account:'+encodeURIComponent(id) : 'guest');
}
