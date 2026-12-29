import { describe, expect, it } from 'vitest';
import { DEMO_LAUNCH_AT, getDemoCountdown, padCountdown } from './demoLaunch';

describe('отсчёт до запуска 10 апреля 2027', () => {
  it('дата запуска — полночь по Москве', () => {
    expect(new Date(DEMO_LAUNCH_AT).toISOString()).toBe('2027-04-09T21:00:00.000Z');
  });

  it('разбивает остаток на дни, часы, минуты и секунды', () => {
    const remaining = ((2 * 24 + 3) * 60 + 4) * 60 + 5;
    const c = getDemoCountdown(DEMO_LAUNCH_AT - remaining * 1000);
    expect(c).toMatchObject({ days: 2, hours: 3, minutes: 4, seconds: 5, launched: false });
    expect(c.totalSeconds).toBe(remaining);
    expect(padCountdown(c.seconds)).toBe('05');
  });

  it('после запуска показывает нули, а не отрицательное время', () => {
    expect(getDemoCountdown(DEMO_LAUNCH_AT)).toMatchObject({
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      launched: true,
    });
    expect(getDemoCountdown(DEMO_LAUNCH_AT + 60_000).launched).toBe(true);
  });
});
