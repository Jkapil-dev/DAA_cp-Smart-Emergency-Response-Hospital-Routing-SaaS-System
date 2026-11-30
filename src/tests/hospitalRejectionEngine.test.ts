import { describe, it, expect } from 'vitest';
import { recommendHospital } from '../engine/hospitalEngine';
import { getInitialCityNetwork } from '../data/cityGraph';
import { INITIAL_FACILITIES } from '../data/facilities';
import { Incident } from '../types/incident';
import { evaluateSeverity } from '../engine/severityEngine';

describe('Hospital Rejection and Recommendation Engine', () => {
  const network = getInitialCityNetwork();

  const createTestIncident = (overrides?: Partial<Incident>): Incident => {
    const obs = {
      injuredCount: 1,
      consciousness: 'unconscious' as const,
      breathing: 'difficult' as const,
      bleeding: 'severe_uncontrolled' as const,
      suspectedMajorInjury: true,
      trappedInVehicle: false,
      additionalNotes: 'Severe trauma incident',
      photoUrls: [],
    };
    return {
      id: 'INC-TEST-001',
      title: 'Critical Trauma Incident',
      locationNodeId: 'N-07',
      reportedAt: new Date().toISOString(),
      stage: 'reported',
      initialObservations: obs,
      currentObservations: obs,
      severityEvaluation: evaluateSeverity(obs),
      notesHistory: [],
      ...overrides,
    };
  };

  it('initially recommends the optimal eligible hospital (St. Jude Trauma Center for critical)', () => {
    const incident = createTestIncident();
    const result = recommendHospital(INITIAL_FACILITIES, incident, network);

    expect(result.recommendedFacility).not.toBeNull();
    expect(result.recommendedFacility?.id).toBe('HOSP-TRAUMA-1');
    expect(result.requiresIntervention).toBe(false);
  });

  it('excludes previously rejected hospital via incident.rejectedHospitalIds and recommends the next best eligible hospital', () => {
    const incident = createTestIncident({
      rejectedHospitalIds: ['HOSP-TRAUMA-1'],
    });

    const result = recommendHospital(INITIAL_FACILITIES, incident, network);

    // HOSP-TRAUMA-1 was excluded, next trauma center HOSP-TRAUMA-2 should be selected (even via capacity override)
    expect(result.recommendedFacility).not.toBeNull();
    expect(result.recommendedFacility?.id).toBe('HOSP-TRAUMA-2');
    expect(result.recommendedFacility?.id).not.toBe('HOSP-TRAUMA-1');

    // Candidate list contains HOSP-TRAUMA-1 with exclusion reason
    const rejectedCandidate = result.candidates.find((c) => c.facility.id === 'HOSP-TRAUMA-1');
    expect(rejectedCandidate).toBeDefined();
    expect(rejectedCandidate?.isEligible).toBe(false);
    expect(rejectedCandidate?.exclusionReason).toContain('explicitly rejected / diverted');
  });

  it('excludes hospitals via options.excludedFacilityIds', () => {
    const incident = createTestIncident();
    const result = recommendHospital(INITIAL_FACILITIES, incident, network, {
      excludedFacilityIds: ['HOSP-TRAUMA-1'],
    });

    expect(result.recommendedFacility?.id).toBe('HOSP-TRAUMA-2');
  });

  it('combines incident.rejectedHospitalIds and options.excludedFacilityIds', () => {
    const incident = createTestIncident({
      rejectedHospitalIds: ['HOSP-TRAUMA-1'],
    });

    // If both trauma centers are excluded, no eligible facility remains for critical trauma
    const result = recommendHospital(INITIAL_FACILITIES, incident, network, {
      excludedFacilityIds: ['HOSP-TRAUMA-2'],
    });

    expect(result.recommendedFacility).toBeNull();
    expect(result.requiresIntervention).toBe(true);
    expect(result.interventionReason).toContain('rejected/diverted');
  });

  it('returns a clear intervention result when all eligible facilities are rejected', () => {
    const incident = createTestIncident({
      rejectedHospitalIds: ['HOSP-TRAUMA-1', 'HOSP-TRAUMA-2'],
    });

    const result = recommendHospital(INITIAL_FACILITIES, incident, network);

    expect(result.recommendedFacility).toBeNull();
    expect(result.requiresIntervention).toBe(true);
    expect(result.justification).toContain('NO SUITABLE FACILITY AVAILABLE');
    expect(result.interventionReason).toContain('mutual-aid');

    // All candidates preserved in evaluation list
    expect(result.candidates.length).toBe(INITIAL_FACILITIES.length);
  });

  it('does not select a rejected hospital even if it has capacity override status', () => {
    // HOSP-TRAUMA-2 is a trauma center with 0 available beds (capacity override)
    // If it is in rejectedHospitalIds, it must be ineligible and not selected
    const incident = createTestIncident({
      rejectedHospitalIds: ['HOSP-TRAUMA-2'],
    });

    const result = recommendHospital(INITIAL_FACILITIES, incident, network);
    expect(result.recommendedFacility?.id).toBe('HOSP-TRAUMA-1');

    const candidate2 = result.candidates.find((c) => c.facility.id === 'HOSP-TRAUMA-2');
    expect(candidate2?.isEligible).toBe(false);
    expect(candidate2?.hasCapacityOverride).toBe(false);
  });

  it('re-evaluates with updated facility resource counts and excludes rejected hospitals', () => {
    // Moderate incident
    const obsModerate = {
      injuredCount: 1,
      consciousness: 'conscious' as const,
      breathing: 'normal' as const,
      bleeding: 'controlled' as const,
      suspectedMajorInjury: false,
      trappedInVehicle: false,
      additionalNotes: 'Controlled bleeding',
      photoUrls: [],
    };
    const modIncident: Incident = {
      id: 'INC-MOD-001',
      title: 'Moderate Injury',
      locationNodeId: 'N-07',
      reportedAt: new Date().toISOString(),
      stage: 'reported',
      initialObservations: obsModerate,
      currentObservations: obsModerate,
      severityEvaluation: evaluateSeverity(obsModerate),
      notesHistory: [],
      rejectedHospitalIds: ['HOSP-GEN-1'], // General hospital rejected
    };

    // Trauma centers can accept moderate injuries too if general hospital rejected
    const result = recommendHospital(INITIAL_FACILITIES, modIncident, network);
    expect(result.recommendedFacility?.id).not.toBe('HOSP-GEN-1');
    expect(result.recommendedFacility?.id).toBe('HOSP-TRAUMA-1');
  });
});
