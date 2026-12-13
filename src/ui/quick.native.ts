// Quick actions: holding MOOP's icon on the home screen offers "Read the band", "Sleep" and "Trends". The browser has quick.ts
// with the same export.
import * as QuickActions from 'expo-quick-actions';
import { useQuickActionRouting } from 'expo-quick-actions/router';
import { useEffect } from 'react';

import { refreshBand } from '../state/store.ts';
import { t } from './i18n.ts';

/** Sets the actions in the app's language and opens what was chosen; "Read the band" opens Today and reads. */
export function useQuickActions() {
  useEffect(() => {
    void QuickActions.setItems([
      { id: 'read', title: t('Read the band'), icon: 'refresh', params: { href: '/' } },
      { id: 'sleep', title: t('Sleep'), icon: 'sleep', params: { href: '/sleep' } },
      { id: 'trends', title: t('Trends'), icon: 'trends', params: { href: '/trends' } },
    ]).catch(() => {});
  }, []);
  useQuickActionRouting((action) => {
    if (action.id === 'read') void refreshBand();
    return false;
  });
}
