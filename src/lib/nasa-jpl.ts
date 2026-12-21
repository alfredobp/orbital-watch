import fallbackRaw from '../data/fallback-asteroids.json';
import {
  AU_TO_KM,
  AU_TO_LD,
  buildOrbitParams,
  estimateDiameterMeters,
  formatApproachDateEs,
  formatDayLabelEs,
  formatDisplayName,
  parseJplDate,
  slugifyDesignation,
} from './orbital-math';
import type {
  AsteroidApproach,
  AsteroidDataset,
  DailyActivityPoint,
  DashboardStats,
  RiskLevel,
  SentryInfo,
  TrajectoryType,
} from './types';

interface JplCadResponse {
  count: number;
  fields: string[];
  data: Array<Array<string | null>>;
}

interface JplSentryItem {
  des: string;
  id: string;
  ts_max?: string | null;
  ps_max?: string | null;
  ps_cum?: string | null;
  ip?: string | null;
  n_imp?: number | string | null;
  range?: string | null;
  last_obs?: string | null;
  diameter?: string | null;
  h?: string | null;
  fullname?: string | null;
}

interface JplSentryResponse {
  count: string | number;
  data: JplSentryItem[];
}

let cachedDataset: AsteroidDataset | null = null;

function formatDateIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 12000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'OrbitalWatch-Astro/1.0',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} for ${url}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function buildApproachRecord(params: {
  des: string;
  orbitId: string;
  cd: string;
  distAu: number;
  distMinAu: number;
  distMaxAu: number;
  vRel: number;
  h: number | null;
  diameterKm: number | null;
  fullname: string | null;
  sentry?: SentryInfo;
  nowMs: number;
}): AsteroidApproach {
  const date = parseJplDate(params.cd);
  const epochMs = date.getTime();
  const daysFromNow = Number(((epochMs - params.nowMs) / 86_400_000).toFixed(2));
  const distanceKm = params.distAu * AU_TO_KM;
  const distanceMillionKm = Number((distanceKm / 1_000_000).toFixed(3));
  const distanceLd = Number((params.distAu * AU_TO_LD).toFixed(2));
  const velocityKmH = params.vRel * 3600;

  const diam = estimateDiameterMeters(params.h, params.diameterKm);
  const isSentry = Boolean(params.sentry);
  // Official NASA PHA criteria: MOID/approach <= 0.05 AU (~19.5 DL) and size >= 140 m (H <= 22)
  const isPhaApproach =
    params.distAu <= 0.05 && (diam.maxM >= 140 || (params.h !== null && params.h <= 22.0));
  const riskLevel: RiskLevel = isSentry || isPhaApproach ? 'VIGILANCIA' : 'BAJO';

  let trajectoryType: TrajectoryType = 'known';
  if (riskLevel === 'VIGILANCIA') {
    trajectoryType = 'watch';
  } else if (params.distAu <= 0.22 && Math.abs(daysFromNow) <= 30) {
    trajectoryType = 'close';
  }

  const displayName = formatDisplayName(params.des, params.fullname);
  const slug = slugifyDesignation(params.des);

  return {
    id: slug,
    slug,
    designation: params.des.trim(),
    displayName,
    fullName: (params.fullname ?? params.des).trim().replace(/\s+/g, ' '),
    orbitId: params.orbitId || 'JPL',
    closeApproachDateRaw: params.cd,
    closeApproachIso: date.toISOString(),
    closeApproachFormatted: formatApproachDateEs(date),
    closeApproachEpochMs: epochMs,
    daysFromNow,
    distanceAu: Number(params.distAu.toFixed(6)),
    distanceMinAu: Number(params.distMinAu.toFixed(6)),
    distanceMaxAu: Number(params.distMaxAu.toFixed(6)),
    distanceKm: Math.round(distanceKm),
    distanceMillionKm,
    distanceLd,
    velocityKmS: Number(params.vRel.toFixed(2)),
    velocityKmH: Math.round(velocityKmH),
    magnitudeH: params.h,
    diameterMinM: diam.minM,
    diameterMaxM: diam.maxM,
    diameterLabel: diam.label,
    riskLevel,
    trajectoryType,
    isSentry,
    sentry: params.sentry,
    orbit: buildOrbitParams(
      params.des,
      params.distAu,
      diam.maxM,
      daysFromNow,
      riskLevel,
      trajectoryType
    ),
    jplUrl: `https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=${encodeURIComponent(params.des.trim())}`,
  };
}

function buildStats(
  asteroids: AsteroidApproach[],
  sentryCatalogTotal: number,
  now: Date,
  sourceStatus: 'live' | 'fallback'
): DashboardStats {
  const approachesUnder50M = asteroids.filter((a) => a.distanceKm <= 50_000_000).length;
  const approachesNext7Days = asteroids.filter(
    (a) => a.daysFromNow >= -0.25 && a.daysFromNow <= 7
  ).length;
  const activeAlerts = asteroids.filter((a) => a.riskLevel === 'VIGILANCIA').length;

  // Build 7-day activity series starting today
  const activityNext7Days: DailyActivityPoint[] = [];
  const startOfTodayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  for (let i = 0; i < 7; i++) {
    const dayStart = startOfTodayUtc + i * 86_400_000;
    const dayEnd = dayStart + 86_400_000;
    const dayDate = new Date(dayStart);
    const matching = asteroids.filter(
      (a) => a.closeApproachEpochMs >= dayStart && a.closeApproachEpochMs < dayEnd
    );
    activityNext7Days.push({
      dateIso: formatDateIso(dayDate),
      dayLabel: formatDayLabelEs(dayDate, i === 0),
      count: matching.length,
      hasWatch: matching.some((a) => a.riskLevel === 'VIGILANCIA'),
    });
  }

  // Global risk derived from official NASA JPL Sentry Torino Scale (ts_max)
  const maxTorino = asteroids.reduce(
    (max, a) => Math.max(max, a.sentry?.torinoMax ?? 0),
    0
  );

  let globalRisk: DashboardStats['globalRisk'] = 'BAJO';
    let globalRiskScore = activeAlerts > 0 ? 3 : 2;
    if (maxTorino >= 3) {
      globalRisk = 'ALTO';
      globalRiskScore = Math.min(10, 6 + maxTorino);
    } else if (maxTorino >= 1) {
      globalRisk = 'MODERADO';
      globalRiskScore = 4 + maxTorino;
    }

    return {
      totalTracked: sentryCatalogTotal + asteroids.length,
      sentryCatalogTotal,
      approachesUnder50M,
      approachesNext7Days,
      activeAlerts,
      globalRisk,
      globalRiskScore,
      activityNext7Days,
      generatedAtIso: now.toISOString(),
      sourceStatus,
    };
  }

  function buildFallbackDataset(now: Date): AsteroidDataset {
    const nowMs = now.getTime();
    const asteroids = fallbackRaw.map((item) =>
      buildApproachRecord({
        des: item.des,
        orbitId: item.orbit_id,
        cd: item.cd,
        distAu: Number(item.dist),
        distMinAu: Number(item.dist_min),
        distMaxAu: Number(item.dist_max),
        vRel: Number(item.v_rel),
        h: item.h ? Number(item.h) : null,
        diameterKm: item.diameter ? Number(item.diameter) : null,
        fullname: item.fullname,
        sentry: item.sentry ?? undefined,
        nowMs,
      })
    );

    asteroids.sort((a, b) => Math.abs(a.daysFromNow) - Math.abs(b.daysFromNow));
    return {
      stats: buildStats(asteroids, 2280, now, 'fallback'),
      asteroids,
    };
  }

  export async function getAsteroidDataset(): Promise<AsteroidDataset> {
    if (cachedDataset) {
      return cachedDataset;
    }

    const now = new Date();
    const nowMs = now.getTime();
    const todayIso = formatDateIso(now);
    const minDate = formatDateIso(new Date(nowMs - 30 * 86_400_000));
    const maxDate = formatDateIso(new Date(nowMs + 30 * 86_400_000));

    const cadUpcomingUrl =
      `https://ssd-api.jpl.nasa.gov/cad.api?date-min=${todayIso}&date-max=${maxDate}` +
      `&dist-max=0.35&body=Earth&diameter=true&fullname=true&sort=date&limit=150`;
    const cadPastUrl =
      `https://ssd-api.jpl.nasa.gov/cad.api?date-min=${minDate}&date-max=${todayIso}` +
      `&dist-max=0.35&body=Earth&diameter=true&fullname=true&sort=-date&limit=100`;
    const sentryUrl = 'https://ssd-api.jpl.nasa.gov/sentry.api';

    try {
      const [cadUpcomingRes, cadPastRes, sentryRes] = await Promise.all([
        fetchJsonWithTimeout<JplCadResponse>(cadUpcomingUrl, 12000),
        fetchJsonWithTimeout<JplCadResponse>(cadPastUrl, 12000).catch(() => null),
        fetchJsonWithTimeout<JplSentryResponse>(sentryUrl, 12000).catch(() => null),
      ]);

      const mergedRows: Array<Array<string | null>> = [
        ...(cadUpcomingRes.data || []),
        ...(cadPastRes?.data || []),
      ];
      const cadRes: JplCadResponse = {
        count: mergedRows.length,
        fields: cadUpcomingRes.fields || cadPastRes?.fields || [],
        data: mergedRows,
      };

      const sentryMap = new Map<string, SentryInfo>();
      let sentryTotal = 2280;

      if (sentryRes && Array.isArray(sentryRes.data)) {
        sentryTotal = Number(sentryRes.count) || sentryRes.data.length;
        for (const s of sentryRes.data) {
          if (!s.des) continue;
          sentryMap.set(s.des.trim().toUpperCase(), {
            id: s.id || s.des,
            torinoMax: Number(s.ts_max ?? 0),
            palermoMax: Number(s.ps_max ?? -9),
            palermoCum: Number(s.ps_cum ?? -9),
            impactProbability: Number(s.ip ?? 0),
            impactCount: Number(s.n_imp ?? 0),
            impactRange: s.range || 'N/D',
            lastObservation: s.last_obs || 'N/D',
          });
        }
      }

      const fieldIndex = new Map<string, number>();
      cadRes.fields.forEach((f, idx) => fieldIndex.set(f, idx));
      const getVal = (row: Array<string | null>, key: string): string | null => {
        const idx = fieldIndex.get(key);
        return idx !== undefined ? (row[idx] ?? null) : null;
      };

      const seenSlugs = new Set<string>();
      const asteroids: AsteroidApproach[] = [];

      for (const row of cadRes.data || []) {
        const des = getVal(row, 'des');
        const cd = getVal(row, 'cd');
        const distStr = getVal(row, 'dist');
        const vRelStr = getVal(row, 'v_rel');
        if (!des || !cd || !distStr || !vRelStr) continue;

        const slug = slugifyDesignation(des);
        if (seenSlugs.has(slug)) continue;
        seenSlugs.add(slug);

        const sentry = sentryMap.get(des.trim().toUpperCase());
        const distAu = Number(distStr);
        const distMinAu = Number(getVal(row, 'dist_min') ?? distStr);
        const distMaxAu = Number(getVal(row, 'dist_max') ?? distStr);
        const vRel = Number(vRelStr);
        const hStr = getVal(row, 'h');
        const diamStr = getVal(row, 'diameter');

        asteroids.push(
          buildApproachRecord({
            des,
            orbitId: getVal(row, 'orbit_id') || 'JPL',
            cd,
            distAu,
            distMinAu,
            distMaxAu,
            vRel,
            h: hStr ? Number(hStr) : null,
            diameterKm: diamStr ? Number(diamStr) : null,
            fullname: getVal(row, 'fullname'),
            sentry,
            nowMs,
          })
        );
      }

      if (asteroids.length === 0) {
        cachedDataset = buildFallbackDataset(now);
        return cachedDataset;
      }

      // Prioritize upcoming & closest approaches first, with VIGILANCIA near top
      asteroids.sort((a, b) => {
        const aUpcoming = a.daysFromNow >= -0.5 ? 0 : 1;
        const bUpcoming = b.daysFromNow >= -0.5 ? 0 : 1;
        if (aUpcoming !== bUpcoming) return aUpcoming - bUpcoming;
        if (a.riskLevel !== b.riskLevel) {
          return a.riskLevel === 'VIGILANCIA' ? -1 : 1;
        }
        return Math.abs(a.daysFromNow) - Math.abs(b.daysFromNow);
      });

      cachedDataset = {
        stats: buildStats(asteroids, sentryTotal, now, 'live'),
        asteroids,
      };
      return cachedDataset;
    } catch (err) {
      console.warn('[OrbitalWatch] Error consultando NASA JPL CNEOS, usando dataset de respaldo:', err);
      cachedDataset = buildFallbackDataset(now);
      return cachedDataset;
    }
  }
