import { v4 as uuidv4 } from 'uuid';
import { DoseEvent, Ester, ExtraKey, Route, getToE2Factor, isAntiandrogen } from '../../logic';

export interface QuickDosePreset {
    id: string;
    route: Route;
    ester: Ester;
    /** Stored in the same unit as DoseEvent.doseMG (E2-equivalent mg for estradiol esters, compound mg for antiandrogens). */
    doseMG: number;
    weightKG?: number;
    extras: DoseEvent['extras'];
    /** Optional dosing interval in hours (e.g. 24 = every 24h, 48 = every 2 days, 120 = every 5 days). */
    intervalHours?: number;
}

export const QUICK_DOSE_PRESETS_KEY = 'hrt-quick-dose-presets';

export function readQuickDosePresets(fallbackEvents: DoseEvent[] = []): QuickDosePreset[] {
    try {
        const raw = localStorage.getItem(QUICK_DOSE_PRESETS_KEY);
        if (raw !== null) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
                return parsed.filter(
                    (p): p is QuickDosePreset =>
                        p &&
                        typeof p === 'object' &&
                        typeof p.id === 'string' &&
                        typeof p.route === 'string' &&
                        typeof p.ester === 'string' &&
                        typeof p.doseMG === 'number'
                );
            }
        }
    } catch {
        // Ignore malformed storage and fall back
    }

    // First-time seed from the user's distinct recent (route, ester) events (up to 3)
    if (fallbackEvents.length > 0) {
        const sorted = [...fallbackEvents]
            .filter(e => e.route !== Route.patchRemove)
            .sort((a, b) => b.timeH - a.timeH);
        const seen = new Set<string>();
        const seeded: QuickDosePreset[] = [];
        for (const ev of sorted) {
            const key = `${ev.route}::${ev.ester}::${ev.extras?.[ExtraKey.gelProductId] ?? ''}`;
            if (seen.has(key)) continue;
            seen.add(key);
            seeded.push({
                id: uuidv4(),
                route: ev.route,
                ester: ev.ester,
                doseMG: ev.doseMG,
                weightKG: ev.weightKG,
                extras: { ...(ev.extras || {}) },
            });
            if (seeded.length >= 3) break;
        }
        return seeded;
    }

    return [];
}

export function writeQuickDosePresets(presets: QuickDosePreset[]): void {
    try {
        localStorage.setItem(QUICK_DOSE_PRESETS_KEY, JSON.stringify(presets));
    } catch {
        // Ignore storage quota errors
    }
}

export function formatPresetDoseText(preset: QuickDosePreset): string {
    const rate = preset.extras?.[ExtraKey.releaseRateUGPerDay];
    if (preset.route === Route.patchApply && rate) {
        return `${rate} µg/d`;
    }
    if (preset.route === Route.patchRemove) {
        return '';
    }
    const fmt = (n: number) => `${parseFloat(n.toFixed(2))}`;
    if (preset.ester !== Ester.E2 && !isAntiandrogen(preset.ester)) {
        const factor = getToE2Factor(preset.ester) || 1;
        const rawMG = preset.doseMG / factor;
        return `${fmt(rawMG)} mg`;
    }
    return `${fmt(preset.doseMG)} mg`;
}

export function formatIntervalLabel(intervalHours: number | undefined, isZh: boolean): string | null {
    if (!intervalHours || !Number.isFinite(intervalHours) || intervalHours <= 0) return null;
    if (intervalHours % 24 === 0 && intervalHours >= 48) {
        const days = intervalHours / 24;
        return isZh ? `每 ${days} 天` : `Every ${days}d`;
    }
    return isZh ? `每 ${intervalHours} 小时` : `Every ${intervalHours}h`;
}
