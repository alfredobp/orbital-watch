export type RiskLevel = 'VIGILANCIA' | 'BAJO';
export type TrajectoryType = 'watch' | 'close' | 'known';

export interface SentryInfo {
  id: string;
  torinoMax: number;
  palermoMax: number;
  palermoCum: number;
  impactProbability: number;
  impactCount: number;
  impactRange: string;
  lastObservation: string;
}

export interface OrbitParams {
  semiMajorAxis: number; // Visual scene units around Earth (Earth radius = 2.0)
  eccentricity: number;
  inclinationRad: number;
  ascendingNodeRad: number;
  argPeriapsisRad: number;
  phaseAtEpochRad: number;
  angularSpeed: number; // Radians per day around visual arc
  rockSeed: number;
  visualSize: number; // Visual radius in scene units
}

export interface AsteroidApproach {
  id: string;
  slug: string;
  designation: string;
  displayName: string;
  fullName: string;
  orbitId: string;
  closeApproachDateRaw: string; // e.g. "2026-Dec-18 01:07"
  closeApproachIso: string;
  closeApproachFormatted: string; // e.g. "18 DIC, 01:07 UTC"
  closeApproachEpochMs: number;
  daysFromNow: number; // Negative = past, Positive = future
  distanceAu: number;
  distanceMinAu: number;
  distanceMaxAu: number;
  distanceKm: number;
  distanceMillionKm: number;
  distanceLd: number; // Lunar Distances
  velocityKmS: number;
  velocityKmH: number;
  magnitudeH: number | null;
  diameterMinM: number;
  diameterMaxM: number;
  diameterLabel: string; // e.g. "80 - 140 m" or "1.2 km"
  riskLevel: RiskLevel;
  trajectoryType: TrajectoryType;
  isSentry: boolean;
  sentry?: SentryInfo;
  orbit: OrbitParams;
  jplUrl: string;
}

export interface DailyActivityPoint {
  dateIso: string;
  dayLabel: string; // HOY, MAR, MIÉ...
  count: number;
  hasWatch: boolean;
}

export interface DashboardStats {
  totalTracked: number;
  sentryCatalogTotal: number;
  approachesUnder50M: number;
  approachesNext7Days: number;
  activeAlerts: number;
  globalRisk: 'BAJO' | 'MODERADO' | 'ALTO';
  globalRiskScore: number; // 1..10
  activityNext7Days: DailyActivityPoint[];
  generatedAtIso: string;
  sourceStatus: 'live' | 'fallback';
}

export interface AsteroidDataset {
  stats: DashboardStats;
  asteroids: AsteroidApproach[];
}
