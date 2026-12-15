import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useLocation, useNavigate, Outlet } from 'react-router-dom';
import { Settings, Plus, Activity, Calendar, FlaskConical, User } from 'lucide-react';
import { useTranslation } from '../contexts/LanguageContext';
import { useDialog } from '../contexts/DialogContext';
import { useAuth } from '../contexts/AuthContext';
import { API_ORIGIN } from '../api/config';
import { useAppData, PER_DOSE_WEIGHT_MIGRATION_EVENT } from '../contexts/AppDataContext';
import { formatDate, formatTime } from '../utils/helpers';
import { clearAllLocalMedicalData } from '../utils/localDataCleanup';
import { DoseEvent, LabResult } from '../../logic';

import DoseFormModal from './DoseFormModal';
import BatchDoseModal from './BatchDoseModal';
import LabResultModal from './LabResultModal';

type ViewKey = 'home' | 'history' | 'lab' | 'settings' | 'profile';

const MainLayout: React.FC = () => {
    const { t, lang } = useTranslation();
    const { showDialog } = useDialog();
    const navigate = useNavigate();
    const location = useLocation();
    const { isAuthenticated, user } = useAuth();
    const { events, setEvents, labResults, setLabResults, currentTime, isComputing } = useAppData();

    const [isFormOpen, setIsFormOpen] = useState(false);
    const [editingEvent, setEditingEvent] = useState<DoseEvent | null>(null);
    const [isLabModalOpen, setIsLabModalOpen] = useState(false);
    const [editingLab, setEditingLab] = useState<LabResult | null>(null);
    const [isBatchOpen, setIsBatchOpen] = useState(false);

    const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
    const [avatarError, setAvatarError] = useState(false);
    const mainScrollRef = useRef<HTMLDivElement>(null);

    const currentView = useMemo<ViewKey | null>(() => {
        const { pathname } = location;
        if (pathname === '/') return 'home';
        if (pathname.startsWith('/history')) return 'history';
        if (pathname.startsWith('/lab')) return 'lab';
        if (pathname.startsWith('/settings')) return 'settings';
        if (pathname === '/profile' || pathname === '/account' || pathname.startsWith('/account/')) return 'profile';
        return null;
    }, [location.pathname]);

    const handleViewChange = (view: ViewKey) => {
        const routes: Record<ViewKey, string> = {
            home: '/',
            history: '/history',
            lab: '/lab',
            settings: '/settings',
            profile: '/profile',
        };
        navigate(routes[view]);
    };

    useEffect(() => {
        const handler = () => {
            showDialog('alert', t('migration.per_dose_weight'));
        };        window.addEventListener(PER_DOSE_WEIGHT_MIGRATION_EVENT, handler);
        return () => window.removeEventListener(PER_DOSE_WEIGHT_MIGRATION_EVENT, handler);
    }, [showDialog, t]);

    useEffect(() => {
        const shouldLock = isFormOpen || isLabModalOpen || isBatchOpen;
        document.body.style.overflow = shouldLock ? 'hidden' : '';
        return () => { document.body.style.overflow = ''; };
    }, [isFormOpen, isLabModalOpen, isBatchOpen]);

    useEffect(() => {
        const el = mainScrollRef.current;
        if (el) el.scrollTo({ top: 0, behavior: 'smooth' });
        const notifyLayout = () => window.dispatchEvent(new Event('resize'));
        const rafIds: number[] = [];
        const raf1 = requestAnimationFrame(() => {
            notifyLayout();
            rafIds.push(requestAnimationFrame(notifyLayout));
        });
        rafIds.push(raf1);
        const timers = [100, 300, 600].map(delay => setTimeout(notifyLayout, delay));
        return () => {
            rafIds.forEach(cancelAnimationFrame);
            timers.forEach(clearTimeout);
        };
    }, [location.pathname]);

    useEffect(() => {
        if (isAuthenticated && user) {
            // Prefer OIDC avatar URL, fallback to uploaded avatar
            if (user.avatarUrl) {
                setAvatarUrl(user.avatarUrl);
            } else if (user.username) {
                setAvatarUrl(`${API_ORIGIN}/api/avatars/${user.username}`);
            }
            setAvatarError(false);
        } else {
            setAvatarUrl(null);
            setAvatarError(false);
        }
    }, [isAuthenticated, user]);

    // FINAL-REVIEW (blocker 1): this device holds medical records that were
    // never synced under the current account. Sync is paused (see canSync)
    // until the user decides what should happen to them — otherwise the new
    // account's first sync would upload the previous account's records.
    const ownershipPromptShownRef = useRef(false);
    useEffect(() => {
        if (!isAuthenticated || ownershipPromptShownRef.current) return;
        if (localStorage.getItem('hrt-data-ownership-pending') !== '1') return;
        ownershipPromptShownRef.current = true;
        (async () => {
            const choice = await showDialog('confirm', t('sync.ownership_prompt'), {
                confirmText: t('sync.ownership_upload'),
                cancelText: t('sync.ownership_clear'),
                thirdOption: t('sync.ownership_later'),
            });
            if (choice === 'confirm') {
                // Upload: sync resumes and pushes the local records to this account.
                localStorage.removeItem('hrt-data-ownership-pending');
            } else if (choice === 'cancel') {
                // Clear: wipe local records (storage + in-memory state holders).
                clearAllLocalMedicalData();
                localStorage.removeItem('hrt-data-ownership-pending');
            }
            // 'third' (later): keep the flag — sync stays paused; the prompt
            // reappears on the next mount.
            ownershipPromptShownRef.current = false;
        })();
    }, [isAuthenticated, showDialog, t]);

    const navItems = useMemo(() => [
        { id: 'home' as ViewKey, label: t('nav.home'), icon: Activity },
        { id: 'history' as ViewKey, label: t('nav.history'), icon: Calendar },
        { id: 'lab' as ViewKey, label: t('nav.lab'), icon: FlaskConical },
        { id: 'settings' as ViewKey, label: t('nav.settings'), icon: Settings },
        { id: 'profile' as ViewKey, label: t('nav.account') || 'Profile', icon: User },
    ], [t]);

    const handleAddEvent = () => { setEditingEvent(null); setIsFormOpen(true); };
    const handleEditEvent = (e: DoseEvent) => { setEditingEvent(e); setIsFormOpen(true); };
    const handleAddLabResult = () => { setEditingLab(null); setIsLabModalOpen(true); };
    const handleEditLabResult = (r: LabResult) => { setEditingLab(r); setIsLabModalOpen(true); };
    const handleClearLabResults = () => {
        if (!labResults.length) return;
        showDialog('confirm', t('lab.clear_confirm'), () => setLabResults([]));
    };
    const handleSaveEvent = (e: DoseEvent) => {
        setEvents(prev => {
            const exists = prev.find(p => p.id === e.id);
            return exists ? prev.map(p => p.id === e.id ? e : p) : [...prev, e];
        });
    };
    const handleDeleteEvent = (id: string) => {
        showDialog('confirm', t('timeline.delete_confirm'), () => {
            setEvents(prev => prev.filter(e => e.id !== id));
        });
    };
    const handleSaveBatch = (newEvents: DoseEvent[]) => {
        setEvents(prev => [...prev, ...newEvents]);
    };

    return (
        <div className="h-[100dvh] min-h-screen w-full overflow-x-hidden flex flex-col select-none font-sans"
            style={{ background: 'var(--md-surface)', color: 'var(--md-on-surface)', overscrollBehaviorX: 'none' }}>

            {/* ── Desktop top bar (lg: 1024px+ so desktop Chrome resized to phone/portrait aspect ratio renders mobile UI) ── */}
            <header className="hidden lg:flex shrink-0 items-center justify-between gap-3 px-6 h-16 sticky top-0 z-20 border-b"
                style={{
                    background: 'var(--md-surface-container)',
                    borderColor: 'var(--md-outline-variant)',
                }}
            >
                <div className="flex shrink-0 items-center gap-3 lg:min-w-[160px] xl:min-w-[220px]">
                    <div className="h-9 w-9 rounded-xl border overflow-hidden"
                        style={{ borderColor: 'var(--md-outline-variant)' }}>
                        <img src="/favicon.ico" alt="logo" className="h-full w-full object-cover" />
                    </div>
                    <p className="hidden xl:block text-sm font-bold tracking-tight whitespace-nowrap" style={{ color: 'var(--md-on-surface)' }}>Transmtf HRT Tracker</p>
                </div>

                <nav aria-label={t('nav.aria_primary')} className="flex shrink-0 items-center gap-1">
                    {navItems.map(({ id, label, icon: Icon }) => {
                        const active = currentView === id;
                        return (
                            <button
                                key={id}
                                onClick={() => handleViewChange(id)}
                                aria-current={active ? 'page' : undefined}
                                className="flex items-center gap-1.5 lg:gap-2 px-3 lg:px-4 h-10 rounded-full text-xs lg:text-sm font-medium whitespace-nowrap transition-all duration-200 active:scale-95"
                                style={active ? {
                                    background: 'var(--md-secondary-container)',
                                    color: 'var(--md-on-secondary-container)',
                                    fontWeight: 600,
                                } : {
                                    color: 'var(--md-on-surface-variant)',
                                }}
                            >
                                <Icon size={17} className="shrink-0" />
                                <span>{label}</span>
                            </button>
                        );
                    })}
                </nav>

                <div className="flex shrink-0 items-center gap-2 lg:gap-3 lg:min-w-[160px] xl:min-w-[260px] justify-end">
                    {isComputing ? (
                        <span className="flex items-center gap-1.5 rounded-full xl:px-3 xl:py-1.5 text-xs font-medium whitespace-nowrap"
                            style={{ color: 'var(--md-primary)', background: 'var(--md-primary-container)' }}
                            title={t('common.computing') || '计算中…'}>
                            <span className="inline-block h-2 w-2 rounded-full animate-pulse" style={{ background: 'var(--md-primary)' }} aria-hidden="true" />
                            <span className="hidden xl:inline">{t('common.computing') || '计算中…'}</span>
                            <span className="sr-only xl:hidden">{t('common.computing') || '计算中…'}</span>
                        </span>
                    ) : (
                        <div className="hidden xl:flex items-center gap-1.5 px-2 py-1 text-xs font-medium whitespace-nowrap"
                            style={{ color: 'var(--md-on-surface-variant)' }}>
                            <span>{formatDate(currentTime, lang)}</span>
                            <span>·</span>
                            <span className="font-mono">{formatTime(currentTime)}</span>
                        </div>
                    )}
                    <button
                        onClick={handleAddEvent}
                        className="flex items-center gap-2 rounded-full px-4 h-10 text-sm font-medium whitespace-nowrap transition-all duration-200 active:scale-95"
                        style={{
                            background: 'var(--md-primary)',
                            color: 'var(--md-on-primary)',
                        }}
                    >
                        <Plus size={16} />
                        <span>{t('btn.add')}</span>
                    </button>
                    <button
                        onClick={() => navigate('/profile')}
                        aria-label={t('nav.account') || 'Profile'}
                        className="h-9 w-9 rounded-full border overflow-hidden transition"
                        style={{ borderColor: 'var(--md-outline-variant)' }}
                    >
                        {isAuthenticated && avatarUrl && !avatarError ? (
                            <img src={avatarUrl} alt="" aria-hidden="true" className="h-full w-full object-cover" onError={() => setAvatarError(true)} />
                        ) : (
                            <div className="flex h-full w-full items-center justify-center"
                                style={{ background: 'var(--md-surface-container-high)' }}>
                                <User size={17} style={{ color: 'var(--md-on-surface-variant)' }} aria-hidden="true" />
                            </div>
                        )}
                    </button>
                </div>
            </header>

            {/* ── Scrollable content ── */}
            <main
                ref={mainScrollRef}
                className="flex-1 min-w-0 w-full overflow-y-auto overflow-x-hidden"
                style={{ background: 'var(--md-surface)', overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
            >
                <div
                    key={location.pathname}
                    className="min-h-full w-full min-w-0 max-w-full overflow-x-hidden"
                    style={{ animation: 'fadeSlideIn 0.25s ease-out' }}
                >
                    <Outlet context={{
                        onEditEvent: handleEditEvent,
                        onAddEvent: handleAddEvent,
                        onBatchAdd: () => setIsBatchOpen(true),
                        onAddLabResult: handleAddLabResult,
                        onEditLabResult: handleEditLabResult,
                        onClearLabResults: handleClearLabResults,
                    }} />
                    {/* bottom padding so content isn't hidden behind mobile nav */}
                    <div className="h-24 lg:h-6" />
                </div>
            </main>

            {/* ── Mobile bottom nav — MD3 Navigation Bar (shown below lg: 1024px) ── */}
            <nav aria-label={t('nav.aria_mobile')} className="fixed bottom-0 left-0 right-0 z-40 lg:hidden border-t"
                style={{
                    background: 'var(--md-surface-container)',
                    borderColor: 'var(--md-outline-variant)',
                    paddingBottom: 'env(safe-area-inset-bottom, 0px)',
                }}>
                <div className="grid grid-cols-5 px-2 pt-2.5 pb-2">
                    {navItems.map(({ id, label, icon: Icon }) => {
                        const active = currentView === id;
                        return (
                            <button
                                key={id}
                                onClick={() => handleViewChange(id)}
                                aria-current={active ? 'page' : undefined}
                                className="flex flex-col items-center justify-center gap-1 py-1 transition-all duration-200 active:scale-95"
                            >
                                <div
                                    className="flex items-center justify-center w-16 h-8 rounded-full transition-all duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)]"
                                    style={{
                                        background: active ? 'var(--md-secondary-container)' : 'transparent',
                                        color: active ? 'var(--md-on-secondary-container)' : 'var(--md-on-surface-variant)',
                                    }}
                                >
                                    <Icon size={20} strokeWidth={active ? 2.25 : 1.75} />
                                </div>
                                <span
                                    className="text-[11px] leading-none text-center transition-colors"
                                    style={{
                                        color: active ? 'var(--md-on-surface)' : 'var(--md-on-surface-variant)',
                                        fontWeight: active ? 700 : 500,
                                    }}
                                >
                                    {label}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </nav>

            <style>{`
                @keyframes fadeSlideIn {
                    from { opacity: 0; transform: translateY(6px); }
                    to   { opacity: 1; transform: translateY(0); }
                }
            `}</style>

            {/* ── Modals ── */}
            <DoseFormModal
                isOpen={isFormOpen}
                onClose={() => setIsFormOpen(false)}
                eventToEdit={editingEvent}
                onSave={handleSaveEvent}
                onDelete={handleDeleteEvent}
            />
            <LabResultModal
                isOpen={isLabModalOpen}
                onClose={() => setIsLabModalOpen(false)}
                onSave={(result) => {
                    setLabResults(prev => {
                        const exists = prev.find(r => r.id === result.id);
                        return exists ? prev.map(r => r.id === result.id ? result : r) : [...prev, result];
                    });
                }}
                onDelete={(id) => {
                    showDialog('confirm', t('lab.delete_confirm'), () => {
                        setLabResults(prev => prev.filter(r => r.id !== id));
                    });
                }}
                resultToEdit={editingLab}
            />
            <BatchDoseModal
                isOpen={isBatchOpen}
                onClose={() => setIsBatchOpen(false)}
                onSaveBatch={handleSaveBatch}
            />
        </div>
    );
};

export default MainLayout;
