import { useEffect } from 'react';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { useAuthStore } from '../modules/auth/authStore';
import { openPrivacyRequest } from './PrivacyRequests';

export function NativeLinks() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let active = true;
    function handleUrl(value: string) {
      if (!active) return;
      let url: URL;
      try { url = new URL(value); } catch { return; }
      if (url.origin !== 'https://teacherivan.com') return;
      if (['/account-deletion', '/account-deletion/'].includes(url.pathname)) {
        openPrivacyRequest('delete_account');
      }
      if (['/reset-password', '/reset-password/'].includes(url.pathname)) {
        const resetToken = url.searchParams.get('resetToken') || url.searchParams.get('token');
        if (resetToken) useAuthStore.getState().openAuthModal('reset_password', { email: '', fullName: '', resetToken });
      }
    }
    const listener = App.addListener('appUrlOpen', ({ url }) => handleUrl(url));
    void App.getLaunchUrl().then((launch) => { if (launch) handleUrl(launch.url); }).catch(() => {});

    function handleLink(event: MouseEvent) {
      const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href]');
      if (event.defaultPrevented || !link || link.origin === location.origin || link.protocol !== 'https:') return;
      event.preventDefault();
      void Browser.open({ url: link.href }).catch(() => window.open(link.href, '_blank', 'noopener,noreferrer'));
    }
    document.addEventListener('click', handleLink);
    return () => {
      active = false;
      document.removeEventListener('click', handleLink);
      void listener.then((handle) => handle.remove()).catch(() => {});
    };
  }, []);
  return null;
}
