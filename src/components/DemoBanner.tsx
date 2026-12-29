import { useEffect, useState } from 'react';
import { Clock, Upload } from 'lucide-react';
import { useI18n } from '../i18n';
import { DEMO_LAUNCH_AT, getDemoCountdown } from '../lib/demoLaunch';

interface DemoBannerProps {
  onUpload: () => void;
}

/**
 * Честная плашка на время тестирования: объясняет, что сайт ещё в демо-режиме,
 * и показывает живой отсчёт до запуска общей карты.
 */
export function DemoBanner({ onUpload }: DemoBannerProps) {
  const { t, locale } = useI18n();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const countdown = getDemoCountdown(now);
  const launchDate = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Moscow',
  }).format(new Date(DEMO_LAUNCH_AT));
  const cells = [
    [t('demo.days'), countdown.days, 2],
    [t('demo.hours'), countdown.hours, 2],
    [t('demo.minutes'), countdown.minutes, 2],
    [t('demo.seconds'), countdown.seconds, 2],
  ] as const;

  return (
    <section className="demo-banner" aria-label={t('demo.kicker')}>
      <div className="demo-banner-inner">
        <div className="demo-copy">
          <span className="demo-badge">
            <span className="demo-pulse" aria-hidden="true" />
            {t('demo.kicker')}
          </span>
          <h2>{t('demo.title')}</h2>
          <p>{t('demo.subtitle')}</p>
        </div>

        <div className="demo-countdown">
          <div className="demo-countdown-head">
            <Clock size={14} aria-hidden="true" />
            <span>{t('demo.countdown')}</span>
            <strong>{launchDate}</strong>
          </div>
          {countdown.launched ? (
            <strong className="demo-launched">{t('demo.launched')}</strong>
          ) : (
            <div className="demo-clock" aria-label={`${t('demo.countdown')} ${launchDate}`}>
              {cells.map(([label, value, minDigits]) => (
                <span className="demo-clock-cell" key={label}>
                  <strong>{String(value).padStart(minDigits, '0')}</strong>
                  <small>{label}</small>
                </span>
              ))}
            </div>
          )}
        </div>

        <button type="button" className="btn btn-gold demo-cta" onClick={onUpload}>
          <Upload size={15} aria-hidden="true" />
          {t('demo.cta')}
        </button>
      </div>
    </section>
  );
}
