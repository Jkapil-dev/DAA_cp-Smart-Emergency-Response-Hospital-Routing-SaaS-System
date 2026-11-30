import { Ambulance } from '../types/ambulance';
import { AuditEvent } from '../types/audit';
import { CityNetwork } from '../types/graph';
import { MedicalFacility } from '../types/hospital';
import { Incident } from '../types/incident';
import { PoliceAlert } from '../types/police';

const STORAGE_KEY = 'resqroute:shared-simulation:v1';

export interface SharedSimulationState {
  version: 1;
  network: CityNetwork;
  facilities: MedicalFacility[];
  ambulances: Ambulance[];
  incidents: Incident[];
  policeAlerts: PoliceAlert[];
  auditEvents: AuditEvent[];
}

export function readSharedSimulationState(): {
  state: SharedSimulationState | null;
  error: string | null;
} {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return { state: null, error: null };

    const state = JSON.parse(stored) as SharedSimulationState;
    if (
      state.version !== 1 ||
      !Array.isArray(state.incidents) ||
      !Array.isArray(state.ambulances) ||
      !Array.isArray(state.facilities) ||
      !Array.isArray(state.policeAlerts) ||
      !Array.isArray(state.auditEvents) ||
      !Array.isArray(state.network?.nodes) ||
      !Array.isArray(state.network?.edges)
    ) {
      throw new Error('Stored shared simulation data has an unsupported shape.');
    }

    return { state, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown storage error.';
    console.error('Unable to load shared simulation data.', error);
    return {
      state: null,
      error: `Shared demo data could not be loaded: ${message}`,
    };
  }
}

export function writeSharedSimulationState(state: Omit<SharedSimulationState, 'version'>): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, ...state }));
}

export function isSharedSimulationStorageEvent(event: StorageEvent): boolean {
  return event.key === STORAGE_KEY;
}
