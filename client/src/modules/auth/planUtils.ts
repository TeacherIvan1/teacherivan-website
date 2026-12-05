import type { UserProfile } from './types';

/**
 * Returns true if the authenticated user holds an active paid plan
 * (essential, pro, executive, or any non-free paid tier) or admin access.
 */
export function isPaidUserPlan(
  user: Pick<UserProfile, 'plan' | 'role'> | null | undefined
): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  const normalizedPlan = (user.plan || 'free').trim().toLowerCase();
  return normalizedPlan !== '' && normalizedPlan !== 'free';
}

/**
 * Returns a localized confirmation label describing the user's active paid tier.
 */
export function getActivePlanDisplayLabel(
  user: Pick<UserProfile, 'plan' | 'role'> | null | undefined,
  isEs: boolean
): string {
  if (!user) {
    return isEs ? 'Cuenta Gratuita' : 'Free Account';
  }
  if (user.role === 'admin') {
    return isEs ? 'Admin • Acceso Total' : 'Admin • Full Access';
  }
  const normalizedPlan = (user.plan || 'free').trim().toLowerCase();
  switch (normalizedPlan) {
    case 'executive':
      return isEs ? 'Plan Executive Activo (5 clases/sem)' : 'Active Executive Plan (5 classes/wk)';
    case 'pro':
      return isEs ? 'Plan Pro Activo (3 clases/sem)' : 'Active Pro Plan (3 classes/wk)';
    case 'essential':
      return isEs ? 'Plan Essential Activo (24/7 Autónomo)' : 'Active Essential Plan (24/7 Autonomous)';
    case 'free':
    case '':
      return isEs ? 'Cuenta Gratuita' : 'Free Account';
    default:
      return isEs ? 'Plan Activo' : 'Active Plan';
  }
}
