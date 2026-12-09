import { Capacitor } from '@capacitor/core';

export const isStoreApp = import.meta.env?.MODE === 'mobile' || Capacitor.isNativePlatform();
