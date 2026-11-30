import { describe, it, expect } from 'vitest';
import { getInitialCityNetwork } from '../data/cityGraph';
import { getInitialFacilities } from '../data/facilities';
import { getInitialAmbulances } from '../data/ambulances';
import { Incident, IncidentObservations } from '../types/incident';
import { MedicalFacility } from '../types/hospital';
import { evaluateSeverity } from '../engine/severityEngine';
import { recommendHospital, createHospitalIncomingNotice } from '../engine/hospitalEngine';
import { selectBestAmbulance } from '../engine/ambulanceEngine';
import { dijkstra } from '../algorithms/dijkstra';

describe('Hospital Rerouting and Ambulance Lifecycle Integration', () => {
  const network = getInitialCityNetwork();

  // Test simulation harness mimicking SimulationContext state logic
  function createHarness() {
    let facilities: MedicalFacility[] = getInitialFacilities();
    let incidents: Incident[] = [];
    const auditLogs: string[] = [];

    function reportIncident(obs: IncidentObservations, locationNodeId: string = 'N-07'): Incident {
      const severity = evaluateSeverity(obs);
      const inc: Incident = {
        id: `INC-TEST-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        title: 'Emergency Test Incident',
        locationNodeId,
        reportedAt: new Date().toISOString(),
        stage: 'reported',
        initialObservations: obs,
        currentObservations: obs,
        severityEvaluation: severity,
        rejectedHospitalIds: [],
        notesHistory: [],
      };

      // Step 2: Notify suitable candidate hospital
      const rec = recommendHospital(facilities, inc, network);
      if (rec.recommendedFacility) {
        inc.provisionalHospitalId = rec.recommendedFacility.id;
        const notice = createHospitalIncomingNotice(rec.recommendedFacility, inc, 12);
        facilities = facilities.map((f) => {
          if (f.id === rec.recommendedFacility!.id) {
            return {
              ...f,
              incomingRequests: [notice, ...(f.incomingRequests || [])],
            };
          }
          return f;
        });
      }
      incidents.push(inc);
      return inc;
    }

    function confirmHospitalDestination(incidentId: string, hospitalId: string, overrideConfirmed: boolean = false) {
      const inc = incidents.find((i) => i.id === incidentId);
      if (!inc) return;

      // Safeguard: Never change locked confirmed destination
      if (inc.confirmedHospitalId && inc.confirmedHospitalId !== hospitalId) {
        auditLogs.push(`Confirmation Ignored: Destination already confirmed to ${inc.confirmedHospitalId}`);
        return;
      }

      inc.stage = 'destination_confirmed';
      inc.confirmedHospitalId = hospitalId;
      inc.capacityOverrideConfirmed = overrideConfirmed;
      auditLogs.push(`Destination confirmed: ${hospitalId}`);
    }

    function hospitalRespond(
      hospitalId: string,
      incidentId: string,
      response: 'accepted' | 'divert' | 'capacity_override',
      notes?: string
    ) {
      const inc = incidents.find((i) => i.id === incidentId);
      if (!inc) return;

      // Safeguard 1: Destination already confirmed and locked
      if (inc.confirmedHospitalId) {
        if (response === 'divert') {
          auditLogs.push(`Rejection Ignored: Destination locked to ${inc.confirmedHospitalId}`);
          return;
        }
        if (inc.confirmedHospitalId === hospitalId) {
          facilities = facilities.map((f) => {
            if (f.id === hospitalId) {
              const reqs = (f.incomingRequests || []).map((r) =>
                r.incidentId === incidentId ? { ...r, status: response, notes: notes || r.notes } : r
              );
              return { ...f, incomingRequests: reqs };
            }
            return f;
          });
        }
        return;
      }

      // Safeguard 2: Stale response check
      const isCurrentProvisional = inc.provisionalHospitalId === hospitalId;
      const isAlreadyRejected = inc.rejectedHospitalIds?.includes(hospitalId);
      if (!isCurrentProvisional || isAlreadyRejected) {
        auditLogs.push(`Stale Response Ignored from ${hospitalId}`);
        return;
      }

      // Case B: Acceptance
      if (response === 'accepted' || response === 'capacity_override') {
        facilities = facilities.map((f) => {
          if (f.id === hospitalId) {
            const reqs = (f.incomingRequests || []).map((r) =>
              r.incidentId === incidentId ? { ...r, status: response, notes: notes || r.notes } : r
            );
            return { ...f, incomingRequests: reqs };
          }
          return f;
        });
        confirmHospitalDestination(incidentId, hospitalId, response === 'capacity_override');
        return;
      }

      // Case D: Hospital explicitly rejects / diverts
      if (response === 'divert') {
        const updatedRejectedIds = Array.from(
          new Set([...(inc.rejectedHospitalIds || []), hospitalId])
        );

        // 1. Update diverting hospital request status
        facilities = facilities.map((f) => {
          if (f.id === hospitalId) {
            const reqs = (f.incomingRequests || []).map((r) =>
              r.incidentId === incidentId ? { ...r, status: 'divert' as const, notes: notes || r.notes } : r
            );
            return { ...f, incomingRequests: reqs };
          }
          return f;
        });

        // 2. Incident snapshot
        const incidentSnapshot: Incident = {
          ...inc,
          rejectedHospitalIds: updatedRejectedIds,
        };

        // 3. Recalculate recommendation
        const recommendation = recommendHospital(facilities, incidentSnapshot, network, {
          excludedFacilityIds: updatedRejectedIds,
        });

        if (recommendation.recommendedFacility) {
          const nextHospital = recommendation.recommendedFacility;
          const etaMinutes = recommendation.recommendedRoute
            ? Math.round(recommendation.recommendedRoute.totalTravelTimeMinutes)
            : 10;
          const newNotice = createHospitalIncomingNotice(nextHospital, incidentSnapshot, etaMinutes);

          facilities = facilities.map((f) => {
            if (f.id === nextHospital.id) {
              const existing = f.incomingRequests || [];
              const filtered = existing.filter((r) => r.incidentId !== incidentId);
              return { ...f, incomingRequests: [newNotice, ...filtered] };
            }
            return f;
          });

          inc.provisionalHospitalId = nextHospital.id;
          inc.rejectedHospitalIds = updatedRejectedIds;
          auditLogs.push(`Rerouted from ${hospitalId} to ${nextHospital.id}`);
        } else {
          // No eligible hospital remains
          inc.provisionalHospitalId = undefined;
          inc.rejectedHospitalIds = updatedRejectedIds;
          inc.stage = 'escalated';
          auditLogs.push(`Intervention required: all hospitals rejected or ineligible`);
        }
      }
    }

    return {
      getFacilities: () => facilities,
      getIncidents: () => incidents,
      getAuditLogs: () => auditLogs,
      reportIncident,
      confirmHospitalDestination,
      hospitalRespond,
    };
  }

  const criticalObs: IncidentObservations = {
    injuredCount: 2,
    consciousness: 'unconscious',
    breathing: 'difficult',
    bleeding: 'severe_uncontrolled',
    suspectedMajorInjury: true,
    trappedInVehicle: true,
    additionalNotes: 'Severe two-car rollover',
    photoUrls: [],
  };

  it('Case 1: Initial incident generates a request for the recommended hospital', () => {
    const harness = createHarness();
    const inc = harness.reportIncident(criticalObs, 'N-07');

    expect(inc.provisionalHospitalId).toBe('HOSP-TRAUMA-1');
    const hosp1 = harness.getFacilities().find((f) => f.id === 'HOSP-TRAUMA-1');
    const req = hosp1?.incomingRequests?.find((r) => r.incidentId === inc.id);
    expect(req).toBeDefined();
    expect(req?.status).toBe('pending');
  });

  it('Case 2: Pending hospital request does not trigger rerouting', () => {
    const harness = createHarness();
    const inc = harness.reportIncident(criticalObs, 'N-07');

    // Incident remains provisional on HOSP-TRAUMA-1 while pending
    expect(inc.provisionalHospitalId).toBe('HOSP-TRAUMA-1');
    expect(inc.confirmedHospitalId).toBeUndefined();
    expect(inc.rejectedHospitalIds).toEqual([]);
  });

  it('Case 3: Hospital acceptance confirms and locks the destination', () => {
    const harness = createHarness();
    const inc = harness.reportIncident(criticalObs, 'N-07');

    harness.hospitalRespond('HOSP-TRAUMA-1', inc.id, 'accepted', 'Beds prepped');

    expect(inc.confirmedHospitalId).toBe('HOSP-TRAUMA-1');
    expect(inc.stage).toBe('destination_confirmed');

    const hosp1 = harness.getFacilities().find((f) => f.id === 'HOSP-TRAUMA-1');
    const req = hosp1?.incomingRequests?.find((r) => r.incidentId === inc.id);
    expect(req?.status).toBe('accepted');
  });

  it('Case 4 & 5: Hospital rejection triggers recalculation and next eligible hospital receives new request', () => {
    const harness = createHarness();
    const inc = harness.reportIncident(criticalObs, 'N-07');

    expect(inc.provisionalHospitalId).toBe('HOSP-TRAUMA-1');

    // Hospital 1 rejects
    harness.hospitalRespond('HOSP-TRAUMA-1', inc.id, 'divert', 'ICU at surge capacity');

    // Hospital 1 request marked divert
    const hosp1 = harness.getFacilities().find((f) => f.id === 'HOSP-TRAUMA-1');
    expect(hosp1?.incomingRequests?.find((r) => r.incidentId === inc.id)?.status).toBe('divert');

    // Next best eligible hospital selected (HOSP-TRAUMA-2)
    expect(inc.provisionalHospitalId).toBe('HOSP-TRAUMA-2');
    expect(inc.rejectedHospitalIds).toContain('HOSP-TRAUMA-1');

    // Hospital 2 received new request
    const hosp2 = harness.getFacilities().find((f) => f.id === 'HOSP-TRAUMA-2');
    const req2 = hosp2?.incomingRequests?.find((r) => r.incidentId === inc.id);
    expect(req2).toBeDefined();
    expect(req2?.status).toBe('capacity_override'); // HOSP-TRAUMA-2 has 0 standard beds, flagged capacity_override
  });

  it('Case 6: Previously rejected hospitals are excluded from subsequent selection', () => {
    const harness = createHarness();
    const inc = harness.reportIncident(criticalObs, 'N-07');

    harness.hospitalRespond('HOSP-TRAUMA-1', inc.id, 'divert');

    expect(inc.provisionalHospitalId).not.toBe('HOSP-TRAUMA-1');
    expect(inc.rejectedHospitalIds).toEqual(['HOSP-TRAUMA-1']);
  });

  it('Case 7 & 8: Repeated rejection continues to next hospital, and when none remain produces intervention result', () => {
    const harness = createHarness();
    const inc = harness.reportIncident(criticalObs, 'N-07');

    // 1st rejection: HOSP-TRAUMA-1 diverts -> reroutes to HOSP-TRAUMA-2
    harness.hospitalRespond('HOSP-TRAUMA-1', inc.id, 'divert');
    expect(inc.provisionalHospitalId).toBe('HOSP-TRAUMA-2');

    // 2nd rejection: HOSP-TRAUMA-2 diverts -> no remaining trauma center for critical triage
    harness.hospitalRespond('HOSP-TRAUMA-2', inc.id, 'divert');

    // Clear intervention required, rejected hospital not retained
    expect(inc.provisionalHospitalId).toBeUndefined();
    expect(inc.rejectedHospitalIds).toEqual(['HOSP-TRAUMA-1', 'HOSP-TRAUMA-2']);
    expect(inc.stage).toBe('escalated');
    expect(harness.getAuditLogs()).toContain('Intervention required: all hospitals rejected or ineligible');
  });

  it('Case 9: A stale response from a previously rejected hospital cannot override current assignment', () => {
    const harness = createHarness();
    const inc = harness.reportIncident(criticalObs, 'N-07');

    // Hospital 1 diverts -> Hospital 2 becomes provisional
    harness.hospitalRespond('HOSP-TRAUMA-1', inc.id, 'divert');
    expect(inc.provisionalHospitalId).toBe('HOSP-TRAUMA-2');

    // Delayed/stale acceptance packet arrives from Hospital 1
    harness.hospitalRespond('HOSP-TRAUMA-1', inc.id, 'accepted', 'Late acceptance');

    // Current provisional hospital must remain Hospital 2, NOT overridden by Hospital 1
    expect(inc.provisionalHospitalId).toBe('HOSP-TRAUMA-2');
    expect(inc.confirmedHospitalId).toBeUndefined();
    expect(harness.getAuditLogs()).toContain('Stale Response Ignored from HOSP-TRAUMA-1');
  });

  it('Case 10: A confirmed destination cannot be changed through subsequent rejection actions', () => {
    const harness = createHarness();
    const inc = harness.reportIncident(criticalObs, 'N-07');

    // Hospital 1 accepts -> confirmed
    harness.hospitalRespond('HOSP-TRAUMA-1', inc.id, 'accepted');
    expect(inc.confirmedHospitalId).toBe('HOSP-TRAUMA-1');
    expect(inc.stage).toBe('destination_confirmed');

    // Attempting subsequent divert on confirmed destination is ignored
    harness.hospitalRespond('HOSP-TRAUMA-1', inc.id, 'divert');

    expect(inc.confirmedHospitalId).toBe('HOSP-TRAUMA-1');
    expect(inc.stage).toBe('destination_confirmed');
    expect(harness.getAuditLogs()).toContain('Rejection Ignored: Destination locked to HOSP-TRAUMA-1');
  });

  it('Verifies complete end-to-end ambulance workflow with hospital confirmation', () => {
    const ambulances = getInitialAmbulances();
    const facilities = getInitialFacilities();

    // 1. Incident Report
    const obs: IncidentObservations = {
      injuredCount: 1,
      consciousness: 'conscious',
      breathing: 'normal',
      bleeding: 'controlled',
      suspectedMajorInjury: false,
      trappedInVehicle: false,
      additionalNotes: 'Laceration injury',
      photoUrls: [],
    };
    const inc: Incident = {
      id: 'INC-WORKFLOW-1',
      title: 'Laceration Call',
      locationNodeId: 'N-08',
      reportedAt: new Date().toISOString(),
      stage: 'reported',
      initialObservations: obs,
      currentObservations: obs,
      severityEvaluation: evaluateSeverity(obs),
      notesHistory: [],
    };

    // 2. Ambulance Offer & Discovery
    const ambResult = selectBestAmbulance(ambulances, inc, network);
    expect(ambResult).not.toBeNull();
    const assignedAmbulance = ambResult!.recommendedAmbulance;

    // 3. Ambulance Acceptance & En Route Scene
    inc.assignedAmbulanceId = assignedAmbulance.id;
    inc.stage = 'en_route_scene';
    assignedAmbulance.status = 'dispatched';
    assignedAmbulance.currentIncidentId = inc.id;

    // 4. Scene Arrival
    inc.stage = 'scene_arrived';
    assignedAmbulance.status = 'on_scene';

    // 5. Patient Assessment
    inc.stage = 'assessment_updated';
    inc.currentObservations = {
      ...obs,
      additionalNotes: 'Assessed: stable vitals, wound dressed.',
    };

    // 6. Hospital Recommendation & Confirmation
    const hospRec = recommendHospital(facilities, inc, network);
    expect(hospRec.recommendedFacility).not.toBeNull();
    const targetHosp = hospRec.recommendedFacility!;

    inc.confirmedHospitalId = targetHosp.id;
    inc.stage = 'destination_confirmed';

    // 7. Patient Transport (requires confirmed destination)
    expect(inc.confirmedHospitalId).toBeDefined();
    const routeToHospital = dijkstra(network, inc.locationNodeId, targetHosp.nodeId, 'travelTime');
    expect(routeToHospital.found).toBe(true);
    assignedAmbulance.status = 'transporting';
    inc.stage = 'en_route_hospital';

    // 8. Hospital Arrival
    inc.stage = 'hospital_arrived';

    // 9. Ambulance Available & Incident Completed
    assignedAmbulance.status = 'available';
    assignedAmbulance.currentIncidentId = undefined;
    inc.stage = 'completed';

    expect(inc.stage).toBe('completed');
    expect(assignedAmbulance.status).toBe('available');
    expect(assignedAmbulance.currentIncidentId).toBeUndefined();
  });
});
