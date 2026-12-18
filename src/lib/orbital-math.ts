import type { OrbitParams, RiskLevel, TrajectoryType } from './types';

export const AU_TO_KM = 149_597_870.7;
export const LD_TO_KM = 384_400;
export const AU_TO_LD = AU_TO_KM / LD_TO_KM; // ~389.1724

const MONTHS_EN: Record<string, number> = {
  Jan: 0,
  Feb: 1,
  Mar: 2,
  Apr: 3,
  May: 4,
  Jun: 5,
  Jul: 6,
  Aug: 7,
  Sep: 8,
  Oct: 9,
  Nov: 10,
  Dec: 11,
};

const MONTHS_ES_SHORT = [
  'ENE',
  'FEB',
  'MAR',
  'ABR',
  'MAY',
  'JUN',
  'JUL',
  'AGO',
  'SEP',
  'OCT',
  'NOV',
  'DIC',
];

const DAYS_ES_SHORT = ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB'];

/**
 * Deterministic hash from string to unsigned 32-bit int.
 */
export function hashString(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Seeded pseudo-random generator (Mulberry32) returning [0, 1).
 */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function slugifyDesignation(designation: string): string {
  return designation
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Cleans JPL fullname like "     433 Eros (A898 PA)" or "       (2026 XE5)"
 */
export function formatDisplayName(des: string, fullname?: string | null): string {
  if (!fullname) return des.trim();
  const clean = fullname.trim().replace(/\s+/g, ' ');
  // If it's just "(2026 XE5)", return "2026 XE5"
  if (clean.startsWith('(') && clean.endsWith(')')) {
    return clean.slice(1, -1).trim();
  }
  // If it has a named asteroid like "433 Eros (A898 PA)", strip the trailing provisional designation
  const parenIdx = clean.indexOf('(');
  if (parenIdx > 2) {
    return clean.slice(0, parenIdx).trim();
  }
  return clean;
}

/**
 * Parses NASA JPL CAD date format: "2026-Dec-18 01:07" (UTC)
 */
export function parseJplDate(cd: string): Date {
  const match = cd.trim().match(/^(\d{4})-([A-Za-z]{3})-(\d{2})\s+(\d{2}):(\d{2})/);
  if (!match) {
    const parsed = new Date(cd);
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  }
  const [, yearStr, monStr, dayStr, hourStr, minStr] = match;
  const month = MONTHS_EN[monStr] ?? 0;
  return new Date(
    Date.UTC(
      Number(yearStr),
      month,
      Number(dayStr),
      Number(hourStr),
      Number(minStr),
      0
    )
  );
}

export function formatApproachDateEs(date: Date): string {
  const day = String(date.getUTCDate()).padStart(2, '0');
  const mon = MONTHS_ES_SHORT[date.getUTCMonth()] ?? 'ENE';
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  return `${day} ${mon}, ${hh}:${mm} UTC`;
}

export function formatDayLabelEs(date: Date, isToday: boolean): string {
  if (isToday) return 'HOY';
  return DAYS_ES_SHORT[date.getUTCDay()] ?? 'DÍA';
}

/**
 * Estimates asteroid diameter range in meters from absolute magnitude H
 * using NASA CNEOS standard geometric albedo range pv in [0.05, 0.25].
 * D(km) = (1329 / sqrt(pv)) * 10^(-0.2 * H)
 */
export function estimateDiameterMeters(
  magnitudeH: number | null,
  knownDiameterKm?: number | null
): { minM: number; maxM: number; label: string } {
  if (knownDiameterKm && knownDiameterKm > 0) {
    const meters = knownDiameterKm * 1000;
    const minM = Math.round(meters * 0.9);
    const maxM = Math.round(meters * 1.1);
    const label =
      meters >= 1000
        ? `${(meters / 1000).toFixed(1)} km`
        : `${Math.round(meters)} m`;
    return { minM, maxM, label };
  }

  const h = magnitudeH ?? 24.5;
  const factor = Math.pow(10, -0.2 * h);
  // Albedo 0.25 -> smaller diameter, Albedo 0.05 -> larger diameter
  const minKm = (1329 / Math.sqrt(0.25)) * factor;
  const maxKm = (1329 / Math.sqrt(0.05)) * factor;
  const minM = Math.max(1, Math.round(minKm * 1000));
  const maxM = Math.max(minM + 1, Math.round(maxKm * 1000));

  let label: string;
  if (minM >= 1000) {
    label = `${(minM / 1000).toFixed(1)} - ${(maxM / 1000).toFixed(1)} km`;
  } else if (maxM >= 1000) {
    label = `${minM} m - ${(maxM / 1000).toFixed(1)} km`;
  } else {
    label = `${minM} - ${maxM} m`;
  }

  return { minM, maxM, label };
}

export function formatDistanceMillionKm(km: number): string {
  const mKm = km / 1_000_000;
  if (mKm < 0.1) {
    return `${Math.round(km).toLocaleString('es-ES')} km`;
  }
  return `${mKm.toFixed(1)} M km`;
}

export function formatDistanceLd(ld: number): string {
  return `${ld.toFixed(1)} DL`;
}

export function formatVelocityKmS(v: number): string {
  return `${v.toFixed(1)} km/s`;
}

export function formatVelocityKmH(vKmH: number): string {
  return `${Math.round(vKmH).toLocaleString('en-US')} km/h`;
}

/**
 * Generates deterministic, visually balanced 3D orbital parameters around Earth
 * (Earth radius in Three.js scene = 2.0 units).
 */
export function buildOrbitParams(
  designation: string,
  distanceAu: number,
  diameterMaxM: number,
  daysFromNow: number,
  riskLevel: RiskLevel,
  trajectoryType: TrajectoryType
): OrbitParams {
  const seed = hashString(designation);
  const rand = seededRandom(seed);

  // Map real AU distance (0.001 .. 0.35) into a pleasing visual orbital radius (2.85 .. 6.6)
  const normalizedDist = Math.min(1, Math.max(0, Math.pow(distanceAu / 0.35, 0.55)));
  const baseRadius = 2.85 + normalizedDist * 3.55;
  const semiMajorAxis = Number((baseRadius + (rand() - 0.5) * 0.35).toFixed(3));

  const eccentricity = Number((0.08 + rand() * 0.22).toFixed(3));
  const inclinationRad = Number((((rand() - 0.5) * 0.95) + (riskLevel === 'VIGILANCIA' ? 0.18 : 0)).toFixed(3));
  const ascendingNodeRad = Number((rand() * Math.PI * 2).toFixed(3));
  const argPeriapsisRad = Number((rand() * Math.PI * 2).toFixed(3));
  const phaseAtEpochRad = Number((rand() * Math.PI * 2).toFixed(3));

  // Angular speed so timeline scrubbing (-30 to +30 days) creates clear motion
  const angularSpeed = Number((0.032 + rand() * 0.045).toFixed(4));

  // Visual asteroid mesh size scaled logarithmically from diameter
  const logSize = Math.log10(Math.max(10, diameterMaxM)); // ~1 to ~4
  const boost = trajectoryType === 'watch' ? 1.25 : 1.0;
  const visualSize = Number(
    (Math.min(0.24, Math.max(0.065, 0.055 + (logSize - 1) * 0.048)) * boost).toFixed(3)
  );

  // Offset phase slightly by daysFromNow so closest approaches sit near camera front
  const adjustedPhase = Number((phaseAtEpochRad - daysFromNow * angularSpeed * 0.35).toFixed(3));

  return {
    semiMajorAxis,
    eccentricity,
    inclinationRad,
    ascendingNodeRad,
    argPeriapsisRad,
    phaseAtEpochRad: adjustedPhase,
    angularSpeed,
    rockSeed: seed,
    visualSize,
  };
}
