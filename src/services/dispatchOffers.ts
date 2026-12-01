import { Ambulance } from '../types/ambulance';
import { GridSearchResult } from '../types/grid';
import { DispatchStage, Incident } from '../types/incident';
import { DemoDispatchClaims } from './demoDispatchClaims';

const ACTIVE_AMBULANCE_STATUSES: ReadonlySet<Ambulance['status']> = new Set([
  'reserved',
  'dispatched',
  'en_route_scene',
  'on_scene',
  'transporting',
]);

const OFFER_ELIGIBLE_STAGES: ReadonlySet<DispatchStage> = new Set([
  'reported',
  'ambulance_searching',
  'destination_confirmed',
]);

export function getNearestOfferGroup(
  gridResult: GridSearchResult,
  groupSize = 3
): string[] {
  if (!gridResult.selectedAmbulanceId || gridResult.selectedRingIndex === null) return [];

  return gridResult.evaluatedCandidates
    .filter(
      (candidate) =>
        candidate.isEligible &&
        candidate.ringIndex === gridResult.selectedRingIndex &&
        Number.isFinite(candidate.travelTimeMinutes)
    )
    .sort((a, b) => a.travelTimeMinutes - b.travelTimeMinutes)
    .slice(0, groupSize)
    .map((candidate) => candidate.ambulanceId);
}

/**
 * Returns the active incident currently assigned to or reserved for an ambulance.
 */
export function getAssignedIncidentForAmbulance(
  incidents: Incident[],
  ambulance?: Ambulance | null
): Incident | undefined {
  if (!ambulance) return undefined;

  const hasActiveAssignment = ACTIVE_AMBULANCE_STATUSES.has(ambulance.status);

  return incidents.find(
    (inc) =>
      inc.stage !== 'completed' &&
      (inc.id === ambulance.currentIncidentId ||
        inc.id === ambulance.reservedForIncidentId ||
        (hasActiveAssignment && inc.assignedAmbulanceId === ambulance.id))
  );
}

/**
 * Returns pending dispatch offers targeted to the given ambulance that have not been
 * claimed, assigned, withdrawn, or moved into a post-assignment/terminal stage.
 */
export function getPendingAmbulanceOffers(
  incidents: Incident[],
  ambulanceId?: string | null,
  claims: DemoDispatchClaims = {}
): Incident[] {
  if (!ambulanceId) return [];

  return incidents.filter(
    (incident) =>
      OFFER_ELIGIBLE_STAGES.has(incident.stage) &&
      !incident.assignedAmbulanceId &&
      !claims[incident.id] &&
      Boolean(incident.offeredAmbulanceIds?.includes(ambulanceId))
  );
}
