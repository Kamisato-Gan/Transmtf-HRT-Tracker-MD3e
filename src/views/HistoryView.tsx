import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useTranslation } from '../contexts/LanguageContext';
import { useAppData } from '../contexts/AppDataContext';
import { formatDate, formatTime, getRouteIcon } from '../utils/helpers';
import { getAllGelProducts } from '../utils/doseForm';
import {
  DoseEvent,
  Route as RouteEnum,
  Ester,
  ExtraKey,
  SL_TIER_ORDER,
  GEL_SITE_ORDER,
  getToE2Factor,
  isAntiandrogen,
} from '../../logic';

interface HistoryViewProps {
  events: DoseEvent[];
  onAddEvent: () => void;
  onEditEvent: (event: DoseEvent) => void;
  onBatchAdd: () => void;
}

type RouteFilter = 'all' | 'injection' | 'oral_sl' | 'transdermal';

const HistoryView: React.FC<HistoryViewProps> = ({ events, onAddEvent, onEditEvent, onBatchAdd }) => {
  const { t, lang } = useTranslation();
  const { gelProducts } = useAppData();
  const [filter, setFilter] = useState<RouteFilter>('all');

  const isZh = lang === 'zh' || lang === 'zh-TW';
  const allGels = useMemo(() => getAllGelProducts(gelProducts), [gelProducts]);

  const filteredEvents = useMemo(() => {
    if (filter === 'all') return events;
    return events.filter(ev => {
      if (filter === 'injection') return ev.route === RouteEnum.injection;
      if (filter === 'oral_sl') return ev.route === RouteEnum.oral || ev.route === RouteEnum.sublingual;
      return ev.route === RouteEnum.gel || ev.route === RouteEnum.patchApply || ev.route === RouteEnum.patchRemove;
    });
  }, [events, filter]);

  const groupedEvents = useMemo(() => {
    const sorted = [...filteredEvents].sort((a, b) => b.timeH - a.timeH);
    const todayKey = new Date().toDateString();
    const locale = lang === 'zh' ? 'zh-CN' : lang === 'zh-TW' ? 'zh-TW' : lang === 'ja' ? 'ja-JP' : 'en-US';
    const groups: { key: string; isToday: boolean; items: DoseEvent[] }[] = [];
    const map = new Map<string, { key: string; isToday: boolean; items: DoseEvent[] }>();

    sorted.forEach(e => {
      const dt = new Date(e.timeH * 3600000);
      const isToday = dt.toDateString() === todayKey;
      const baseDate = formatDate(dt, lang);
      const weekday = dt.toLocaleDateString(locale, { weekday: 'short' });
      const label = isToday
        ? `${isZh ? '今天' : 'Today'} · ${baseDate}`
        : `${baseDate} ${weekday}`;
      let grp = map.get(label);
      if (!grp) {
        grp = { key: label, isToday, items: [] };
        map.set(label, grp);
        groups.push(grp);
      }
      grp.items.push(e);
    });
    return groups;
  }, [filteredEvents, lang, isZh]);

  const filterOptions: { id: RouteFilter; label: string }[] = [
    { id: 'all', label: isZh ? '全部' : lang === 'ja' ? 'すべて' : 'All' },
    { id: 'injection', label: isZh ? '注射' : t('route.injection') },
    { id: 'oral_sl', label: isZh ? '口服/舌下' : `${t('route.oral')}/${t('route.sublingual')}` },
    { id: 'transdermal', label: isZh ? '凝胶/贴片' : `${t('route.gel')}/${t('route.patchApply')}` },
  ];

  const getEventTitle = (ev: DoseEvent): string => {
    if (ev.route === RouteEnum.patchRemove) return t('route.patchRemove');
    if (ev.route === RouteEnum.gel && ev.extras?.[ExtraKey.gelProductId] !== undefined) {
      const gp = allGels.find(p => p.id === ev.extras[ExtraKey.gelProductId]);
      if (gp) return gp.name || t(gp.nameKey);
    }
    return t(`ester.${ev.ester}`);
  };

  const getEventDetail = (ev: DoseEvent): string => {
    if (ev.route === RouteEnum.patchRemove) return t('route.patchRemove');
    if (ev.extras?.[ExtraKey.releaseRateUGPerDay]) {
      return `${ev.extras[ExtraKey.releaseRateUGPerDay]} µg/d · ${t(`route.${ev.route}`)}`;
    }
    const fmt = (v: number) => `${parseFloat(v.toFixed(2))}`;
    const isEsterWithFactor = ev.ester !== Ester.E2 && !isAntiandrogen(ev.ester);
    const factor = isEsterWithFactor ? (getToE2Factor(ev.ester) || 1) : 1;
    const rawMG = isEsterWithFactor ? ev.doseMG / factor : ev.doseMG;
    const equivPart = isEsterWithFactor ? ` (${isZh ? '等效 E2' : 'E2 eq.'} ${fmt(ev.doseMG)} mg)` : '';

    let routeDetail = t(`route.${ev.route}`);
    if (ev.route === RouteEnum.sublingual) {
      const tierRaw = ev.extras?.[ExtraKey.sublingualTier];
      if (tierRaw !== undefined) {
        const idx = Math.min(SL_TIER_ORDER.length - 1, Math.max(0, Math.round(tierRaw)));
        routeDetail = `${routeDetail} (${t(`sl.mode.${SL_TIER_ORDER[idx]}`)})`;
      }
    } else if (ev.route === RouteEnum.gel && ev.extras?.[ExtraKey.gelSite] !== undefined) {
      const siteIdx = Math.min(GEL_SITE_ORDER.length - 1, Math.max(0, Math.round(ev.extras[ExtraKey.gelSite]!)));
      const siteKey = GEL_SITE_ORDER[siteIdx];
      if (siteKey) {
        routeDetail = t(`gel.site.${siteKey}`);
      }
    }

    return `${fmt(rawMG)} mg · ${routeDetail}${equivPart}`;
  };

  return (
    <div className="relative space-y-4 pt-5 pb-16 px-4 max-w-4xl mx-auto">
      {/* Top App Bar: Title + 批量 pill + + 添加 pill */}
      <div className="flex items-center justify-between gap-2 py-0.5">
        <h2 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--md-on-surface)' }}>
          {t('timeline.title')}
        </h2>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onBatchAdd}
            className="inline-flex items-center justify-center px-3.5 h-9 rounded-full text-xs font-bold whitespace-nowrap transition-all active:scale-95"
            style={{
              background: 'var(--md-secondary-container)',
              color: 'var(--md-on-secondary-container)',
            }}
          >
            {isZh ? '批量' : t('batch.title')}
          </button>
          <button
            type="button"
            onClick={onAddEvent}
            className="inline-flex items-center justify-center gap-1 px-4 h-9 rounded-full text-xs font-bold whitespace-nowrap transition-all active:scale-95"
            style={{
              background: 'var(--md-primary)',
              color: 'var(--md-on-primary)',
            }}
          >
            <Plus size={14} strokeWidth={2.5} />
            <span>{isZh ? '添加' : t('btn.add')}</span>
          </button>
        </div>
      </div>

      {/* Full-width Segmented Filter Bar */}
      <div
        className="grid grid-cols-4 gap-1 p-1 rounded-full"
        style={{ background: 'var(--md-surface-container-high)' }}
      >
        {filterOptions.map(opt => {
          const selected = filter === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              aria-pressed={selected}
              className="h-8 px-2 rounded-full text-xs font-bold truncate transition-all active:scale-95"
              style={selected ? {
                background: 'var(--md-primary)',
                color: 'var(--md-on-primary)',
              } : {
                color: 'var(--md-on-surface-variant)',
              }}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {groupedEvents.length === 0 && (
        <div className="text-center py-12 rounded-[24px]"
          style={{ color: 'var(--md-on-surface-variant)', background: 'var(--md-surface-container-low)' }}>
          <p className="text-sm">{t('timeline.empty')}</p>
        </div>
      )}

      {groupedEvents.map(group => (
        <section
          key={group.key}
          className="rounded-[24px] p-3.5 space-y-2.5"
          style={{ background: 'var(--md-surface-container-low)' }}
        >
          {/* Date Header inside card with colored dot */}
          <div className="flex items-center gap-2 px-1">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ background: group.isToday ? 'var(--md-primary)' : 'var(--md-secondary)' }}
            />
            <span
              className="text-xs font-bold"
              style={{ color: group.isToday ? 'var(--md-primary)' : 'var(--md-on-surface-variant)' }}
            >
              {group.key}
            </span>
          </div>

          {/* Individual Dose Cards */}
          <div className="space-y-2">
            {group.items.map(ev => {
              const iconBg =
                ev.route === RouteEnum.injection ? 'var(--md-primary-container)' :
                isAntiandrogen(ev.ester) ? 'var(--md-tertiary-container)' :
                'var(--md-secondary-container)';
              const iconFg =
                ev.route === RouteEnum.injection ? 'var(--md-on-primary-container)' :
                isAntiandrogen(ev.ester) ? 'var(--md-on-tertiary-container)' :
                'var(--md-on-secondary-container)';
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => onEditEvent(ev)}
                  className="w-full text-left px-3 py-2.5 rounded-[18px] flex items-center gap-3 transition-all active:scale-[0.985]"
                  style={{ background: 'var(--md-surface-container-lowest)' }}
                >
                  <div
                    className="w-11 h-11 rounded-[14px] flex items-center justify-center shrink-0"
                    style={{ background: iconBg, color: iconFg }}
                  >
                    {getRouteIcon(ev.route)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-sm truncate" style={{ color: 'var(--md-on-surface)' }}>
                      {getEventTitle(ev)}
                    </div>
                    <div className="text-xs leading-snug mt-0.5" style={{ color: 'var(--md-on-surface-variant)' }}>
                      {getEventDetail(ev)}
                    </div>
                  </div>
                  <span
                    className="font-mono text-[11px] font-medium px-2.5 py-1 rounded-full shrink-0"
                    style={{
                      background: 'var(--md-surface-container-high)',
                      color: 'var(--md-on-surface-variant)',
                    }}
                  >
                    {formatTime(new Date(ev.timeH * 3600000))}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
};

export default HistoryView;
