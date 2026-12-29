/** Запуск общей карты. Дата и время — по Москве (UTC+3), как и в остальных датах проекта. */
export const DEMO_LAUNCH_AT = Date.parse('2027-04-10T00:00:00+03:00');

export interface DemoCountdown {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalSeconds: number;
  launched: boolean;
}

/** Разбивает оставшееся время на компоненты; после запуска всё обнуляется. */
export function getDemoCountdown(now = Date.now(), launchAt = DEMO_LAUNCH_AT): DemoCountdown {
  const totalSeconds = Math.max(0, Math.floor((launchAt - now) / 1000));
  return {
    days: Math.floor(totalSeconds / 86_400),
    hours: Math.floor((totalSeconds % 86_400) / 3_600),
    minutes: Math.floor((totalSeconds % 3_600) / 60),
    seconds: totalSeconds % 60,
    totalSeconds,
    launched: totalSeconds === 0,
  };
}

export function padCountdown(value: number): string {
  return String(value).padStart(2, '0');
}
