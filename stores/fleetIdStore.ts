import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { zustandMMKVStorage } from "@/libs/zustandStorage";

// ============================================================================
// Fleet ID Store (optional feature, libs/fleetIdConfig.ts)
// The `state` of the sign-in in progress and the tenant it started on, used once
// on return. Persisted (MMKV) like stores/ssoStore.ts so it survives the app being
// backgrounded while the browser is open. The PKCE verifier is NOT kept here: it
// lives only in memory for the one flow that needs it.
// ============================================================================

export type FleetIdPending = { state: string; tenantId: string };

interface FleetIdState {
  pending: FleetIdPending | null;
  setPending: (pending: FleetIdPending | null) => void;
}

export const useFleetIdStore = create<FleetIdState>()(
  persist(
    (set): FleetIdState => ({
      pending: null,
      setPending: (pending) => set({ pending }),
    }),
    { name: "fleet-id-storage", storage: createJSONStorage(() => zustandMMKVStorage) },
  ),
);
