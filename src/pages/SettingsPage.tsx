import React, { useMemo, useRef, useState } from 'react';
import { useTranslation } from '../contexts/LanguageContext';
import { useDialog } from '../contexts/DialogContext';
import { useAuth } from '../contexts/AuthContext';
import { useAppData } from '../contexts/AppDataContext';
import { useTheme } from '../contexts/ThemeContext';
import {
    Languages,
    Upload,
    Download,
    Copy,
    Trash2,
    Info,
    Github,
    AlertTriangle,
    AtSign,
    BarChart2,
    Settings as SettingsIcon,
    Palette,
    Moon,
    Sun,
    Monitor,
    ChevronRight,
} from 'lucide-react';

import { decryptData } from '../../logic';
import { computeDataHash } from '../utils/dataHash';
import { writeCustomGelProducts } from '../utils/doseForm';
import { isRecord, precheckImportedBackup, importHasContent, importFallbackWeight, buildRepairedBackup, type ImportPrecheck } from '../utils/importData';
import type { DoseEvent, LabResult } from '../../types';
import type { GelProductSpec } from '../../pk';
import { DEFAULT_WEIGHT_KG, latestEventWeight, prefillWeightKG } from '../utils/weight';
import { APP_VERSION } from '../constants';
import CustomGelManager from '../components/CustomGelManager';
import ImportModal from '../components/ImportModal';
import PasswordInputModal from '../components/PasswordInputModal';
import ModelInfoModal from '../components/ModelInfoModal';
import DisclaimerModal from '../components/DisclaimerModal';
import StatisticsModal from '../components/StatisticsModal';
import Modal from '../components/ui/Modal';
import ThemePicker from '../components/ui/ThemePicker';
import type { ThemeMode } from '../contexts/ThemeContext';
import type { Lang } from '../i18n/translations';
import flagCN from '../flag_svg/🇨🇳.svg';
import flagTW from '../flag_svg/🇹🇼.svg';
import flagUS from '../flag_svg/🇺🇸.svg';
import flagJP from '../flag_svg/🇯🇵.svg';

// The remaining synced settings (read from localStorage) so a locally-written
// data hash matches CloudSync's full snapshot hash and is never固化 incomplete.
const readExtraSyncFields = () => {
    const applyE2Raw = localStorage.getItem('hrt-apply-e2-learning-to-cpa');
    const applyCPARaw = localStorage.getItem('hrt-apply-cpa-inhibition-to-e2');
    const darkRaw = localStorage.getItem('hrt-dark-mode');
    return {
        calibrationModel: localStorage.getItem('hrt-calibration-model') || 'ekf',
        calibrationMode: localStorage.getItem('hrt-calibration-mode') || 'retrospective',
        applyE2LearningToCPA: applyE2Raw === '1' || applyE2Raw?.toLowerCase() === 'true',
        applyCPAInhibitionToE2: applyCPARaw === '1' || applyCPARaw?.toLowerCase() === 'true',
        themeColor: localStorage.getItem('hrt-theme-color') || 'sakura',
        themeMode: localStorage.getItem('hrt-theme-mode') || (darkRaw === '1' || darkRaw === 'true' ? 'dark' : 'light'),
        darkMode: darkRaw === '1' || darkRaw === 'true',
    };
};

const THEME_MODE_OPTIONS = [
    ['system', Monitor, 'settings.theme.system'],
    ['light', Sun, 'settings.theme.light'],
    ['dark', Moon, 'settings.theme.dark'],
] as const satisfies readonly (readonly [ThemeMode, typeof Monitor, string])[];

const SettingsPage: React.FC = () => {
    const { t, lang, setLang } = useTranslation();
    const { showDialog } = useDialog();
    const { isAuthenticated, isLoading: isAuthLoading } = useAuth();
    const { events, setEvents, labResults, setLabResults, gelProducts, setGelProducts } = useAppData();
    const { themeMode, setThemeMode } = useTheme();
    const themeModeRefs = useRef<(HTMLButtonElement | null)[]>([]);

    // APG radio-group keys: arrows move selection and focus together, Home/End
    // jump to the ends. Space/Enter are already handled by the native button.
    const handleThemeModeKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
        const last = THEME_MODE_OPTIONS.length - 1;
        let next = index;
        switch (e.key) {
            case 'ArrowRight': case 'ArrowDown': next = index === last ? 0 : index + 1; break;
            case 'ArrowLeft': case 'ArrowUp': next = index === 0 ? last : index - 1; break;
            case 'Home': next = 0; break;
            case 'End': next = last; break;
            default: return;
        }
        e.preventDefault();
        setThemeMode(THEME_MODE_OPTIONS[next][0]);
        themeModeRefs.current[next]?.focus();
    };

    const [isImportModalOpen, setIsImportModalOpen] = useState(false);
    const [isPasswordInputOpen, setIsPasswordInputOpen] = useState(false);
    const [isDisclaimerOpen, setIsDisclaimerOpen] = useState(false);
    const [isStatisticsOpen, setIsStatisticsOpen] = useState(false);
    const [isModelInfoOpen, setIsModelInfoOpen] = useState(false);
    const [isLangModalOpen, setIsLangModalOpen] = useState(false);
    const [isGelModalOpen, setIsGelModalOpen] = useState(false);
    const [isWeightModalOpen, setIsWeightModalOpen] = useState(false);
    const [weightVersion, setWeightVersion] = useState(0);
    const [weightDraft, setWeightDraft] = useState('');
    const [pendingImportText, setPendingImportText] = useState<string | null>(null);

    const languageOptions = useMemo(() => ([
        { value: 'zh', label: '简体中文', icon: <img src={flagCN} alt="CN" className="w-5 h-5 rounded-sm object-contain" /> },
        { value: 'zh-TW', label: '正體中文（台湾）', icon: <img src={flagTW} alt="TW" className="w-5 h-5 rounded-sm object-contain" /> },
        { value: 'en', label: 'English', icon: <img src={flagUS} alt="US" className="w-5 h-5 rounded-sm object-contain" /> },
        { value: 'ja', label: '日本語', icon: <img src={flagJP} alt="JP" className="w-5 h-5 rounded-sm object-contain" /> },
    ]), []);

    // Roll back to the snapshot written immediately before the apply phase, so
    // a failed apply never leaves mixed old/new data behind. Sections missing
    // from the snapshot are removed rather than restored.
    const restorePreImportSnapshot = () => {
        try {
            const raw = localStorage.getItem('hrt-pre-import-snapshot');
            if (!raw) return;
            const snap = JSON.parse(raw) as {
                events?: unknown;
                labResults?: unknown;
                gelProducts?: unknown;
                weight?: unknown;
                lastModified?: unknown;
                lastDataUpdated?: unknown;
                dataHash?: unknown;
            };
            if (Array.isArray(snap.events)) {
                localStorage.setItem('hrt-events', JSON.stringify(snap.events));
                setEvents(snap.events as DoseEvent[]);
            } else {
                localStorage.removeItem('hrt-events');
            }
            if (Array.isArray(snap.labResults)) {
                localStorage.setItem('hrt-lab-results', JSON.stringify(snap.labResults));
                setLabResults(snap.labResults as LabResult[]);
            } else {
                localStorage.removeItem('hrt-lab-results');
            }
            if (Array.isArray(snap.gelProducts)) {
                writeCustomGelProducts(snap.gelProducts as GelProductSpec[]);
                setGelProducts(snap.gelProducts as GelProductSpec[]);
            } else {
                localStorage.removeItem('hrt-gel-products');
            }
            if (typeof snap.weight === 'string') {
                localStorage.setItem('hrt-weight', snap.weight);
            } else {
                localStorage.removeItem('hrt-weight');
            }
            if (typeof snap.lastModified === 'string') {
                localStorage.setItem('hrt-last-modified', snap.lastModified);
            } else {
                localStorage.removeItem('hrt-last-modified');
            }
            if (typeof snap.lastDataUpdated === 'string') {
                localStorage.setItem('hrt-last-data-updated', snap.lastDataUpdated);
            } else {
                localStorage.removeItem('hrt-last-data-updated');
            }
            if (typeof snap.dataHash === 'string') {
                localStorage.setItem('hrt-data-hash', snap.dataHash);
            } else {
                localStorage.removeItem('hrt-data-hash');
            }
        } catch (rollbackError) {
            console.error('Rollback from pre-import snapshot failed:', rollbackError);
        }
    };

    const processImportedData = async (parsed: unknown): Promise<boolean> => {
        try {
            const fallbackWeight = importFallbackWeight(parsed, DEFAULT_WEIGHT_KG);
            const precheck = precheckImportedBackup(parsed, fallbackWeight);
            const { events: newEvents, labResults: newLabResults, gelProducts: newGelProducts, migratedCount } = precheck;

            if (!importHasContent(precheck)) {
                throw new Error('No valid entries');
            }

            // Fatal: a non-empty section whose rows were ALL rejected is ambiguous
            // corruption. Abort by default and write NOTHING; offer a download of
            // just the accepted rows so the user can salvage them.
            if (precheck.fatalErrors.length > 0) {
                const reasonList = (rows: { index: number; reason: string }[]) =>
                    [...new Set(rows.map(r => r.reason))].join(', ');
                const fatalLines = precheck.fatalErrors.map((entry) => {
                    const section = entry.split(':')[0];
                    const total = section === 'events' ? precheck.stats.eventsTotal
                        : section === 'labResults' ? precheck.stats.labsTotal
                        : precheck.stats.gelsTotal;
                    const reasons = section === 'events' ? reasonList(precheck.stats.eventsRejected)
                        : section === 'labResults' ? reasonList(precheck.stats.labsRejected)
                        : reasonList(precheck.stats.gelsRejected);
                    return t('import.fatal_detail')
                        .replace('{section}', section)
                        .replace('{total}', String(total))
                        .replace('{reasons}', reasons);
                });
                const fatalMessage = [t('import.fatal_title'), ...fatalLines].join('\n\n');
                const choice = await showDialog('alert', fatalMessage, { thirdOption: t('import.export_repaired') });
                if (choice === 'third') {
                    downloadRepairedCopy(precheck);
                }
                return false;
            }

            // Non-fatal issues (skipped rows, reassigned duplicate ids, migrated
            // weights, missing gel refs, rejected units) need an explicit ack.
            if (precheck.warnings.length > 0) {
                const warningMessage = `${t('import.warnings_detail').replace('{details}', precheck.warnings.join('; '))}\n\n${t('import.proceed_confirm')}`;
                const choice = await showDialog('confirm', warningMessage);
                if (choice !== 'confirm') return false;
            }

            // An explicit `events: []` section means CLEAR ALL dose events — a
            // destructive clear gets its own dedicated confirm (F17).
            if (newEvents !== null && newEvents.length === 0) {
                const choice = await showDialog('confirm', t('import.clear_events_confirm'));
                if (choice !== 'confirm') return false;
            }

            // Snapshot current data right before applying so the import can be undone.
            // Includes the legacy weight so a future restore can return it too.
            localStorage.setItem('hrt-pre-import-snapshot', JSON.stringify({
                events,
                labResults,
                gelProducts,
                weight: localStorage.getItem('hrt-weight'),
                lastModified: localStorage.getItem('hrt-last-modified'),
                lastDataUpdated: localStorage.getItem('hrt-last-data-updated'),
                dataHash: localStorage.getItem('hrt-data-hash'),
                savedAt: new Date().toISOString(),
            }));

            try {
                const nextEvents = newEvents ?? events;
                const nextLabResults = newLabResults ?? labResults;

                if (newEvents !== null) {
                    setEvents(newEvents);
                    localStorage.setItem('hrt-events', JSON.stringify(newEvents));
                    if (newEvents.length > 0) {
                        localStorage.setItem('hrt-weight', latestEventWeight(newEvents).toString());
                    } else {
                        // An explicit `events: []` has no weight source; a stale
                        // hrt-weight would otherwise keep flowing into hashes/cloud sync.
                        localStorage.removeItem('hrt-weight');
                    }
                }

                // Only overwrite labs when the file actually carried a labResults
                // section; a gel-only / events-only backup leaves existing labs intact.
                if (newLabResults !== null) {
                    setLabResults(newLabResults);
                    localStorage.setItem('hrt-lab-results', JSON.stringify(newLabResults));
                }

                // Restore custom gel products so imported gel events resolve their real
                // kinetics instead of silently falling back to the default product.
                if (newGelProducts !== null) {
                    setGelProducts(newGelProducts);
                    writeCustomGelProducts(newGelProducts);
                }

                const lastModified = new Date().toISOString();
                localStorage.setItem('hrt-last-modified', lastModified);
                localStorage.setItem('hrt-last-data-updated', lastModified);
                const langValue = localStorage.getItem('hrt-lang') || lang;
                const dataHash = computeDataHash({
                    events: nextEvents,
                    weight: latestEventWeight(nextEvents),
                    labResults: nextLabResults,
                    lang: langValue,
                    gelProducts: newGelProducts ?? gelProducts,
                    ...readExtraSyncFields(),
                });
                localStorage.setItem('hrt-data-hash', dataHash);
                window.dispatchEvent(new CustomEvent('hrt-local-data-updated', { detail: { key: 'hrt-import', lastModified } }));
            } catch (applyError) {
                // Any failure mid-apply (storage full, hash error, ...) must not
                // leave a half-imported backup behind: roll back to the snapshot.
                console.error('Import failed during apply; rolling back.', applyError);
                restorePreImportSnapshot();
                showDialog('alert', t('drawer.import_error'));
                return false;
            }

            if (migratedCount > 0) {
                showDialog('alert', `${t('migration.per_dose_weight')}\n\n${t('settings.import_snapshot_hint')}`);
            } else {
                showDialog('alert', `${t('drawer.import_success')}\n\n${t('settings.import_snapshot_hint')}`);
            }
            return true;
        } catch (error) {
            console.error(error);
            showDialog('alert', t('drawer.import_error'));
            return false;
        }
    };

    const importEventsFromJson = async (text: string): Promise<boolean> => {
        try {
            const parsed: unknown = JSON.parse(text);
            const confirmKey = (isAuthenticated && !isAuthLoading) ? 'import.overwrite_confirm' : 'import.overwrite_confirm_local';
            const confirmation = await showDialog('confirm', t(confirmKey));
            if (confirmation !== 'confirm') {
                return false;
            }

            if (
                isRecord(parsed) &&
                Boolean(parsed.encrypted) &&
                typeof parsed.iv === 'string' &&
                typeof parsed.salt === 'string' &&
                typeof parsed.data === 'string'
            ) {
                setPendingImportText(text);
                setIsPasswordInputOpen(true);
                return true;
            }

            return processImportedData(parsed);
        } catch (error) {
            console.error(error);
            showDialog('alert', t('drawer.import_error'));
            return false;
        }
    };

    const handlePasswordSubmit = async (passwordInput: string) => {
        if (!pendingImportText) return;

        const decrypted = await decryptData(pendingImportText, passwordInput);
        if (!decrypted) {
            showDialog('alert', t('import.decrypt_error'));
            return;
        }

        setIsPasswordInputOpen(false);
        setPendingImportText(null);

        try {
            const parsed: unknown = JSON.parse(decrypted);
            processImportedData(parsed);
        } catch (error) {
            console.error(error);
            showDialog('alert', t('import.decrypt_error'));
        }
    };

    const handleQuickExport = () => {
        if (events.length === 0 && labResults.length === 0 && gelProducts.length === 0) {
            showDialog('alert', t('drawer.empty_export'));
            return;
        }

        const exportData = {
            meta: { version: 2, exportedAt: new Date().toISOString() },
            weight: latestEventWeight(events),
            events,
            labResults,
            gelProducts,
        };

        navigator.clipboard.writeText(JSON.stringify(exportData, null, 2)).then(() => {
            showDialog('alert', t('drawer.export_copied'));
        }).catch((error) => {
            console.error('Failed to copy:', error);
        });
    };

    const downloadFile = (data: string, filename: string) => {
        const blob = new Blob([data], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        link.click();
        URL.revokeObjectURL(url);
    };

    // Salvage path after a fatal precheck: a copy containing ONLY the sections
    // that still have importable rows (buildRepairedBackup). Sections that lost
    // every row are omitted entirely, so re-importing the copy keeps existing
    // data instead of wiping the section with an explicit empty array.
    const downloadRepairedCopy = (precheck: ImportPrecheck) => {
        const repaired = buildRepairedBackup(precheck);
        if (Array.isArray(repaired.events) && repaired.events.length > 0) {
            repaired.weight = latestEventWeight(repaired.events as DoseEvent[]);
        }
        downloadFile(JSON.stringify(repaired, null, 2), 'hrt-repaired-backup.json');
    };

    const handleExport = () => {
        if (events.length === 0 && labResults.length === 0 && gelProducts.length === 0) {
            showDialog('alert', t('drawer.empty_export'));
            return;
        }
        const exportData = {
            meta: { version: 2, exportedAt: new Date().toISOString() },
            weight: latestEventWeight(events),
            events,
            labResults,
            gelProducts,
        };
        downloadFile(JSON.stringify(exportData, null, 2), `hrt-dosages-${new Date().toISOString().split('T')[0]}.json`);
    };

    const handleClearAllEvents = () => {
        if (!events.length) return;

        showDialog('confirm', t('drawer.clear_confirm'), () => {
            setEvents([]);
            localStorage.setItem('hrt-events', JSON.stringify([]));
            const lastModified = new Date().toISOString();
            localStorage.setItem('hrt-last-modified', lastModified);
            localStorage.setItem('hrt-last-data-updated', lastModified);
            const langValue = localStorage.getItem('hrt-lang') || lang;
            const dataHash = computeDataHash({
                events: [],
                weight: DEFAULT_WEIGHT_KG,
                labResults,
                lang: langValue,
                gelProducts,
                ...readExtraSyncFields(),
            });
            localStorage.setItem('hrt-data-hash', dataHash);
            window.dispatchEvent(new CustomEvent('hrt-local-data-updated', { detail: { key: 'hrt-events', lastModified } }));
        });
    };

    const isZh = lang === 'zh' || lang === 'zh-TW';
    const currentWeight = useMemo(() => {
        // Explicit hrt-weight override takes precedence when edited in Settings if newer or when no events exist
        try {
            const stored = localStorage.getItem('hrt-weight');
            if (stored !== null) {
                const parsed = parseFloat(stored);
                if (Number.isFinite(parsed) && parsed > 0) return parsed;
            }
        } catch { /* ignore */ }
        return prefillWeightKG(events);
    }, [events, weightVersion]);

    const currentLangLabel = useMemo(() => {
        const found = languageOptions.find(o => o.value === lang);
        return found ? found.label : lang.toUpperCase();
    }, [languageOptions, lang]);

    const handleOpenWeightModal = () => {
        setWeightDraft(currentWeight.toFixed(1));
        setIsWeightModalOpen(true);
    };

    const handleSaveWeight = () => {
        const parsed = parseFloat(weightDraft);
        if (!Number.isFinite(parsed) || parsed < 20 || parsed > 250) {
            showDialog('alert', isZh ? '请输入合理的体重数值（20–250 kg）' : 'Please enter a valid weight (20–250 kg)');
            return;
        }
        const rounded = Math.round(parsed * 10) / 10;
        localStorage.setItem('hrt-weight', String(rounded));
        const now = new Date().toISOString();
        localStorage.setItem('hrt-last-modified', now);
        localStorage.setItem('hrt-last-data-updated', now);
        window.dispatchEvent(new CustomEvent('hrt-local-data-updated', { detail: { key: 'hrt-weight', lastModified: now } }));
        setWeightVersion(v => v + 1);
        setIsWeightModalOpen(false);
    };

    const getModeLabel = (mode: ThemeMode, labelKey: string) => {
        if (isZh) {
            if (mode === 'system') return '跟随系统';
            if (mode === 'light') return '浅色';
            return '深色';
        }
        return t(labelKey);
    };

    return (
        <div className="min-h-full px-4 py-5 md:px-6">
            <div className="mx-auto w-full max-w-2xl space-y-4">
                {/* Page Title */}
                <h1 className="text-2xl font-bold tracking-tight px-0.5" style={{ color: 'var(--md-on-surface)' }}>
                    {t('nav.settings') || '设置'}
                </h1>

                {/* Card 1: Appearance & Dynamic Color (Material You) */}
                <section
                    className="rounded-[24px] p-4 space-y-3.5"
                    style={{ background: 'var(--md-surface-container-low)' }}
                >
                    <h2 className="text-sm font-bold px-0.5" style={{ color: 'var(--md-on-surface)' }}>
                        {isZh ? '外观与动态配色 (Material You)' : `${t('settings.group.appearance') || 'Appearance'} (Material You)`}
                    </h2>

                    <div
                        className="grid grid-cols-3 gap-1 p-1 rounded-full"
                        style={{ background: 'var(--md-surface-container-high)' }}
                        role="radiogroup"
                        aria-label={t('settings.theme.mode')}
                    >
                        {THEME_MODE_OPTIONS.map(([mode, _Icon, labelKey], index) => {
                            const active = themeMode === mode;
                            return (
                                <button
                                    key={mode}
                                    type="button"
                                    role="radio"
                                    aria-checked={active}
                                    tabIndex={active ? 0 : -1}
                                    ref={(el) => { themeModeRefs.current[index] = el; }}
                                    onClick={() => setThemeMode(mode)}
                                    onKeyDown={(e) => handleThemeModeKeyDown(e, index)}
                                    className="flex h-9 items-center justify-center rounded-full px-3 text-xs font-bold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--md-primary)]"
                                    style={active ? {
                                        background: 'var(--md-primary)',
                                        color: 'var(--md-on-primary)',
                                    } : {
                                        color: 'var(--md-on-surface-variant)',
                                    }}
                                >
                                    <span>{getModeLabel(mode, labelKey)}</span>
                                </button>
                            );
                        })}
                    </div>

                    <ThemePicker />
                </section>

                {/* Card 2: Core Preferences List (matching 04 设置 · Settings (MD3e).png) */}
                <section
                    className="rounded-[24px] p-3 space-y-2"
                    style={{ background: 'var(--md-surface-container-low)' }}
                >
                    <button
                        type="button"
                        onClick={() => setIsLangModalOpen(true)}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 rounded-[18px] text-left transition active:scale-[0.985]"
                        style={{ background: 'var(--md-surface-container-lowest)' }}
                    >
                        <span className="text-sm font-medium" style={{ color: 'var(--md-on-surface)' }}>
                            {isZh ? '语言设置' : t('drawer.lang')}
                        </span>
                        <span className="text-[13px] font-bold shrink-0" style={{ color: 'var(--md-primary)' }}>
                            {currentLangLabel} ›
                        </span>
                    </button>

                    <button
                        type="button"
                        onClick={handleOpenWeightModal}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 rounded-[18px] text-left transition active:scale-[0.985]"
                        style={{ background: 'var(--md-surface-container-lowest)' }}
                    >
                        <span className="text-sm font-medium" style={{ color: 'var(--md-on-surface)' }}>
                            {isZh ? '当前体重' : (t('field.weight') || 'Current Weight')}
                        </span>
                        <span className="text-[13px] font-bold shrink-0" style={{ color: 'var(--md-primary)' }}>
                            {currentWeight.toFixed(1)} kg ›
                        </span>
                    </button>

                    <button
                        type="button"
                        onClick={() => setIsGelModalOpen(true)}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 rounded-[18px] text-left transition active:scale-[0.985]"
                        style={{ background: 'var(--md-surface-container-lowest)' }}
                    >
                        <span className="text-sm font-medium" style={{ color: 'var(--md-on-surface)' }}>
                            {isZh ? '自定义凝胶配方' : (t('settings.group.gels') || 'Custom Gels')}
                        </span>
                        <span className="text-[13px] font-bold shrink-0" style={{ color: 'var(--md-primary)' }}>
                            {isZh ? `${gelProducts.length} 个配方` : `${gelProducts.length}`} ›
                        </span>
                    </button>

                    <button
                        type="button"
                        onClick={() => setIsModelInfoOpen(true)}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 rounded-[18px] text-left transition active:scale-[0.985]"
                        style={{ background: 'var(--md-surface-container-lowest)' }}
                    >
                        <span className="text-sm font-medium" style={{ color: 'var(--md-on-surface)' }}>
                            {isZh ? '药代动力学模型说明' : t('drawer.model_title')}
                        </span>
                        <span className="text-[13px] font-bold shrink-0" style={{ color: 'var(--md-primary)' }}>
                            {isZh ? '查看' : 'View'} ›
                        </span>
                    </button>
                </section>

                {/* Card 3: Export / Import Side-by-Side Tonal Pills */}
                <section
                    className="rounded-[24px] p-3.5 grid grid-cols-2 gap-2.5"
                    style={{ background: 'var(--md-surface-container-low)' }}
                >
                    <button
                        type="button"
                        onClick={handleExport}
                        className="h-10 rounded-full text-xs font-bold flex items-center justify-center transition active:scale-95"
                        style={{
                            background: 'var(--md-primary-container)',
                            color: 'var(--md-on-primary-container)',
                        }}
                    >
                        <span>{isZh ? '导出数据' : t('export.title')}</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setIsImportModalOpen(true)}
                        className="h-10 rounded-full text-xs font-bold flex items-center justify-center transition active:scale-95"
                        style={{
                            background: 'var(--md-secondary-container)',
                            color: 'var(--md-on-secondary-container)',
                        }}
                    >
                        <span>{isZh ? '导入数据' : t('import.title')}</span>
                    </button>
                </section>

                {/* Card 4: Additional Data & About Items (preserving 100% of original app actions) */}
                <section
                    className="rounded-[24px] p-3 space-y-2"
                    style={{ background: 'var(--md-surface-container-low)' }}
                >
                    <button
                        type="button"
                        onClick={handleQuickExport}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3 rounded-[18px] text-left transition active:scale-[0.985]"
                        style={{ background: 'var(--md-surface-container-lowest)' }}
                    >
                        <span className="text-sm font-medium" style={{ color: 'var(--md-on-surface)' }}>
                            {t('drawer.export_quick')}
                        </span>
                        <span className="text-[13px] font-bold shrink-0" style={{ color: 'var(--md-primary)' }}>
                            {isZh ? '复制' : 'Copy'} ›
                        </span>
                    </button>

                    <button
                        type="button"
                        onClick={() => setIsStatisticsOpen(true)}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3 rounded-[18px] text-left transition active:scale-[0.985]"
                        style={{ background: 'var(--md-surface-container-lowest)' }}
                    >
                        <span className="text-sm font-medium" style={{ color: 'var(--md-on-surface)' }}>
                            {t('statistics.title')}
                        </span>
                        <span className="text-[13px] font-bold shrink-0" style={{ color: 'var(--md-primary)' }}>
                            {isZh ? '查看' : 'View'} ›
                        </span>
                    </button>

                    <button
                        type="button"
                        onClick={() => setIsDisclaimerOpen(true)}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3 rounded-[18px] text-left transition active:scale-[0.985]"
                        style={{ background: 'var(--md-surface-container-lowest)' }}
                    >
                        <span className="text-sm font-medium" style={{ color: 'var(--md-on-surface)' }}>
                            {t('drawer.disclaimer')}
                        </span>
                        <span className="text-[13px] font-bold shrink-0" style={{ color: 'var(--md-primary)' }}>
                            {isZh ? '查看' : 'View'} ›
                        </span>
                    </button>

                    <button
                        type="button"
                        onClick={() => {
                            showDialog('confirm', t('drawer.github_confirm'), () => {
                                window.open('https://github.com/TransmtfTeam/Transmtf-HRT-Tracker', '_blank');
                            });
                        }}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3 rounded-[18px] text-left transition active:scale-[0.985]"
                        style={{ background: 'var(--md-surface-container-lowest)' }}
                    >
                        <span className="text-sm font-medium" style={{ color: 'var(--md-on-surface)' }}>
                            {t('drawer.github')}
                        </span>
                        <span className="text-[13px] font-bold shrink-0" style={{ color: 'var(--md-primary)' }}>
                            GitHub ›
                        </span>
                    </button>

                    <button
                        type="button"
                        onClick={() => {
                            showDialog('confirm', t('drawer.contact_confirm'), () => {
                                window.open('https://x.com/axzamyzed', '_blank');
                            });
                        }}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3 rounded-[18px] text-left transition active:scale-[0.985]"
                        style={{ background: 'var(--md-surface-container-lowest)' }}
                    >
                        <span className="text-sm font-medium" style={{ color: 'var(--md-on-surface)' }}>
                            {t('drawer.contact')}
                        </span>
                        <span className="text-[13px] font-bold shrink-0" style={{ color: 'var(--md-primary)' }}>
                            @axzamyzed ›
                        </span>
                    </button>

                    <button
                        type="button"
                        onClick={handleClearAllEvents}
                        disabled={!events.length}
                        className={`flex w-full items-center justify-between gap-3 px-4 py-3 rounded-[18px] text-left transition ${
                            events.length ? 'active:scale-[0.985]' : 'cursor-not-allowed opacity-50'
                        }`}
                        style={{ background: 'var(--md-surface-container-lowest)' }}
                    >
                        <span className="text-sm font-medium" style={{ color: 'var(--md-error)' }}>
                            {t('drawer.clear')}
                        </span>
                        <span className="text-[13px] font-bold shrink-0" style={{ color: 'var(--md-error)' }}>
                            {isZh ? '清空' : 'Clear'} ›
                        </span>
                    </button>
                </section>

                <div className="pb-4 pt-1 text-center">
                    <p className="text-xs font-medium" style={{ color: 'var(--md-on-surface-variant)' }}>{APP_VERSION}</p>
                </div>
            </div>

            {/* Language Selector Modal */}
            <Modal
                isOpen={isLangModalOpen}
                onClose={() => setIsLangModalOpen(false)}
                title={isZh ? '语言设置' : t('drawer.lang')}
            >
                <div className="rounded-[24px] p-3 space-y-2 my-1" style={{ background: 'var(--md-surface-container-low)' }}>
                    {languageOptions.map(opt => {
                        const active = lang === opt.value;
                        return (
                            <button
                                key={opt.value}
                                type="button"
                                onClick={() => {
                                    setLang(opt.value as Lang);
                                    setIsLangModalOpen(false);
                                }}
                                className="w-full px-4 py-3 rounded-[18px] flex items-center justify-between gap-3 transition active:scale-[0.99]"
                                style={{
                                    background: active ? 'var(--md-primary-container)' : 'var(--md-surface-container-lowest)',
                                    color: active ? 'var(--md-on-primary-container)' : 'var(--md-on-surface)',
                                }}
                            >
                                <span className="flex items-center gap-3 text-sm font-bold">
                                    {opt.icon}
                                    <span>{opt.label}</span>
                                </span>
                                {active && <span className="text-xs font-bold">✓</span>}
                            </button>
                        );
                    })}
                </div>
            </Modal>

            {/* Default Weight Editor Modal */}
            <Modal
                isOpen={isWeightModalOpen}
                onClose={() => setIsWeightModalOpen(false)}
                title={isZh ? '设置当前体重' : 'Set Current Weight'}
                footer={
                    <div className="flex justify-end gap-2">
                        <button
                            type="button"
                            onClick={() => setIsWeightModalOpen(false)}
                            className="px-5 h-10 rounded-full text-xs font-bold"
                            style={{ background: 'var(--md-surface-container-high)', color: 'var(--md-on-surface-variant)' }}
                        >
                            {t('btn.cancel') || '取消'}
                        </button>
                        <button
                            type="button"
                            onClick={handleSaveWeight}
                            className="px-5 h-10 rounded-full text-xs font-bold"
                            style={{ background: 'var(--md-primary)', color: 'var(--md-on-primary)' }}
                        >
                            {t('btn.save') || '保存'}
                        </button>
                    </div>
                }
            >
                <div className="space-y-3 py-2">
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--md-on-surface-variant)' }}>
                        {isZh ? '用于新增用药与快捷记药时的默认体重参数（单位：kg）。' : 'Default body weight (kg) used when logging new doses and quick doses.'}
                    </p>
                    <div className="flex items-center gap-2">
                        <input
                            type="number"
                            inputMode="decimal"
                            min="20"
                            max="250"
                            step="0.1"
                            value={weightDraft}
                            onChange={e => setWeightDraft(e.target.value)}
                            className="flex-1 px-4 py-3 rounded-2xl text-base font-bold font-mono border focus:outline-none"
                            style={{
                                background: 'var(--md-surface-container-lowest)',
                                borderColor: 'var(--md-outline-variant)',
                                color: 'var(--md-on-surface)',
                            }}
                        />
                        <span className="text-sm font-bold px-2" style={{ color: 'var(--md-on-surface-variant)' }}>kg</span>
                    </div>
                </div>
            </Modal>

            {/* Custom Gel Formula Manager Modal */}
            <Modal
                isOpen={isGelModalOpen}
                onClose={() => setIsGelModalOpen(false)}
                title={isZh ? '自定义凝胶配方' : (t('settings.group.gels') || 'Custom Gels')}
            >
                <div className="py-1">
                    <CustomGelManager />
                </div>
            </Modal>

            <ImportModal
                isOpen={isImportModalOpen}
                onClose={() => setIsImportModalOpen(false)}
                onImportJson={importEventsFromJson}
            />

            <PasswordInputModal
                isOpen={isPasswordInputOpen}
                onClose={() => setIsPasswordInputOpen(false)}
                onConfirm={handlePasswordSubmit}
            />

            <DisclaimerModal
                isOpen={isDisclaimerOpen}
                onClose={() => setIsDisclaimerOpen(false)}
            />

            <ModelInfoModal
                isOpen={isModelInfoOpen}
                onClose={() => setIsModelInfoOpen(false)}
            />

            <StatisticsModal
                isOpen={isStatisticsOpen}
                onClose={() => setIsStatisticsOpen(false)}
            />
        </div>
    );
};

export default SettingsPage;
