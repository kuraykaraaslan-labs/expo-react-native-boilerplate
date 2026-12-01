import { useEffect, useState } from "react";
import { isFleetIdEnabled } from "@/libs/fleetIdConfig";
import logger from "@/libs/logger";
import type { FleetIdStatus } from "@/modules/auth/fleetId.dto";
import { FleetIdClientService } from "@/modules/auth/fleetId.service.client";
import { useTenantStore } from "@/stores/tenantStore";

/**
 * The login screen's view of Fleet ID: null while the feature is off in this build
 * (no request is made), while loading, and when the status call fails - in each
 * case the screen stays exactly as it is without Fleet ID.
 */
export function useFleetIdStatus(): FleetIdStatus | null {
  const enabled = isFleetIdEnabled();
  const tenantId = useTenantStore((s) => s.activeTenantId);
  const [status, setStatus] = useState<FleetIdStatus | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setStatus(null);
    FleetIdClientService.getStatus()
      .then((next) => !cancelled && setStatus(next))
      .catch((err: unknown) => logger.warn("Fleet ID status unavailable", err instanceof Error ? err.message : "unknown"));
    return () => {
      cancelled = true;
    };
  }, [enabled, tenantId]);

  return enabled ? status : null;
}
