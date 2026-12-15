/** Small SVG charts used by the overview dashboard and the detail inspector. */
import { escHtml as esc } from '../lib/crux-service';
import type { ClusterEntry } from '../lib/types';
import { trunc } from './utils';

export function gaugeRingSvg(pct: number, centerText: string, gradId: string): string {
  const r = 21;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, pct));
  const offset = (c * (1 - clamped / 100)).toFixed(1);
  return `<svg class="gauge-svg" viewBox="0 0 54 54" aria-hidden="true">
    <defs>
      <linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#3fb3a6" />
        <stop offset="100%" stop-color="#3fb3a6" />
      </linearGradient>
    </defs>
    <circle class="gauge-track" cx="27" cy="27" r="${r}" />
    <circle class="gauge-fill" cx="27" cy="27" r="${r}" stroke="url(#${gradId})" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset}" />
    <text class="gauge-label" x="27" y="27">${esc(centerText)}</text>
  </svg>`;
}

export function heroArcGaugeSvg(score: number): string {
  const clamped = Math.max(0, Math.min(100, score));
  const grade =
    clamped >= 85 ? 'A' : clamped >= 70 ? 'B' : clamped >= 50 ? 'C' : 'D';
  const arcColor =
    clamped >= 75 ? '#9cc14a' : clamped >= 50 ? '#d0a035' : '#e5534b';

  const cx = 110;
  const cy = 104;
  const r = 80;
  const totalTicks = 32;
  const activeTicks = Math.round((clamped / 100) * totalTicks);
  const ticks: string[] = [];
  for (let i = 0; i <= totalTicks; i++) {
    const ang = Math.PI - (i / totalTicks) * Math.PI;
    const x1 = cx + Math.cos(ang) * (r - 5);
    const y1 = cy - Math.sin(ang) * (r - 5);
    const x2 = cx + Math.cos(ang) * (r + 5);
    const y2 = cy - Math.sin(ang) * (r + 5);
    const on = i <= activeTicks;
    ticks.push(
      `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${on ? arcColor : 'rgba(236,232,223,0.12)'}" stroke-width="2.6" stroke-linecap="round" opacity="${on ? '0.95' : '0.7'}" />`
    );
  }

  const endAng = Math.PI - (clamped / 100) * Math.PI;
  const sx = cx - r;
  const sy = cy;
  const ex = cx + Math.cos(endAng) * r;
  const ey = cy - Math.sin(endAng) * r;
  const arcPath = `M ${sx} ${sy} A ${r} ${r} 0 0 1 ${ex.toFixed(1)} ${ey.toFixed(1)}`;

  return `<svg class="hero-arc-svg" viewBox="0 0 220 125" aria-hidden="true">
    <path d="M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}" fill="none" stroke="rgba(236,232,223,0.05)" stroke-width="10" stroke-linecap="round" />
    ${ticks.join('')}
    ${clamped > 0 ? `<path d="${arcPath}" fill="none" stroke="${arcColor}" stroke-width="6.5" stroke-linecap="round" />` : ''}
    <text x="${cx}" y="${cy - 22}" text-anchor="middle" fill="${arcColor}" font-size="38" font-weight="700" font-family="var(--font-sans)">${grade}</text>
    <text x="${cx}" y="${cy + 4}" text-anchor="middle" fill="#ece8df" font-size="16" font-weight="500" font-family="var(--font-sans)">${clamped}<tspan fill="#a19d95" font-size="11.5"> /100</tspan></text>
  </svg>`;
}

export function clusterDonutSvg(clusters: ClusterEntry[]): {
  svg: string;
  legend: string;
} {
  // Fixed-order categorical slots (validated for CVD on the dark surface); slot 5 is the neutral "Other".
  const palette = ['#3fb3a6', '#b8901f', '#9b8ae0', '#e2775a', '#5a5752'];
  const meaningful = clusters.filter((c) => c.id !== 'c_other');
  const top = meaningful.slice(0, 4);
  const otherCount = meaningful
    .slice(4)
    .reduce((acc, c) => acc + c.keywords.length, 0) +
    (clusters.find((c) => c.id === 'c_other')?.keywords.length || 0);

  const items = top.map((c, idx) => ({
    label: c.label,
    count: c.keywords.length,
    color: palette[idx % palette.length],
  }));
  if (otherCount > 0) {
    items.push({
      label: 'Other terms',
      count: otherCount,
      color: palette[4],
    });
  }

  const total = Math.max(
    1,
    items.reduce((s, it) => s + it.count, 0)
  );
  const cx = 75;
  const cy = 75;
  const r = 56;
  const circumference = 2 * Math.PI * r;
  const gap = 7;
  let offsetAcc = 0;

  const segments = items
    .map((it) => {
      const arcLen = Math.max(
        4,
        (it.count / total) * circumference - gap
      );
      const dashArray = `${arcLen.toFixed(1)} ${(circumference - arcLen).toFixed(1)}`;
      const dashOffset = (-offsetAcc).toFixed(1);
      offsetAcc += (it.count / total) * circumference;
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${it.color}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${dashArray}" stroke-dashoffset="${dashOffset}" transform="rotate(-90 ${cx} ${cy})" />`;
    })
    .join('');

  const svg = `<svg class="cluster-donut-svg" viewBox="0 0 150 150" aria-hidden="true">
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(236,232,223,0.05)" stroke-width="10" />
    ${segments}
    <text x="${cx}" y="${cy - 2}" text-anchor="middle" fill="#ece8df" font-size="22" font-weight="600">${meaningful.length}</text>
    <text x="${cx}" y="${cy + 14}" text-anchor="middle" fill="#77736c" font-size="10" letter-spacing="0.06em">CLUSTERS</text>
  </svg>`;

  const legend = items
    .map(
      (it) =>
        `<div class="donut-pill">
          <span class="donut-dot" style="background:${it.color}"></span>
          <span class="donut-name" title="${esc(it.label)}">${esc(trunc(it.label, 20))}</span>
          <span class="donut-count">${it.count}</span>
        </div>`
    )
    .join('');

  return { svg, legend };
}
