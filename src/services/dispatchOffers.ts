import { GridSearchResult } from '../types/grid';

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
