import bcrypt from 'bcryptjs';
import { PrismaClient, UserRole } from '@prisma/client';
import { env } from '../src/config/env.js';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  if (!env.SEED_PASSWORD) {
    throw new Error('SEED_PASSWORD is required to seed demo accounts.');
  }

  const passwordHash = await bcrypt.hash(env.SEED_PASSWORD, 12);

  const reporter = await prisma.user.upsert({
    where: { email: 'reporter@resqroute.demo' },
    update: { fullName: 'Demo Reporter', role: UserRole.REPORTER, isActive: true },
    create: {
      fullName: 'Demo Reporter',
      email: 'reporter@resqroute.demo',
      passwordHash,
      phone: '+1-555-010-1001',
      role: UserRole.REPORTER,
    },
  });

  const dispatcher = await prisma.user.upsert({
    where: { email: 'dispatcher@resqroute.demo' },
    update: { fullName: 'Demo Dispatcher', role: UserRole.DISPATCHER, isActive: true },
    create: {
      fullName: 'Demo Dispatcher',
      email: 'dispatcher@resqroute.demo',
      passwordHash,
      phone: '+1-555-010-1002',
      role: UserRole.DISPATCHER,
    },
  });

  await prisma.user.upsert({
    where: { email: 'admin@resqroute.demo' },
    update: { fullName: 'Demo Administrator', role: UserRole.ADMIN, isActive: true },
    create: {
      fullName: 'Demo Administrator',
      email: 'admin@resqroute.demo',
      passwordHash,
      phone: '+1-555-010-1003',
      role: UserRole.ADMIN,
    },
  });

  const driverRecords: Array<{ fullName: string; email: string }> = [
    { fullName: 'Medic 1', email: 'driver1@resqroute.demo' },
    { fullName: 'Medic 4', email: 'driver4@resqroute.demo' },
  ];

  const driverUsers = await Promise.all(
    driverRecords.map(({ fullName, email }) =>
      prisma.user.upsert({
        where: { email },
        update: { fullName, role: UserRole.DRIVER, isActive: true },
        create: { fullName, email, passwordHash, role: UserRole.DRIVER },
      })
    )
  );

  const hospitals = await Promise.all([
    prisma.hospital.upsert({
      where: { id: 'HOSP-TRAUMA-1' },
      update: {},
      create: {
        id: 'HOSP-TRAUMA-1',
        name: 'St. Jude Metropolitan Level 1 Trauma Center',
        address: '820 Medical Center Boulevard',
        latitude: 28.6129,
        longitude: 77.2295,
        facilityType: 'TRAUMA_CENTER',
        totalBeds: 45,
        availableBeds: 12,
        totalIcuBeds: 16,
        availableIcuBeds: 5,
        bloodUnitsO: 24,
        ventilatorsAvailable: 8,
        traumaTeamsAvailable: 3,
        traumaTeamReady: true,
        emergencyStatus: 'OPEN',
        capabilities: ['TRAUMA', 'NEUROSURGERY', 'CARDIOTHORACIC'],
        contactPhone: '+1-555-911-8786',
      },
    }),
    prisma.hospital.upsert({
      where: { id: 'HOSP-TRAUMA-2' },
      update: {},
      create: {
        id: 'HOSP-TRAUMA-2',
        name: 'Valley Memorial Trauma & Emergency Hospital',
        address: '780 Valley Trauma Way',
        latitude: 28.5217,
        longitude: 77.2100,
        facilityType: 'TRAUMA_CENTER',
        totalBeds: 35,
        availableBeds: 0,
        totalIcuBeds: 12,
        availableIcuBeds: 0,
        bloodUnitsO: 10,
        ventilatorsAvailable: 2,
        traumaTeamsAvailable: 1,
        traumaTeamReady: true,
        emergencyStatus: 'DIVERT',
        capabilities: ['TRAUMA', 'EMERGENCY_SURGERY'],
        contactPhone: '+1-555-911-3420',
      },
    }),
    prisma.hospital.upsert({
      where: { id: 'HOSP-GEN-1' },
      update: {},
      create: {
        id: 'HOSP-GEN-1',
        name: 'City Central General Hospital',
        address: '560 Central Avenue',
        latitude: 28.6315,
        longitude: 77.2167,
        facilityType: 'GENERAL_HOSPITAL',
        totalBeds: 50,
        availableBeds: 8,
        totalIcuBeds: 10,
        availableIcuBeds: 2,
        bloodUnitsO: 14,
        ventilatorsAvailable: 5,
        traumaTeamsAvailable: 1,
        traumaTeamReady: true,
        emergencyStatus: 'OPEN',
        capabilities: ['EMERGENCY', 'GENERAL_SURGERY', 'ORTHOPEDICS'],
        contactPhone: '+1-555-911-5500',
      },
    }),
    prisma.hospital.upsert({
      where: { id: 'CLINIC-EAST' },
      update: {},
      create: {
        id: 'CLINIC-EAST',
        name: 'Eastside Urgent Care & Community Clinic',
        address: '860 East Coast Parkway',
        latitude: 28.6010,
        longitude: 77.2650,
        facilityType: 'CLINIC',
        totalBeds: 10,
        availableBeds: 4,
        totalIcuBeds: 0,
        availableIcuBeds: 0,
        bloodUnitsO: 2,
        ventilatorsAvailable: 1,
        traumaTeamsAvailable: 0,
        traumaTeamReady: false,
        emergencyStatus: 'OPEN',
        capabilities: ['URGENT_CARE', 'LACERATION', 'MINOR_FRACTURE'],
        contactPhone: '+1-555-911-1200',
      },
    }),
  ]);

  const hospitalCoordinator = await prisma.user.upsert({
    where: { email: 'hospital@resqroute.demo' },
    update: { fullName: 'Demo Hospital Coordinator', role: UserRole.HOSPITAL_COORDINATOR, isActive: true },
    create: {
      fullName: 'Demo Hospital Coordinator',
      email: 'hospital@resqroute.demo',
      passwordHash,
      role: UserRole.HOSPITAL_COORDINATOR,
    },
  });

  await prisma.hospitalCoordinator.upsert({
    where: { userId: hospitalCoordinator.id },
    update: { hospitalId: hospitals[0]!.id },
    create: { userId: hospitalCoordinator.id, hospitalId: hospitals[0]!.id },
  });

  await prisma.ambulance.upsert({
    where: { id: 'AMB-101' },
    update: { assignedDriverId: driverUsers[0]!.id, status: 'AVAILABLE' },
    create: {
      id: 'AMB-101',
      vehicleNumber: 'AMB-101',
      callSign: 'Medic 1',
      ambulanceType: 'ALS',
      currentNodeId: 'N-02',
      currentLatitude: 28.6139,
      currentLongitude: 77.2090,
      status: 'AVAILABLE',
      assignedDriverId: driverUsers[0]!.id,
      capabilities: ['ADVANCED_AIRWAY', 'DEFIBRILLATION', 'IV_ACCESS'],
      equipment: ['VENTILATOR', 'MONITOR', 'TRAUMA_KIT'],
    },
  });

  await prisma.ambulance.upsert({
    where: { id: 'AMB-103' },
    update: { status: 'AVAILABLE' },
    create: {
      id: 'AMB-103',
      vehicleNumber: 'AMB-103',
      callSign: 'Transit 3',
      ambulanceType: 'BLS',
      currentNodeId: 'N-03',
      currentLatitude: 28.6100,
      currentLongitude: 77.2300,
      status: 'AVAILABLE',
      capabilities: ['BASIC_LIFE_SUPPORT', 'AED', 'SPLINTING'],
      equipment: ['AED', 'OXYGEN', 'SPINE_BOARD'],
    },
  });

  await prisma.ambulance.upsert({
    where: { id: 'AMB-104' },
    update: { assignedDriverId: driverUsers[1]!.id, status: 'AVAILABLE' },
    create: {
      id: 'AMB-104',
      vehicleNumber: 'AMB-104',
      callSign: 'Medic 4',
      ambulanceType: 'ALS',
      currentNodeId: 'N-16',
      currentLatitude: 28.5700,
      currentLongitude: 77.2000,
      status: 'AVAILABLE',
      assignedDriverId: driverUsers[1]!.id,
      capabilities: ['ADVANCED_TRAUMA', 'AIRWAY', 'CHEST_DECOMPRESSION'],
      equipment: ['VENTILATOR', 'MONITOR', 'HEMOSTATIC_GAUZE'],
    },
  });

  await prisma.incident.upsert({
    where: { id: 'INC-DEMO-001' },
    update: {},
    create: {
      id: 'INC-DEMO-001',
      reporterId: reporter.id,
      title: 'High-speed collision',
      description: 'Unresponsive patient with possible severe trauma.',
      latitude: 28.6200,
      longitude: 77.2200,
      address: 'Demo Central Junction',
      severity: 'CRITICAL',
      incidentStage: 'REPORTED',
      injuredCount: 2,
      consciousness: 'UNCONSCIOUS',
      breathing: 'DIFFICULT',
      bleeding: 'SEVERE_UNCONTROLLED',
      suspectedMajorInjury: true,
      trappedInVehicle: true,
      manualReviewRequired: false,
      provisionalHospitalId: hospitals[0]!.id,
    },
  });

  await prisma.auditLog.create({
    data: {
      userId: dispatcher.id,
      action: 'DATABASE_SEED_COMPLETED',
      category: 'system',
      metadata: { source: 'prisma-seed', hospitalCount: hospitals.length },
    },
  });

  console.log(`[ResQRoute] Seed completed for ${hospitals.length} hospitals.`);
}

main()
  .catch((error) => {
    console.error('[ResQRoute] Seed failed.', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
