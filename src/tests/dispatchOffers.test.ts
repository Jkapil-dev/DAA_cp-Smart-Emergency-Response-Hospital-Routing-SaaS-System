import { describe, expect, it } from 'vitest';
import { GridSearchResult } from '../types/grid';
import { getNearestOfferGroup } from '../services/dispatchOffers';

const gridResult: GridSearchResult = {
  incidentNodeId: 'N-01',
  incidentCellId: 'CELL-0-0',
  incidentCell: { col: 0, row: 0 },
  searchedRings: [],
  allSearchedCellIds: [],
  evaluatedCandidates: [
    {
      ambulanceId: 'AMB-FAR',
      callSign: 'Far unit',
      type: 'ALS',
      status: 'available',
      cellId: 'CELL-0-0',
      ringIndex: 1,
      travelTimeMinutes: 9,
      distanceKm: 5,
      isEligible: true,
      reason: '',
    },
    {
      ambulanceId: 'AMB-NEAR',
      callSign: 'Near unit',
      type: 'ALS',
      status: 'available',
      cellId: 'CELL-0-0',
      ringIndex: 1,
      travelTimeMinutes: 2,
      distanceKm: 1,
      isEligible: true,
      reason: '',
    },
    {
      ambulanceId: 'AMB-INELIGIBLE',
      callSign: 'Ineligible unit',
      type: 'BLS',
      status: 'available',
      cellId: 'CELL-0-0',
      ringIndex: 1,
      travelTimeMinutes: 1,
      distanceKm: 0.5,
      isEligible: false,
      reason: '',
    },
    {
      ambulanceId: 'AMB-NEXT-RING',
      callSign: 'Next ring unit',
      type: 'ALS',
      status: 'available',
      cellId: 'CELL-1-0',
      ringIndex: 2,
      travelTimeMinutes: 1,
      distanceKm: 0.5,
      isEligible: true,
      reason: '',
    },
  ],
  selectedAmbulanceId: 'AMB-NEAR',
  selectedRingIndex: 1,
  selectionReason: '',
  escalated: false,
  timestamp: '',
};

describe('getNearestOfferGroup', () => {
  it('offers only eligible drivers in the selected ring, ranked by route time and capped at the group size', () => {
    expect(getNearestOfferGroup(gridResult, 1)).toEqual(['AMB-NEAR']);
    expect(getNearestOfferGroup(gridResult)).toEqual(['AMB-NEAR', 'AMB-FAR']);
  });
});
