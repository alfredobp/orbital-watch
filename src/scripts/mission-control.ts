import type { AsteroidApproach } from '../lib/types';
import { formatDistanceMillionKm, formatVelocityKmS } from '../lib/orbital-math';
import { withBase } from '../lib/url';
import { OrbitalGlobeScene } from './globe-scene';
import { MiniAsteroidPreview } from './mini-asteroid';

export function initMissionControl(asteroids: AsteroidApproach[]): void {
  const globeContainer = document.getElementById('globe-canvas-container');
  const labelsLayer = document.getElementById('globe-labels-layer');
  if (!globeContainer || !labelsLayer || asteroids.length === 0) return;

  const bySlug = new Map<string, AsteroidApproach>();
  asteroids.forEach((a) => bySlug.set(a.slug, a));

  let selectedSlug = asteroids[0].slug;

  // Check URL query ?select=slug (e.g. coming back from /asteroide/[slug])
  const urlParams = new URLSearchParams(window.location.search);
  const preselect = urlParams.get('select');
  if (preselect && bySlug.has(preselect)) {
    selectedSlug = preselect;
  }

  // Detail card DOM elements
  const detailName = document.getElementById('detail-name');
  const detailBadge = document.getElementById('detail-badge');
  const detailOrbitId = document.getElementById('detail-orbit-id');
  const detailDistance = document.getElementById('detail-distance');
  const detailVelocity = document.getElementById('detail-velocity');
  const detailDiameter = document.getElementById('detail-diameter');
  const detailDate = document.getElementById('detail-date');
  const btnMoreData = document.getElementById('btn-more-data') as HTMLAnchorElement | null;
  const detailCanvasHost = document.getElementById('detail-asteroid-canvas');

  let miniPreview: MiniAsteroidPreview | null = null;
  const firstAst = bySlug.get(selectedSlug)!;
  if (detailCanvasHost) {
    miniPreview = new MiniAsteroidPreview(
      detailCanvasHost,
      firstAst.orbit.rockSeed,
      firstAst.riskLevel === 'VIGILANCIA'
    );
  }

  // Collapsible Right Sidebar helpers
  const sidebarEl = document.getElementById('asteroid-sidebar');
  const btnCollapse = document.getElementById('btn-collapse-sidebar');
  const btnExpand = document.getElementById('btn-expand-sidebar');
  const detailCard = document.getElementById('detail-card');

  function setSidebarCollapsed(collapsed: boolean): void {
    if (!sidebarEl) return;
    sidebarEl.classList.toggle('hidden', collapsed);
    btnCollapse?.setAttribute('aria-expanded', String(!collapsed));
    if (btnExpand) {
      btnExpand.classList.toggle('hidden', !collapsed);
      btnExpand.classList.toggle('inline-flex', collapsed);
    }
  }

  function highlightDetailCard(): void {
    if (!detailCard) return;
    detailCard.classList.add('ring-1', 'ring-cyan-400/75', 'bg-cyan-950/35');
    window.setTimeout(() => {
      detailCard.classList.remove('ring-1', 'ring-cyan-400/75', 'bg-cyan-950/35');
    }, 750);
  }

  // Initialize main 3D Globe
  const hudGizmo = document.getElementById('hud-gizmo');
  const globe = new OrbitalGlobeScene(globeContainer, labelsLayer, asteroids, {
    onSelectAsteroid: (slug) => {
      setSidebarCollapsed(false);
      selectAsteroid(slug, false);
      highlightDetailCard();
    },
    onCameraRotate: (q) => {
      if (hudGizmo) {
        // Subtle 2D compass tilt feedback synced to camera yaw
        const yawDeg = Math.round(Math.atan2(2 * (q.y * q.w + q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z)) * (180 / Math.PI));
        hudGizmo.style.transform = `rotate(${yawDeg * 0.35}deg)`;
      }
    },
  });

  function selectAsteroid(slug: string, focusCamera: boolean): void {
    const ast = bySlug.get(slug);
    if (!ast) return;
    selectedSlug = slug;

    globe.selectAsteroid(slug, focusCamera);

    // Highlight active item in sidebar list
    document.querySelectorAll<HTMLButtonElement>('.sidebar-asteroid-item').forEach((btn) => {
      const active = btn.dataset.asteroidSlug === slug;
      btn.classList.toggle('bg-sky-400/12', active);
      btn.classList.toggle('border-cyan-400/45', active);
      btn.classList.toggle('border-transparent', !active);
    });

    // Update Detail Card
    if (detailName) detailName.textContent = ast.displayName;
    if (detailOrbitId) detailOrbitId.textContent = `ORB ${ast.orbitId}`;
    if (detailDistance) detailDistance.textContent = formatDistanceMillionKm(ast.distanceKm);
    if (detailVelocity) detailVelocity.textContent = formatVelocityKmS(ast.velocityKmS);
    if (detailDiameter) detailDiameter.textContent = ast.diameterLabel;
    if (detailDate) detailDate.textContent = ast.closeApproachFormatted;
    if (btnMoreData) btnMoreData.href = withBase(`/asteroide/${ast.slug}`);

    if (detailBadge) {
      detailBadge.textContent = ast.riskLevel;
      detailBadge.className = `px-2 py-0.5 rounded text-[9px] font-mono font-semibold tracking-wider uppercase ${
        ast.riskLevel === 'VIGILANCIA' ? 'badge-vigilancia' : 'badge-bajo'
      }`;
    }

    if (miniPreview) {
      miniPreview.setAsteroid(ast.orbit.rockSeed, ast.riskLevel === 'VIGILANCIA');
    }
  }

  // Initial selection
  selectAsteroid(selectedSlug, Boolean(preselect));

  // Sidebar click listeners
  document.querySelectorAll<HTMLButtonElement>('.sidebar-asteroid-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      const slug = btn.dataset.asteroidSlug;
      if (slug) selectAsteroid(slug, false);
    });
  });

  // "Ver trayectoria" focuses camera on selected asteroid
  document.getElementById('btn-view-trajectory')?.addEventListener('click', () => {
    selectAsteroid(selectedSlug, true);
  });

  // Search bar custom event listener
  window.addEventListener('orbital:select-asteroid', (ev) => {
    const customEv = ev as CustomEvent<{ slug: string; focus?: boolean }>;
    if (customEv.detail?.slug) {
      setSidebarCollapsed(false);
      selectAsteroid(customEv.detail.slug, Boolean(customEv.detail.focus));
      highlightDetailCard();
    }
  });

  // Left vertical tool rail buttons
  function syncToolVisual(btn: HTMLElement, active: boolean): void {
    btn.dataset.active = String(active);
    btn.classList.toggle('text-cyan-300', active);
    btn.classList.toggle('bg-cyan-400/15', active);
    btn.classList.toggle('border-cyan-400/40', active);
    btn.classList.toggle('text-slate-400', !active);
    btn.classList.toggle('border-transparent', !active);
  }

  document.getElementById('tool-autorotate')?.addEventListener('click', (e) => {
    const btn = e.currentTarget as HTMLElement;
    syncToolVisual(btn, globe.toggleAutoRotate());
  });
  document.getElementById('tool-focus')?.addEventListener('click', () => {
    selectAsteroid(selectedSlug, true);
  });
  document.getElementById('tool-clouds')?.addEventListener('click', (e) => {
    const btn = e.currentTarget as HTMLElement;
    syncToolVisual(btn, globe.toggleClouds());
  });
  document.getElementById('tool-orbits')?.addEventListener('click', (e) => {
    const btn = e.currentTarget as HTMLElement;
    syncToolVisual(btn, globe.toggleOrbits());
  });
  document.getElementById('tool-labels')?.addEventListener('click', (e) => {
    const btn = e.currentTarget as HTMLElement;
    syncToolVisual(btn, globe.toggleLabels());
  });

  // Zoom & Reset View
  document.getElementById('btn-zoom-in')?.addEventListener('click', () => globe.zoomBy(0.82));
  document.getElementById('btn-zoom-out')?.addEventListener('click', () => globe.zoomBy(1.22));
  document.getElementById('btn-reset-view')?.addEventListener('click', () => globe.resetView());

  // Collapsible Right Sidebar buttons
  btnCollapse?.addEventListener('click', () => setSidebarCollapsed(true));
  btnExpand?.addEventListener('click', () => setSidebarCollapsed(false));

  // Trajectory Legend Eye Toggles (close, watch, known, moon)
  document.querySelectorAll<HTMLButtonElement>('[data-layer-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const layer = btn.dataset.layerToggle as 'close' | 'watch' | 'known' | 'moon' | undefined;
      if (!layer) return;
      const visible = globe.toggleTrajectoryLayer(layer);
      btn.setAttribute('aria-pressed', String(visible));
      btn.classList.toggle('opacity-45', !visible);
      btn.querySelector('.icon-eye-open')?.classList.toggle('hidden', !visible);
      btn.querySelector('.icon-eye-off')?.classList.toggle('hidden', visible);
    });
  });

  // Timeline Scrubber (-30d .. +30d) + Play/Pause
  const slider = document.getElementById('timeline-slider') as HTMLInputElement | null;
  const readout = document.getElementById('timeline-date-readout');
  const btnPlay = document.getElementById('btn-timeline-play');
  const iconPlay = document.getElementById('icon-play');
  const iconPause = document.getElementById('icon-pause');

  let isPlaying = false;
  let playTimer: number | null = null;

  function updateTimelineReadout(days: number): void {
    globe.setDayOffset(days);
    if (!readout) return;
    if (Math.abs(days) < 0.25) {
      readout.textContent = 'HOY (0 días)';
    } else {
      const sign = days > 0 ? '+' : '';
      const simDate = new Date(Date.now() + days * 86_400_000);
      const formatted = simDate.toLocaleDateString('es-ES', {
        day: '2-digit',
        month: 'short',
        timeZone: 'UTC',
      });
      readout.textContent = `${formatted.toUpperCase()} (${sign}${days.toFixed(1)}d)`;
    }
  }

  slider?.addEventListener('input', () => {
    updateTimelineReadout(Number(slider.value));
  });

  btnPlay?.addEventListener('click', () => {
    isPlaying = !isPlaying;
    iconPlay?.classList.toggle('hidden', isPlaying);
    iconPause?.classList.toggle('hidden', !isPlaying);

    if (isPlaying) {
      playTimer = window.setInterval(() => {
        if (!slider) return;
        let next = Number(slider.value) + 0.5;
        if (next > 30) next = -30;
        slider.value = String(next);
        updateTimelineReadout(next);
      }, 90);
    } else if (playTimer !== null) {
      clearInterval(playTimer);
      playTimer = null;
    }
  });

  // 7-day chart hover readout
  const chartHoverInfo = document.getElementById('chart-hover-info');
  const defaultChartText = chartHoverInfo?.textContent ?? '';
  document.querySelectorAll<SVGGElement>('.chart-point').forEach((pt) => {
    pt.addEventListener('mouseenter', () => {
      if (!chartHoverInfo) return;
      const day = pt.dataset.day ?? '';
      const count = pt.dataset.count ?? '0';
      chartHoverInfo.textContent = `${day}: ${count} aproximaciones`;
    });
    pt.addEventListener('mouseleave', () => {
      if (chartHoverInfo) chartHoverInfo.textContent = defaultChartText;
    });
  });

  // Live UTC Clock
  const utcClock = document.getElementById('hud-utc-clock');
  function updateUtcClock(): void {
    if (!utcClock) return;
    const now = new Date();
    const hh = String(now.getUTCHours()).padStart(2, '0');
    const mm = String(now.getUTCMinutes()).padStart(2, '0');
    const ss = String(now.getUTCSeconds()).padStart(2, '0');
    utcClock.textContent = `UTC ${hh}:${mm}:${ss}`;
  }
  updateUtcClock();
  window.setInterval(updateUtcClock, 1000);
}
