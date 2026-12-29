/**
 * Armilla 穹仪 · G2-B 轻负载进退自如三维星轨引擎（阶段五终版 · 对应规格 T17）
 *
 * 特性：
 * - 闲置常态：20fps 缓转（0.22x）+ 互质周期微章动（无循环感），背景外轨零重绘；
 * - 开机运行：触发 3 环扩散波（.armilla-wave-layer.igniting）+ 4 层全画布三维外轨展开（30fps，1.48x）；
 * - 停止退出：保持自转下 920ms 平滑收束全画布外轨，随后自动停绘背景并平滑减速回闲置自转；
 * - 节能护栏：窗口隐藏 / 切离周回页时真正调用 cancelAnimationFrame 停止循环（零空转 CPU 唤醒）；
 *   可见性恢复或切回周回页时自动恢复；自动响应 prefers-reduced-motion。
 */

export interface ArmillaOrbitEngineOptions {
  /** 是否处于当前激活页（默认 true） */
  isActive?: () => boolean;
}

export interface ArmillaOrbitEngine {
  mount: (
    coreEl: HTMLElement | null,
    fieldEl?: HTMLElement | null,
    waveEl?: HTMLElement | null,
  ) => void;
  setRunning: (nextRunning: boolean, fireWave?: boolean) => void;
  setActive: (nextActive: boolean) => void;
  destroy: () => void;
}

interface ProjectedPoint {
  x: number;
  y: number;
  z: number;
}

interface EquatorialRingConfig {
  R: number;
  Rinner?: number;
  tiltX: number;
  obliq: number;
  spin0?: number;
  spinSpeed?: number;
  ticks: number;
  hasInner?: boolean;
  samples?: number;
  backColor: string;
  backW?: number;
  backOpacity?: number;
  innerBackColor?: string;
  innerW?: number;
  frontColor: string;
  frontOpacity?: number;
  innerFrontColor?: string;
  innerFrontW?: number;
  highlightColor: string;
  bladeEdgeColor?: string;
  bladeEdgeW?: number;
  tickMajorColor: string;
  tickMinorColor: string;
  tickMajorW?: number;
  tickMinorW?: number;
  faceted?: boolean;
  power: number;
  frontMinW: number;
  frontMaxW: number;
}

interface MeridianRingConfig {
  R: number;
  tiltX: number;
  obliq: number;
  yaw0: number;
  yawSpeed: number;
  samples?: number;
  backColor: string;
  backW?: number;
  backOpacity?: number;
  frontColor: string;
  frontOpacity?: number;
  highlightColor: string;
  bladeEdgeColor?: string;
  bladeEdgeW?: number;
  noFacet?: boolean;
  power: number;
  frontMinW: number;
  frontMaxW: number;
}

const DEG = Math.PI / 180;
const C = {
  globeDark: '#10318A',
  globe: '#1F56D4',
  globeLight: '#6CA6FC',
  globeRim: '#FFF9E6',
  globeLine: '#E4F0FF',
  whiteGold: '#DBC07E',
  whiteGoldBright: '#FFFAF0',
  whiteGoldEdge: '#765922',
  cobalt: '#153C9E',
  cobaltHighlight: '#8CB9FF',
} as const;

function projectPoint(
  x0: number,
  y0: number,
  z0: number,
  tiltX: number,
  obliq: number,
  cx: number,
  cy: number,
): ProjectedPoint {
  const cT = Math.cos(tiltX);
  const sT = Math.sin(tiltX);
  const y1 = y0 * cT + z0 * sT;
  const z1 = -y0 * sT + z0 * cT;
  const co = Math.cos(obliq);
  const so = Math.sin(obliq);
  return { x: cx + x0 * co - y1 * so, y: cy + x0 * so + y1 * co, z: z1 };
}

function splitFrontBack(pts: ProjectedPoint[]): {
  front: ProjectedPoint[];
  back: ProjectedPoint[];
} {
  const n = pts.length;
  let firstFront = -1;
  for (let i = 0; i < n; i++) {
    if (pts[(i - 1 + n) % n].z < 0 && pts[i].z >= 0) {
      firstFront = i;
      break;
    }
  }
  if (firstFront === -1) {
    return pts[0].z >= 0 ? { front: pts.slice(), back: [] } : { front: [], back: pts.slice() };
  }
  const interp = (a: ProjectedPoint, b: ProjectedPoint): ProjectedPoint => {
    const t = (0 - a.z) / (b.z - a.z || 1e-6);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: 0 };
  };
  const front: ProjectedPoint[] = [];
  const back: ProjectedPoint[] = [];
  const entry = interp(pts[(firstFront - 1 + n) % n], pts[firstFront]);
  front.push(entry);
  let idx = firstFront;
  let count = 0;
  while (count < n && pts[idx].z >= 0) {
    front.push(pts[idx]);
    idx = (idx + 1) % n;
    count++;
  }
  const exit = interp(pts[(idx - 1 + n) % n], pts[idx]);
  front.push(exit);
  back.push(exit);
  while (count < n) {
    back.push(pts[idx]);
    idx = (idx + 1) % n;
    count++;
  }
  back.push(entry);
  return { front, back };
}

function polylinePath(arr: ProjectedPoint[]): string {
  if (arr.length < 2) return '';
  let d = `M ${arr[0].x.toFixed(1)} ${arr[0].y.toFixed(1)}`;
  for (let i = 1; i < arr.length; i++) {
    d += ` L ${arr[i].x.toFixed(1)} ${arr[i].y.toFixed(1)}`;
  }
  return d;
}

function bladeRibbonPaths(
  arr: ProjectedPoint[],
  R: number,
  minW: number,
  maxW: number,
  power: number,
): { full: string; topHalf: string } {
  if (arr.length < 3) return { full: '', topHalf: '' };
  const leftPts: Array<{ x: number; y: number }> = [];
  const rightPts: Array<{ x: number; y: number }> = [];
  const centerPts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < arr.length; i++) {
    const p = arr[i];
    const prev = arr[Math.max(0, i - 1)];
    const next = arr[Math.min(arr.length - 1, i + 1)];
    let tx = next.x - prev.x;
    let ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    tx /= len;
    ty /= len;
    const nx = -ty;
    const ny = tx;
    const zNorm = Math.max(0, Math.min(1, p.z / R));
    const w = (minW + (maxW - minW) * Math.pow(zNorm, power)) * 0.5;
    leftPts.push({ x: p.x + nx * w, y: p.y + ny * w });
    rightPts.push({ x: p.x - nx * w, y: p.y - ny * w });
    centerPts.push({ x: p.x, y: p.y });
  }
  let full = `M ${leftPts[0].x.toFixed(1)} ${leftPts[0].y.toFixed(1)}`;
  for (let i = 1; i < leftPts.length; i++) {
    full += ` L ${leftPts[i].x.toFixed(1)} ${leftPts[i].y.toFixed(1)}`;
  }
  for (let i = rightPts.length - 1; i >= 0; i--) {
    full += ` L ${rightPts[i].x.toFixed(1)} ${rightPts[i].y.toFixed(1)}`;
  }
  full += ' Z';

  let topHalf = `M ${leftPts[0].x.toFixed(1)} ${leftPts[0].y.toFixed(1)}`;
  for (let i = 1; i < leftPts.length; i++) {
    topHalf += ` L ${leftPts[i].x.toFixed(1)} ${leftPts[i].y.toFixed(1)}`;
  }
  for (let i = centerPts.length - 1; i >= 0; i--) {
    topHalf += ` L ${centerPts[i].x.toFixed(1)} ${centerPts[i].y.toFixed(1)}`;
  }
  topHalf += ' Z';
  return { full, topHalf };
}

function buildEquatorialRing(
  cfg: EquatorialRingConfig,
  tSec: number,
  cx: number,
  cy: number,
): { backSvg: string; frontSvg: string } {
  const R = cfg.R;
  const Rinner = cfg.Rinner ?? R - 7;
  const tiltX = cfg.tiltX * DEG;
  const obliq = cfg.obliq * DEG;
  const spin = (cfg.spin0 ?? 0) + tSec * (cfg.spinSpeed ?? 0);
  const N = cfg.samples ?? 56;
  const outerPts: ProjectedPoint[] = [];
  const innerPts: ProjectedPoint[] = [];
  for (let i = 0; i < N; i++) {
    const phi = (i / N) * Math.PI * 2;
    outerPts.push(projectPoint(R * Math.cos(phi), 0, R * Math.sin(phi), tiltX, obliq, cx, cy));
    innerPts.push(
      projectPoint(Rinner * Math.cos(phi), 0, Rinner * Math.sin(phi), tiltX, obliq, cx, cy),
    );
  }
  const outerSplit = splitFrontBack(outerPts);
  const innerSplit = splitFrontBack(innerPts);
  const ticksBack: string[] = [];
  const ticksFront: string[] = [];
  for (let k = 0; k < cfg.ticks; k++) {
    const a = spin + (k / cfg.ticks) * Math.PI * 2;
    const isMajor = k % 3 === 0;
    const rA = isMajor ? Rinner - 1.6 : Rinner + 0.4;
    const rB = isMajor ? R + 0.7 : R - 0.8;
    const p1 = projectPoint(rA * Math.cos(a), 0, rA * Math.sin(a), tiltX, obliq, cx, cy);
    const p2 = projectPoint(rB * Math.cos(a), 0, rB * Math.sin(a), tiltX, obliq, cx, cy);
    const lineStr = `<line x1="${p1.x.toFixed(1)}" y1="${p1.y.toFixed(1)}" x2="${p2.x.toFixed(1)}" y2="${p2.y.toFixed(1)}" stroke="${isMajor ? cfg.tickMajorColor : cfg.tickMinorColor}" stroke-width="${isMajor ? (cfg.tickMajorW ?? 1.45) : (cfg.tickMinorW ?? 0.8)}" stroke-linecap="butt"/>`;
    if (p1.z >= 0) ticksFront.push(lineStr);
    else ticksBack.push(lineStr);
  }
  const edgeAttr = cfg.bladeEdgeColor
    ? `stroke="${cfg.bladeEdgeColor}" stroke-width="${cfg.bladeEdgeW ?? 0.8}" stroke-linejoin="miter"`
    : '';
  const b = bladeRibbonPaths(outerSplit.front, R, cfg.frontMinW, cfg.frontMaxW, cfg.power);
  return {
    backSvg: `<path d="${polylinePath(outerSplit.back)}" fill="none" stroke="${cfg.backColor}" stroke-width="${cfg.backW ?? 1.35}" stroke-linecap="butt" opacity="${cfg.backOpacity ?? 1}"/>${cfg.hasInner ? `<path d="${polylinePath(innerSplit.back)}" fill="none" stroke="${cfg.innerBackColor ?? cfg.backColor}" stroke-width="${cfg.innerW ?? 0.75}" opacity="0.82"/>` : ''}${ticksBack.join('')}`,
    frontSvg: `${cfg.hasInner ? `<path d="${polylinePath(innerSplit.front)}" fill="none" stroke="${cfg.innerFrontColor ?? cfg.frontColor}" stroke-width="${cfg.innerFrontW ?? 0.95}"/>` : ''}${ticksFront.join('')}<path d="${b.full}" fill="${cfg.frontColor}" ${edgeAttr} opacity="${cfg.frontOpacity ?? 1}"/>${cfg.faceted ? `<path d="${b.topHalf}" fill="${cfg.highlightColor}" opacity="0.65"/>` : `<path d="${polylinePath(outerSplit.front)}" fill="none" stroke="${cfg.highlightColor}" stroke-width="0.8"/>`}`,
  };
}

function buildMeridianRing(
  cfg: MeridianRingConfig,
  tSec: number,
  cx: number,
  cy: number,
): { backSvg: string; frontSvg: string } {
  const R = cfg.R;
  const tiltX = cfg.tiltX * DEG;
  const obliq = cfg.obliq * DEG;
  const yaw = cfg.yaw0 * DEG + tSec * cfg.yawSpeed;
  const N = cfg.samples ?? 56;
  const pts: ProjectedPoint[] = [];
  for (let i = 0; i < N; i++) {
    const phi = (i / N) * Math.PI * 2;
    const x0 = R * Math.cos(phi);
    const y0 = R * Math.sin(phi);
    pts.push(projectPoint(x0 * Math.cos(yaw), y0, x0 * Math.sin(yaw), tiltX, obliq, cx, cy));
  }
  const { front, back } = splitFrontBack(pts);
  const edgeAttr = cfg.bladeEdgeColor
    ? `stroke="${cfg.bladeEdgeColor}" stroke-width="${cfg.bladeEdgeW ?? 0.8}" stroke-linejoin="miter"`
    : '';
  const b = bladeRibbonPaths(front, R, cfg.frontMinW, cfg.frontMaxW, cfg.power);
  return {
    backSvg: `<path d="${polylinePath(back)}" fill="none" stroke="${cfg.backColor}" stroke-width="${cfg.backW ?? 1.2}" opacity="${cfg.backOpacity ?? 0.88}"/>`,
    frontSvg: `<path d="${b.full}" fill="${cfg.frontColor}" ${edgeAttr} opacity="${cfg.frontOpacity ?? 1}"/>${cfg.noFacet ? '' : `<path d="${b.topHalf}" fill="${cfg.highlightColor}" opacity="0.52"/>`}`,
  };
}

function renderCoreSvg(tSec: number, nutAmp: number): string {
  const ob = -18 + Math.sin(tSec * 0.29 + 0.7) * 3.1 * nutAmp;
  const tiltBreath = Math.sin(tSec * 0.43) * 4.6 * nutAmp;
  const tiltCross = Math.cos(tSec * 0.37 + 1.4) * 5.2 * nutAmp;
  const rBreath = 1 + Math.sin(tSec * 0.53) * 0.014 * nutAmp;
  const r = 29.5;
  const power = 1.25;

  const mer1 = buildMeridianRing(
    {
      R: 55.5 * rBreath,
      tiltX: 18.5 + tiltBreath * 0.8,
      obliq: ob,
      yaw0: 28,
      yawSpeed: 0.23,
      backColor: C.cobalt,
      frontColor: C.cobalt,
      highlightColor: C.whiteGoldBright,
      power,
      frontMinW: 0.38,
      frontMaxW: 3.55,
    },
    tSec,
    50,
    50,
  );

  const mer2 = buildMeridianRing(
    {
      R: 51.8 / rBreath,
      tiltX: 18.5 - tiltCross * 0.75,
      obliq: ob + 14,
      yaw0: -54,
      yawSpeed: -0.59,
      backColor: C.whiteGoldEdge,
      frontColor: C.whiteGold,
      highlightColor: C.whiteGoldBright,
      bladeEdgeColor: C.whiteGoldEdge,
      bladeEdgeW: 0.78,
      power,
      frontMinW: 0.34,
      frontMaxW: 3.1,
    },
    tSec,
    50,
    50,
  );

  const eq1 = buildEquatorialRing(
    {
      R: 58.2 * rBreath,
      Rinner: 50.5,
      tiltX: 17.5 + tiltBreath,
      obliq: ob,
      spin0: 0.4,
      spinSpeed: 0.89,
      ticks: 12,
      hasInner: true,
      backColor: C.whiteGoldEdge,
      innerBackColor: C.cobalt,
      frontColor: C.whiteGold,
      innerFrontColor: C.whiteGoldBright,
      highlightColor: C.whiteGoldBright,
      bladeEdgeColor: C.whiteGoldEdge,
      bladeEdgeW: 0.9,
      tickMajorColor: C.whiteGoldEdge,
      tickMinorColor: C.whiteGoldBright,
      faceted: true,
      power,
      frontMinW: 0.4,
      frontMaxW: 4.7,
    },
    tSec,
    50,
    50,
  );

  const eq2 = buildEquatorialRing(
    {
      R: 53.0,
      Rinner: 48.0,
      tiltX: 22 + tiltCross,
      obliq: 32 + Math.sin(tSec * 0.23) * 4.0,
      spin0: 1.1,
      spinSpeed: -0.37,
      ticks: 8,
      hasInner: false,
      backColor: C.cobalt,
      frontColor: C.cobalt,
      highlightColor: C.cobaltHighlight,
      tickMajorColor: C.whiteGoldBright,
      tickMinorColor: C.cobaltHighlight,
      faceted: false,
      power: 1.15,
      frontMinW: 0.34,
      frontMaxW: 2.25,
    },
    tSec,
    50,
    50,
  );

  const spinShift = Math.sin(tSec * 0.27) * 4.2;
  const rx1 = Math.max(4, Math.abs(12 + spinShift));
  const rx2 = Math.max(4, Math.abs(21 - spinShift * 0.72));

  const globeSvg = `
    <circle cx="50" cy="50" r="${r}" fill="${C.globe}"/>
    <path d="M ${(50 + r * 0.65).toFixed(2)} ${(50 - r * 0.76).toFixed(2)} A ${r} ${r} 0 0 1 ${(50 - r * 0.65).toFixed(2)} ${(50 + r * 0.76).toFixed(2)} A ${(r * 1.15).toFixed(2)} ${(r * 1.15).toFixed(2)} 0 0 0 ${(50 + r * 0.65).toFixed(2)} ${(50 - r * 0.76).toFixed(2)} Z" fill="${C.globeDark}"/>
    <path d="M ${(50 - r * 0.73).toFixed(2)} ${(50 - r * 0.68).toFixed(2)} A ${r} ${r} 0 0 1 ${(50 + r * 0.56).toFixed(2)} ${(50 - r * 0.83).toFixed(2)} A ${(r * 1.18).toFixed(2)} ${(r * 1.18).toFixed(2)} 0 0 0 ${(50 - r * 0.56).toFixed(2)} ${(50 + r * 0.82).toFixed(2)} A ${r} ${r} 0 0 1 ${(50 - r * 0.73).toFixed(2)} ${(50 - r * 0.68).toFixed(2)} Z" fill="${C.globeLight}"/>
    <g transform="rotate(${ob.toFixed(2)} 50 50)" opacity="0.64">
      <ellipse cx="50" cy="50" rx="${rx1.toFixed(2)}" ry="${(r - 0.3).toFixed(2)}" fill="none" stroke="${C.globeLine}" stroke-width="0.72"/>
      <ellipse cx="50" cy="50" rx="${rx2.toFixed(2)}" ry="${(r - 0.3).toFixed(2)}" fill="none" stroke="${C.globeLine}" stroke-width="0.52" opacity="0.62"/>
      <ellipse cx="50" cy="50" rx="${(r - 0.3).toFixed(2)}" ry="${(r * 0.29).toFixed(2)}" fill="none" stroke="${C.globeLine}" stroke-width="0.68"/>
    </g>
    <path d="M ${(50 - r * 0.84).toFixed(2)} ${(50 - r * 0.54).toFixed(2)} A ${r} ${r} 0 0 1 ${(50 + r * 0.44).toFixed(2)} ${(50 - r * 0.89).toFixed(2)} A ${(r * 1.10).toFixed(2)} ${(r * 1.10).toFixed(2)} 0 0 0 ${(50 - r * 0.84).toFixed(2)} ${(50 - r * 0.54).toFixed(2)} Z" fill="${C.globeRim}"/>
    <circle cx="50" cy="50" r="${r}" fill="none" stroke="${C.globeDark}" stroke-width="1.35"/>
  `;

  const spireSvg = `
    <g transform="rotate(${ob.toFixed(2)} 50 50)">
      <line x1="50" y1="-10.5" x2="50" y2="20.5" stroke="${C.whiteGoldEdge}" stroke-width="1.4"/>
      <polygon points="50,-14.5 53.6,-2.5 50,4.2 46.4,-2.5" fill="${C.whiteGold}" stroke="${C.whiteGoldEdge}" stroke-width="0.7" stroke-linejoin="miter"/>
      <polygon points="50,-14.5 50,4.2 46.4,-2.5" fill="${C.whiteGoldBright}"/>
      <line x1="50" y1="79.5" x2="50" y2="108.5" stroke="${C.cobalt}" stroke-width="1.25"/>
      <polygon points="50,112 52.4,104.2 50,101 47.6,104.2" fill="${C.whiteGold}" stroke="${C.whiteGoldEdge}" stroke-width="0.65" stroke-linejoin="miter"/>
    </g>
  `;

  return `<svg viewBox="-18 -18 136 136" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Armilla 穹仪">${mer1.backSvg}${mer2.backSvg}${eq2.backSvg}${eq1.backSvg}${globeSvg}${eq2.frontSvg}${mer2.frontSvg}${mer1.frontSvg}${eq1.frontSvg}${spireSvg}</svg>`;
}

function renderFieldSvg(tSec: number): string {
  const cx = 540;
  const cy = 224;
  const g1 = buildEquatorialRing(
    {
      R: 472,
      Rinner: 448,
      tiltX: 28 + Math.sin(tSec * 0.21) * 8,
      obliq: -14 + Math.cos(tSec * 0.17) * 6,
      spin0: 0.25,
      spinSpeed: 0.34,
      ticks: 24,
      hasInner: true,
      samples: 64,
      backColor: 'rgba(132, 104, 44, 0.34)',
      innerBackColor: 'rgba(26, 86, 229, 0.22)',
      frontColor: 'rgba(196, 160, 82, 0.62)',
      innerFrontColor: 'rgba(150, 118, 48, 0.48)',
      highlightColor: 'rgba(255, 250, 240, 0.78)',
      bladeEdgeColor: 'rgba(118, 89, 34, 0.64)',
      bladeEdgeW: 0.9,
      tickMajorColor: 'rgba(118, 89, 34, 0.62)',
      tickMinorColor: 'rgba(176, 142, 66, 0.42)',
      tickMajorW: 1.6,
      tickMinorW: 0.9,
      faceted: true,
      power: 1.25,
      frontMinW: 1.2,
      frontMaxW: 7.2,
      backW: 1.6,
      innerW: 1.0,
      innerFrontW: 1.15,
    },
    tSec,
    cx,
    cy,
  );

  const g2 = buildEquatorialRing(
    {
      R: 382,
      Rinner: 366,
      tiltX: 33 + Math.cos(tSec * 0.29) * 9,
      obliq: 23 + Math.sin(tSec * 0.19) * 7,
      spin0: 1.3,
      spinSpeed: -0.49,
      ticks: 16,
      hasInner: false,
      samples: 60,
      backColor: 'rgba(26, 86, 229, 0.28)',
      frontColor: 'rgba(26, 86, 229, 0.48)',
      highlightColor: 'rgba(108, 178, 255, 0.72)',
      bladeEdgeColor: 'rgba(17, 52, 143, 0.45)',
      bladeEdgeW: 0.7,
      tickMajorColor: 'rgba(26, 86, 229, 0.56)',
      tickMinorColor: 'rgba(108, 178, 255, 0.46)',
      tickMajorW: 1.4,
      tickMinorW: 0.85,
      faceted: false,
      power: 1.15,
      frontMinW: 1.0,
      frontMaxW: 4.8,
      backW: 1.35,
    },
    tSec,
    cx,
    cy,
  );

  const g3 = buildMeridianRing(
    {
      R: 298,
      tiltX: 24 + Math.sin(tSec * 0.31) * 7,
      obliq: -24 + Math.cos(tSec * 0.23) * 6,
      yaw0: 36,
      yawSpeed: 0.29,
      samples: 56,
      backColor: 'rgba(132, 104, 44, 0.28)',
      frontColor: 'rgba(186, 150, 74, 0.52)',
      highlightColor: 'rgba(255, 250, 240, 0.65)',
      bladeEdgeColor: 'rgba(118, 89, 34, 0.50)',
      bladeEdgeW: 0.7,
      power: 1.2,
      frontMinW: 0.9,
      frontMaxW: 4.4,
      backW: 1.2,
    },
    tSec,
    cx,
    cy,
  );

  const g4 = buildMeridianRing(
    {
      R: 528,
      tiltX: 18 + Math.cos(tSec * 0.19) * 6,
      obliq: 16 + Math.sin(tSec * 0.13) * 5,
      yaw0: -48,
      yawSpeed: -0.19,
      samples: 60,
      backColor: 'rgba(26, 86, 229, 0.18)',
      frontColor: 'rgba(26, 86, 229, 0.34)',
      highlightColor: 'rgba(148, 198, 255, 0.58)',
      noFacet: true,
      power: 1.15,
      frontMinW: 0.75,
      frontMaxW: 3.4,
      backW: 1.05,
    },
    tSec,
    cx,
    cy,
  );

  return `<svg viewBox="0 0 1080 620" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">${g4.backSvg}${g1.backSvg}${g2.backSvg}${g3.backSvg}${g3.frontSvg}${g2.frontSvg}${g1.frontSvg}${g4.frontSvg}</svg>`;
}

export function createArmillaOrbitEngine(options: ArmillaOrbitEngineOptions = {}): ArmillaOrbitEngine {
  const checkActive = typeof options.isActive === 'function' ? options.isActive : () => true;

  let coreHost: HTMLElement | null = null;
  let fieldHost: HTMLElement | null = null;
  let waveHost: HTMLElement | null = null;
  let isMounted = false;
  let explicitActive = true;
  let isRunning = false;
  let fieldActiveUntil = 0;
  let currentSpeed = 0.22;
  let currentNutAmp = 1.0;
  let elapsedSec = 0;
  let lastTs: number | null = null;
  let lastRenderTs = 0;
  let rafId: number | null = null;
  let reducedMotionQuery: MediaQueryList | null = null;

  const prefersReduced = (): boolean =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function canAnimate(): boolean {
    if (!isMounted || !coreHost) return false;
    if (prefersReduced()) return false;
    if (typeof document !== 'undefined' && document.hidden) return false;
    return explicitActive && checkActive();
  }

  function stopLoop(): void {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastTs = null;
  }

  function ensureLoop(): void {
    if (!canAnimate()) {
      stopLoop();
      return;
    }
    if (rafId === null) {
      lastTs = null;
      rafId = requestAnimationFrame(tick);
    }
  }

  function draw(now: number): void {
    if (coreHost) coreHost.innerHTML = renderCoreSvg(elapsedSec, currentNutAmp);
    if (fieldHost && (isRunning || now < fieldActiveUntil)) {
      fieldHost.innerHTML = renderFieldSvg(elapsedSec);
    }
  }

  function tick(ts: number): void {
    rafId = null;
    if (!canAnimate()) {
      lastTs = null;
      return;
    }
    const fieldBusy = isRunning || ts < fieldActiveUntil;
    const minInterval = fieldBusy ? 33 : 50;
    if (ts - lastRenderTs >= minInterval) {
      const targetSpeed = isRunning ? 1.48 : 0.22;
      const targetNut = isRunning ? 1.42 : 1.0;
      currentSpeed += (targetSpeed - currentSpeed) * 0.14;
      currentNutAmp += (targetNut - currentNutAmp) * 0.12;
      if (lastTs !== null) {
        const dt = Math.min(0.12, (ts - lastTs) / 1000);
        elapsedSec += dt * currentSpeed;
      }
      lastTs = ts;
      lastRenderTs = ts;
      draw(ts);
    }
    rafId = requestAnimationFrame(tick);
  }

  function triggerWave(): void {
    if (!waveHost || prefersReduced()) return;
    waveHost.classList.remove('igniting');
    void waveHost.offsetWidth;
    waveHost.classList.add('igniting');
  }

  function handleVisibilityOrMotionChange(): void {
    if (canAnimate()) {
      ensureLoop();
    } else {
      stopLoop();
    }
  }

  return {
    mount(coreEl, fieldEl = null, waveEl = null) {
      coreHost = coreEl;
      fieldHost = fieldEl;
      waveHost = waveEl;
      isMounted = true;

      if (fieldHost) {
        fieldHost.innerHTML = renderFieldSvg(elapsedSec);
        fieldHost.classList.toggle('expanded', isRunning);
      }
      draw(performance.now());

      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', handleVisibilityOrMotionChange);
      }
      if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
        reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
        reducedMotionQuery.addEventListener('change', handleVisibilityOrMotionChange);
      }

      ensureLoop();
    },

    setRunning(nextRunning, fireWave = false) {
      const prev = isRunning;
      isRunning = Boolean(nextRunning);
      if (fieldHost) {
        fieldHost.classList.toggle('expanded', isRunning);
      }
      if (isRunning && !prev && fireWave) {
        triggerWave();
      }
      if (!isRunning && prev) {
        if (waveHost) waveHost.classList.remove('igniting');
        fieldActiveUntil = performance.now() + 920;
      }
      draw(performance.now());
      ensureLoop();
    },

    setActive(nextActive) {
      explicitActive = Boolean(nextActive);
      if (explicitActive) {
        draw(performance.now());
        ensureLoop();
      } else {
        stopLoop();
      }
    },

    destroy() {
      isMounted = false;
      stopLoop();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityOrMotionChange);
      }
      if (reducedMotionQuery) {
        reducedMotionQuery.removeEventListener('change', handleVisibilityOrMotionChange);
        reducedMotionQuery = null;
      }
      coreHost = null;
      fieldHost = null;
      waveHost = null;
    },
  };
}

export default createArmillaOrbitEngine;
