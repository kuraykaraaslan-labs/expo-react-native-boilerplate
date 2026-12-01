import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as Haptics from 'expo-haptics';
import { toast } from 'sonner-native';
import { FontAwesomeIcon } from '@fortawesome/react-native-fontawesome';
import { faIdBadge } from '@fortawesome/free-solid-svg-icons';
import { Button } from '@/components/ui';
import { handleApiError } from '@/libs/errorUtils';
import { type FleetIdOutcome, signInWithFleetId } from '@/libs/fleetIdSession';
import { useThemeTokens } from '@/libs/theme/ThemeContext';

/** The message each outcome shows; signed-in and cancelled say nothing. */
const OUTCOME_MESSAGE: Partial<Record<FleetIdOutcome, string>> = {
  unavailable: 'AUTH_UI.FLEET_ID_UNAVAILABLE',
  'state-mismatch': 'AUTH_UI.SSO_STATE_MISMATCH',
  'not-member': 'AUTH_UI.FLEET_ID_NOT_MEMBER',
  denied: 'AUTH_UI.FLEET_ID_DENIED',
};

/**
 * "Continue with Fleet ID" - next-boilerplate's Fleet ID login method (primary,
 * full width, id-badge icon). Optional feature: the login screen renders it only
 * when this build turned Fleet ID on and the server's status offers device sign-in.
 */
export function FleetIdButton() {
  const { t } = useTranslation();
  const tokens = useThemeTokens();
  const [busy, setBusy] = useState(false);

  async function handlePress() {
    setBusy(true);
    try {
      const outcome = await signInWithFleetId();
      if (outcome === 'signed-in') {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); // the (auth) guard routes into the app
        return;
      }
      const message = OUTCOME_MESSAGE[outcome];
      if (message) {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        toast.error(t(message));
      }
    } catch (err: unknown) {
      handleApiError(err, 'FleetIdButton.press');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      variant="primary"
      fullWidth
      loading={busy}
      disabled={busy}
      onPress={() => void handlePress()}
      iconLeft={<FontAwesomeIcon icon={faIdBadge} size={16} color={tokens['primary-fg']} />}
      accessibilityLabel={t('AUTH_UI.CONTINUE_WITH_FLEET_ID')}
      testID="auth-fleet-id"
    >
      {t('AUTH_UI.CONTINUE_WITH_FLEET_ID')}
    </Button>
  );
}
