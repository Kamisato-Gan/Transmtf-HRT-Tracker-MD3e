import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useCloudSync } from '../contexts/CloudSyncContext';
import { useSecurityPassword } from '../contexts/SecurityPasswordContext';
import { useTranslation } from '../contexts/LanguageContext';
import { useDialog } from '../contexts/DialogContext';
import {
  User,
  Key,
  LogIn,
  UserPlus,
} from 'lucide-react';
import apiClient from '../api/client';

const Account: React.FC = () => {
  const { user, logout, isAuthenticated } = useAuth();
  const { isSyncing, lastSyncTime, syncError } = useCloudSync();
  const { hasSecurityPassword } = useSecurityPassword();
  const { t, lang } = useTranslation();
  const { showDialog } = useDialog();
  const navigate = useNavigate();
  const isZh = lang === 'zh' || lang === 'zh-TW';

  const [avatarAvailable, setAvatarAvailable] = useState(true);
  const [deviceCount, setDeviceCount] = useState<number | null>(null);
  const [oidcBound, setOidcBound] = useState<boolean | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated) {
      setDeviceCount(null);
      setOidcBound(null);
      setUserEmail(null);
      return;
    }
    let active = true;
    apiClient.getSessions().then(res => {
      if (active && res.success && res.data && Array.isArray(res.data.sessions)) {
        setDeviceCount(res.data.sessions.length);
      }
    }).catch(() => {});
    apiClient.getOIDCBindStatus().then(res => {
      if (active && res.success && res.data) {
        setOidcBound(!!res.data.bound);
        if ((res.data as any).email) setUserEmail((res.data as any).email);
      }
    }).catch(() => {});
    apiClient.getMe().then(res => {
      if (active && res.success && res.data && (res.data as any).email) {
        setUserEmail((res.data as any).email);
      }
    }).catch(() => {});
    return () => { active = false; };
  }, [isAuthenticated]);

  const formatSyncTimestamp = (d: Date): string => {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  };

  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  const managementItemClass = 'flex items-center gap-3 px-4 py-4 transition';
  const managementLinkClass = `${managementItemClass} hover:bg-[var(--bg-card-hover)]`;

  const handleLogout = async () => {
    const choice = await showDialog(
      'confirm',
      t('account.logoutConfirm') || 'Do you want to keep your local data?',
      {
        confirmText: t('account.keepData') || 'Keep Local Data',
        cancelText: t('account.clearData') || 'Clear All Data',
        thirdOption: t('common.cancel') || 'Cancel',
        // Esc / dismissal must never trigger the destructive clear-data branch.
        dismissValue: 'third',
        initialFocus: 'last',
      },
    );

    if (choice === 'third') {
      return;
    }

    const clearData = choice === 'cancel';
    await logout(clearData);
  };

  const handleAvatarClick = () => {
    if (!isAuthenticated) return;
    showDialog('alert', t('account.avatarSetHint') || 'To set or change your avatar, visit transmtf.com/profile and sign in again.');
  };

  const handleChangePassword = async () => {
    setPasswordError('');

    if (!oldPassword || !newPassword || !confirmPassword) {
      setPasswordError(t('account.passwordRequired') || 'All fields are required');
      return;
    }

    if (newPassword.length < 8) {
      setPasswordError(t('account.passwordTooShort') || 'New password must be at least 8 characters');
      return;
    }

    if (!/[a-zA-Z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      setPasswordError(t('account.passwordComplexity') || 'Password must contain at least one letter and one number');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError(t('account.passwordMismatch') || 'Passwords do not match');
      return;
    }

    if (oldPassword === newPassword) {
      setPasswordError(t('account.passwordSame') || 'New password cannot be the same as old password');
      return;
    }

    setChangingPassword(true);
    const response = await apiClient.changePassword({
      old_password: oldPassword,
      new_password: newPassword,
    });
    setChangingPassword(false);

    if (response.success && response.data) {
      showDialog(
        'alert',
        `${t('account.passwordChanged') || 'Password changed successfully'}\n${t('account.otherSessionsLoggedOut') || 'Other sessions logged out'}: ${response.data.other_sessions_logged_out}`,
      );
      setShowPasswordModal(false);
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } else {
      setPasswordError(response.error || 'Failed to change password');
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-full px-4 py-5">
        <div className="mx-auto w-full max-w-2xl space-y-4">
          <h1 className="text-2xl font-bold tracking-tight px-0.5" style={{ color: 'var(--md-on-surface)' }}>
            {isZh ? '账号与云同步' : (t('account.title') || 'Account & Cloud Sync')}
          </h1>

          {/* Logged-out Hero Card */}
          <div
            className="rounded-[28px] p-5 flex items-center gap-4"
            style={{
              background: 'var(--md-primary-container)',
              color: 'var(--md-on-primary-container)',
            }}
          >
            <div
              className="flex h-14 w-14 items-center justify-center rounded-full shrink-0"
              style={{ background: 'var(--md-primary)', color: 'var(--md-on-primary)' }}
            >
              <User size={26} />
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-lg font-bold truncate">
                {isZh ? '未登录账号' : 'Not Signed In'}
              </h2>
              <p className="text-xs opacity-85 mt-0.5 leading-snug">
                {t('auth.loginPrompt') || '登录后可开启端到端加密云端同步与多设备管理'}
              </p>
            </div>
          </div>

          {/* Local Sync Status Card */}
          <div className="rounded-[24px] p-4 space-y-2.5" style={{ background: 'var(--md-surface-container-low)' }}>
            <h3 className="text-[15px] font-bold" style={{ color: 'var(--md-on-surface)' }}>
              {isZh ? '云端同步' : (t('account.cloudSync') || 'Cloud Sync')}
            </h3>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span style={{ color: 'var(--md-on-surface-variant)' }}>{isZh ? '状态:' : 'Status:'}</span>
                <span className="font-bold" style={{ color: 'var(--md-on-surface)' }}>
                  {isZh ? '仅本地存储' : 'Local Only'}
                </span>
              </div>
              <p className="text-xs leading-relaxed pt-1" style={{ color: 'var(--md-on-surface-variant)' }}>
                {isZh
                  ? '当前所有用药与化验记录均安全保存在当前浏览器的本地存储中。'
                  : 'All dosage and lab records are currently stored locally in your browser.'}
              </p>
            </div>
          </div>

          {/* Sign In / Register Actions */}
          <div className="rounded-[24px] p-3.5 grid grid-cols-2 gap-2.5" style={{ background: 'var(--md-surface-container-low)' }}>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="h-11 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 transition active:scale-95"
              style={{ background: 'var(--md-primary)', color: 'var(--md-on-primary)' }}
            >
              <LogIn size={15} />
              <span>{t('auth.login') || '登录'}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/register')}
              className="h-11 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 transition active:scale-95"
              style={{ background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }}
            >
              <UserPlus size={15} />
              <span>{t('auth.register') || '注册'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-full px-4 py-5">
      <div className="mx-auto w-full max-w-2xl space-y-4">
        <h1 className="text-2xl font-bold tracking-tight px-0.5" style={{ color: 'var(--md-on-surface)' }}>
          {isZh ? '账号与云同步' : (t('account.title') || 'Account & Cloud Sync')}
        </h1>

        {/* Profile Hero Card (MD3 Primary Container) */}
        <div
          className="rounded-[28px] p-5"
          style={{
            background: 'var(--md-primary-container)',
            color: 'var(--md-on-primary-container)',
          }}
        >
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={handleAvatarClick}
              className="relative shrink-0"
              aria-label={t('account.avatarManage') || 'Avatar'}
            >
              <div
                className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-full"
                style={{ background: 'var(--md-primary)', color: 'var(--md-on-primary)' }}
              >
                {user?.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt="Avatar"
                    className="h-full w-full object-cover"
                    onError={() => {/* silently fallback */}}
                  />
                ) : user?.username ? (
                  <>
                    <img
                      src={`${apiClient.getAvatarUrl(user.username)}`}
                      alt="Avatar"
                      className={`h-full w-full object-cover ${avatarAvailable ? '' : 'hidden'}`}
                      onLoad={() => setAvatarAvailable(true)}
                      onError={() => setAvatarAvailable(false)}
                    />
                    <User size={26} className={avatarAvailable ? 'hidden' : ''} />
                  </>
                ) : (
                  <User size={26} />
                )}
              </div>
            </button>
            <div className="flex-1 min-w-0">
              <h2 className="text-lg font-bold truncate">{user?.displayName || user?.username}</h2>
              {(userEmail || user?.username) && (
                <p className="text-xs opacity-90 truncate underline underline-offset-2">
                  {userEmail || `@${user?.username}`}
                </p>
              )}
              <p className="text-xs opacity-80 mt-0.5">
                {isZh ? 'Transmtf HRT Tracker 用户' : (t('account.member') || 'Transmtf HRT Tracker User')}
              </p>
            </div>
          </div>
        </div>

        {/* Cloud Sync Card */}
        <div className="rounded-[24px] p-4 space-y-2.5" style={{ background: 'var(--md-surface-container-low)' }}>
          <h3 className="text-[16px] font-bold" style={{ color: 'var(--md-on-surface)' }}>
            {isZh ? '云端同步' : (t('account.cloudSync') || 'Cloud Sync')}
          </h3>

          <div className="space-y-2 text-[13px]">
            <div className="flex items-center justify-between">
              <span style={{ color: 'var(--md-on-surface)' }}>{isZh ? '状态:' : `${t('account.status') || 'Status'}:`}</span>
              <span className="font-medium" style={{ color: isSyncing ? 'var(--md-primary)' : 'var(--md-on-surface)' }}>
                {isSyncing ? (t('account.syncing') || '同步中...') : (t('account.synced') || '已同步')}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span style={{ color: 'var(--md-on-surface)' }}>{isZh ? '上次同步:' : `${t('account.lastSync') || 'Last Sync'}:`}</span>
              <span className="font-mono font-medium" style={{ color: 'var(--md-on-surface)' }}>
                {lastSyncTime ? formatSyncTimestamp(new Date(lastSyncTime)) : '--'}
              </span>
            </div>
            {syncError && (
              <div className="mt-1 text-xs" style={{ color: 'var(--md-error)' }}>{syncError}</div>
            )}
          </div>
        </div>

        {/* Account Management Card */}
        <div className="rounded-[24px] p-3 space-y-2" style={{ background: 'var(--md-surface-container-low)' }}>
          <Link
            to="/account/security"
            className="flex items-center justify-between gap-3 px-4 py-3.5 rounded-[18px] transition active:scale-[0.985]"
            style={{ background: 'var(--md-surface-container-lowest)' }}
          >
            <span className="text-sm font-medium" style={{ color: 'var(--md-on-surface)' }}>
              {isZh ? '安全密码 (PIN) 保护' : (t('account.securityPassword') || 'Security PIN')}
            </span>
            <span className="text-[13px] font-bold shrink-0" style={{ color: 'var(--md-primary)' }}>
              {hasSecurityPassword ? (isZh ? '已启用' : 'Enabled') : (isZh ? '去设置' : 'Set up')} ›
            </span>
          </Link>

          <Link
            to="/account/devices"
            className="flex items-center justify-between gap-3 px-4 py-3.5 rounded-[18px] transition active:scale-[0.985]"
            style={{ background: 'var(--md-surface-container-lowest)' }}
          >
            <span className="text-sm font-medium" style={{ color: 'var(--md-on-surface)' }}>
              {isZh ? '设备管理' : (t('account.devices') || 'Devices')}
            </span>
            <span className="text-[13px] font-bold shrink-0" style={{ color: 'var(--md-primary)' }}>
              {deviceCount !== null ? (isZh ? `${deviceCount} 台设备` : `${deviceCount} devices`) : (isZh ? '管理' : 'Manage')} ›
            </span>
          </Link>

          <Link
            to="/account/oidc"
            className="flex items-center justify-between gap-3 px-4 py-3.5 rounded-[18px] transition active:scale-[0.985]"
            style={{ background: 'var(--md-surface-container-lowest)' }}
          >
            <span className="text-sm font-medium" style={{ color: 'var(--md-on-surface)' }}>
              {isZh ? 'Transmtf 登录' : (t('account.oidc') || 'Transmtf Login')}
            </span>
            <span className="text-[13px] font-bold shrink-0" style={{ color: 'var(--md-primary)' }}>
              {oidcBound === false ? (isZh ? '去绑定' : 'Bind') : (isZh ? '已登录' : 'Connected')} ›
            </span>
          </Link>

          <button
            type="button"
            onClick={() => setShowPasswordModal(true)}
            className="flex w-full items-center justify-between gap-3 px-4 py-3.5 rounded-[18px] text-left transition active:scale-[0.985]"
            style={{ background: 'var(--md-surface-container-lowest)' }}
          >
            <span className="text-sm font-medium" style={{ color: 'var(--md-on-surface)' }}>
              {isZh ? '修改密码' : (t('account.changePassword') || 'Change Password')}
            </span>
            <span className="text-[13px] font-bold shrink-0" style={{ color: 'var(--md-primary)' }}>
              {isZh ? '修改' : 'Edit'} ›
            </span>
          </button>
        </div>

        {/* Logout Pill Button (Error Container matching mockup) */}
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-2 rounded-full h-11 text-sm font-bold transition active:scale-[0.98]"
          style={{
            background: 'var(--md-error-container)',
            color: 'var(--md-on-error-container)',
          }}
        >
          <span>{isZh ? '退出当前账号' : (t('account.logout') || 'Logout')}</span>
        </button>
      </div>

      {showPasswordModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl p-6 shadow-xl" style={{ background: 'var(--bg-card)' }}>
            <h3 className="mb-4 flex items-center gap-2 text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
              <Key size={24} className="text-pink-500" />
              {t('account.changePassword') || 'Change Password'}
            </h3>

            <div className="space-y-4">
              <div>
                <label className="mb-2 block text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                  {t('account.oldPassword') || 'Old Password'}
                </label>
                <input
                  type="password"
                  value={oldPassword}
                  onChange={(event) => setOldPassword(event.target.value)}
                  className="w-full rounded-xl border px-4 py-3 focus:outline-none focus:ring-2 focus:ring-pink-500"
                  style={{ borderColor: 'var(--border-primary)', background: 'var(--bg-card-hover)', color: 'var(--text-primary)' }}
                  placeholder={t('account.oldPasswordPlaceholder') || 'Enter old password'}
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                  {t('account.newPassword') || 'New Password'}
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  className="w-full rounded-xl border px-4 py-3 focus:outline-none focus:ring-2 focus:ring-pink-500"
                  style={{ borderColor: 'var(--border-primary)', background: 'var(--bg-card-hover)', color: 'var(--text-primary)' }}
                  placeholder={t('account.newPasswordPlaceholder') || 'Enter new password (8+ chars)'}
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                  {t('account.confirmPassword') || 'Confirm Password'}
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  className="w-full rounded-xl border px-4 py-3 focus:outline-none focus:ring-2 focus:ring-pink-500"
                  style={{ borderColor: 'var(--border-primary)', background: 'var(--bg-card-hover)', color: 'var(--text-primary)' }}
                  placeholder={t('account.confirmPasswordPlaceholder') || 'Confirm new password'}
                />
              </div>

              {passwordError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
                  {passwordError}
                </div>
              )}

              <div className="space-y-1 text-xs" style={{ color: 'var(--text-tertiary)' }}>
                <p>- {t('account.passwordRequirement1') || 'At least 8 characters'}</p>
                <p>- {t('account.passwordRequirement2') || 'Contains at least one letter and one number'}</p>
                <p>- {t('account.passwordWarning') || 'All other devices will be logged out'}</p>
              </div>
            </div>

            <div className="mt-6 flex gap-3">
              <button
                onClick={() => {
                  setShowPasswordModal(false);
                  setOldPassword('');
                  setNewPassword('');
                  setConfirmPassword('');
                  setPasswordError('');
                }}
                disabled={changingPassword}
                className="flex-1 rounded-xl border px-4 py-3 font-medium transition disabled:cursor-not-allowed disabled:opacity-50"
                style={{ borderColor: 'var(--border-primary)', color: 'var(--text-secondary)', background: 'var(--bg-card-hover)' }}
              >
                {t('btn.cancel') || 'Cancel'}
              </button>
              <button
                onClick={handleChangePassword}
                disabled={changingPassword}
                className="flex-1 rounded-xl bg-pink-600 px-4 py-3 font-medium text-white transition hover:bg-pink-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {changingPassword ? (t('account.changing') || 'Changing...') : (t('btn.confirm') || 'Confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Account;