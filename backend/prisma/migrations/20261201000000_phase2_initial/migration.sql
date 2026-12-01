CREATE TYPE "UserRole" AS ENUM ('REPORTER', 'DRIVER', 'HOSPITAL_COORDINATOR', 'DISPATCHER', 'ADMIN');
CREATE TYPE "AmbulanceType" AS ENUM ('ALS', 'BLS');
CREATE TYPE "AmbulanceStatus" AS ENUM ('AVAILABLE', 'RESERVED', 'DISPATCHED', 'EN_ROUTE_SCENE', 'ON_SCENE', 'TRANSPORTING', 'COMPLETED', 'MAINTENANCE');
CREATE TYPE "FacilityType" AS ENUM ('CLINIC', 'GENERAL_HOSPITAL', 'TRAUMA_CENTER');
CREATE TYPE "EmergencyStatus" AS ENUM ('OPEN', 'DIVERT', 'FULL');
CREATE TYPE "IncidentSeverity" AS ENUM ('CRITICAL', 'SEVERE', 'MODERATE', 'MINOR');
CREATE TYPE "IncidentStage" AS ENUM ('REPORTED', 'AMBULANCE_SEARCHING', 'AMBULANCE_ASSIGNED', 'EN_ROUTE_SCENE', 'SCENE_ARRIVED', 'ASSESSMENT_UPDATED', 'DESTINATION_CONFIRMED', 'EN_ROUTE_HOSPITAL', 'HOSPITAL_ARRIVED', 'COMPLETED', 'ESCALATED');
CREATE TYPE "ConsciousnessStatus" AS ENUM ('CONSCIOUS', 'SEMI_CONSCIOUS', 'UNCONSCIOUS', 'UNKNOWN');
CREATE TYPE "BreathingStatus" AS ENUM ('NORMAL', 'DIFFICULT', 'ABSENT', 'UNKNOWN');
CREATE TYPE "BleedingStatus" AS ENUM ('NONE', 'CONTROLLED', 'SEVERE_UNCONTROLLED', 'UNKNOWN');
CREATE TYPE "DispatchStatus" AS ENUM ('OFFERED', 'RESERVED', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'CANCELLED', 'COMPLETED');
CREATE TYPE "HospitalRequestStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DIVERT', 'CAPACITY_OVERRIDE');

CREATE TABLE "users" (
  "id" TEXT NOT NULL,
  "fullName" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "phone" TEXT,
  "role" "UserRole" NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
CREATE INDEX "users_role_isActive_idx" ON "users"("role", "isActive");
CREATE INDEX "users_createdAt_idx" ON "users"("createdAt");

CREATE TABLE "hospitals" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "address" TEXT NOT NULL,
  "latitude" DECIMAL(10,7) NOT NULL,
  "longitude" DECIMAL(10,7) NOT NULL,
  "facilityType" "FacilityType" NOT NULL,
  "totalBeds" INTEGER NOT NULL,
  "availableBeds" INTEGER NOT NULL,
  "totalIcuBeds" INTEGER NOT NULL,
  "availableIcuBeds" INTEGER NOT NULL,
  "bloodUnitsO" INTEGER NOT NULL,
  "ventilatorsAvailable" INTEGER NOT NULL,
  "traumaTeamsAvailable" INTEGER NOT NULL,
  "traumaTeamReady" BOOLEAN NOT NULL DEFAULT false,
  "emergencyStatus" "EmergencyStatus" NOT NULL DEFAULT 'OPEN',
  "capabilities" TEXT[] NOT NULL,
  "contactPhone" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "hospitals_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "hospitals_available_beds_check" CHECK ("availableBeds" >= 0 AND "availableBeds" <= "totalBeds"),
  CONSTRAINT "hospitals_available_icu_check" CHECK ("availableIcuBeds" >= 0 AND "availableIcuBeds" <= "totalIcuBeds")
);
CREATE INDEX "hospitals_facilityType_emergencyStatus_idx" ON "hospitals"("facilityType", "emergencyStatus");
CREATE INDEX "hospitals_latitude_longitude_idx" ON "hospitals"("latitude", "longitude");

CREATE TABLE "ambulances" (
  "id" TEXT NOT NULL,
  "vehicleNumber" TEXT NOT NULL,
  "callSign" TEXT NOT NULL,
  "ambulanceType" "AmbulanceType" NOT NULL,
  "currentLatitude" DECIMAL(10,7),
  "currentLongitude" DECIMAL(10,7),
  "currentNodeId" TEXT,
  "status" "AmbulanceStatus" NOT NULL DEFAULT 'AVAILABLE',
  "assignedDriverId" TEXT,
  "capabilities" TEXT[] NOT NULL,
  "equipment" TEXT[] NOT NULL,
  "lastLocationUpdate" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ambulances_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ambulances_assignedDriverId_fkey" FOREIGN KEY ("assignedDriverId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ambulances_vehicleNumber_key" ON "ambulances"("vehicleNumber");
CREATE UNIQUE INDEX "ambulances_callSign_key" ON "ambulances"("callSign");
CREATE UNIQUE INDEX "ambulances_assignedDriverId_key" ON "ambulances"("assignedDriverId");
CREATE INDEX "ambulances_status_ambulanceType_idx" ON "ambulances"("status", "ambulanceType");
CREATE INDEX "ambulances_currentLatitude_currentLongitude_idx" ON "ambulances"("currentLatitude", "currentLongitude");

CREATE TABLE "hospital_coordinators" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "hospitalId" TEXT NOT NULL,
  CONSTRAINT "hospital_coordinators_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "hospital_coordinators_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "hospital_coordinators_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "hospitals"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "hospital_coordinators_userId_key" ON "hospital_coordinators"("userId");
CREATE UNIQUE INDEX "hospital_coordinators_hospitalId_userId_key" ON "hospital_coordinators"("hospitalId", "userId");
CREATE INDEX "hospital_coordinators_hospitalId_idx" ON "hospital_coordinators"("hospitalId");

CREATE TABLE "incidents" (
  "id" TEXT NOT NULL,
  "reporterId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "latitude" DECIMAL(10,7) NOT NULL,
  "longitude" DECIMAL(10,7) NOT NULL,
  "address" TEXT,
  "severity" "IncidentSeverity" NOT NULL,
  "incidentStage" "IncidentStage" NOT NULL DEFAULT 'REPORTED',
  "injuredCount" INTEGER NOT NULL DEFAULT 1,
  "consciousness" "ConsciousnessStatus" NOT NULL DEFAULT 'UNKNOWN',
  "breathing" "BreathingStatus" NOT NULL DEFAULT 'UNKNOWN',
  "bleeding" "BleedingStatus" NOT NULL DEFAULT 'UNKNOWN',
  "suspectedMajorInjury" BOOLEAN,
  "trappedInVehicle" BOOLEAN,
  "manualReviewRequired" BOOLEAN NOT NULL DEFAULT false,
  "assignedAmbulanceId" TEXT,
  "provisionalHospitalId" TEXT,
  "confirmedHospitalId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "incidents_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "incidents_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "incidents_assignedAmbulanceId_fkey" FOREIGN KEY ("assignedAmbulanceId") REFERENCES "ambulances"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "incidents_provisionalHospitalId_fkey" FOREIGN KEY ("provisionalHospitalId") REFERENCES "hospitals"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "incidents_confirmedHospitalId_fkey" FOREIGN KEY ("confirmedHospitalId") REFERENCES "hospitals"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "incidents_injured_count_check" CHECK ("injuredCount" > 0)
);
CREATE UNIQUE INDEX "incidents_assignedAmbulanceId_key" ON "incidents"("assignedAmbulanceId");
CREATE INDEX "incidents_incidentStage_severity_idx" ON "incidents"("incidentStage", "severity");
CREATE INDEX "incidents_reporterId_createdAt_idx" ON "incidents"("reporterId", "createdAt");
CREATE INDEX "incidents_latitude_longitude_idx" ON "incidents"("latitude", "longitude");

CREATE TABLE "dispatches" (
  "id" TEXT NOT NULL,
  "incidentId" TEXT NOT NULL,
  "ambulanceId" TEXT NOT NULL,
  "driverId" TEXT NOT NULL,
  "status" "DispatchStatus" NOT NULL DEFAULT 'OFFERED',
  "offeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "acceptedAt" TIMESTAMP(3),
  "declinedAt" TIMESTAMP(3),
  "declineReason" TEXT,
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "dispatches_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "dispatches_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "dispatches_ambulanceId_fkey" FOREIGN KEY ("ambulanceId") REFERENCES "ambulances"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "dispatches_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "dispatches_incidentId_ambulanceId_key" ON "dispatches"("incidentId", "ambulanceId");
CREATE INDEX "dispatches_incidentId_status_idx" ON "dispatches"("incidentId", "status");
CREATE INDEX "dispatches_driverId_status_idx" ON "dispatches"("driverId", "status");
CREATE INDEX "dispatches_ambulanceId_status_idx" ON "dispatches"("ambulanceId", "status");

CREATE TABLE "hospital_incoming_requests" (
  "id" TEXT NOT NULL,
  "hospitalId" TEXT NOT NULL,
  "incidentId" TEXT NOT NULL,
  "status" "HospitalRequestStatus" NOT NULL DEFAULT 'PENDING',
  "estimatedArrivalMinutes" INTEGER,
  "resourceRequirements" JSONB NOT NULL,
  "responseNotes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "hospital_incoming_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "hospital_incoming_requests_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "hospitals"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "hospital_incoming_requests_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "hospital_incoming_requests_hospitalId_incidentId_key" ON "hospital_incoming_requests"("hospitalId", "incidentId");
CREATE INDEX "hospital_incoming_requests_hospitalId_status_idx" ON "hospital_incoming_requests"("hospitalId", "status");
CREATE INDEX "hospital_incoming_requests_incidentId_status_idx" ON "hospital_incoming_requests"("incidentId", "status");

CREATE TABLE "ambulance_location_history" (
  "id" TEXT NOT NULL,
  "ambulanceId" TEXT NOT NULL,
  "latitude" DECIMAL(10,7) NOT NULL,
  "longitude" DECIMAL(10,7) NOT NULL,
  "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ambulance_location_history_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ambulance_location_history_ambulanceId_fkey" FOREIGN KEY ("ambulanceId") REFERENCES "ambulances"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ambulance_location_history_ambulanceId_recordedAt_idx" ON "ambulance_location_history"("ambulanceId", "recordedAt");

CREATE TABLE "road_closures" (
  "id" TEXT NOT NULL,
  "roadSegmentId" TEXT NOT NULL,
  "reason" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "road_closures_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "road_closures_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "road_closures_roadSegmentId_isActive_idx" ON "road_closures"("roadSegmentId", "isActive");
CREATE INDEX "road_closures_createdById_createdAt_idx" ON "road_closures"("createdById", "createdAt");

CREATE TABLE "audit_logs" (
  "id" TEXT NOT NULL,
  "userId" TEXT,
  "incidentId" TEXT,
  "action" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "audit_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "audit_logs_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "incidents"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "audit_logs_category_createdAt_idx" ON "audit_logs"("category", "createdAt");
CREATE INDEX "audit_logs_incidentId_createdAt_idx" ON "audit_logs"("incidentId", "createdAt");
CREATE INDEX "audit_logs_userId_createdAt_idx" ON "audit_logs"("userId", "createdAt");
