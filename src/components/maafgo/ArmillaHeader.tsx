import { useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import armillaMiniIcon from '@/assets/armilla-mini-icon.svg';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { getInterfaceLangKey } from '@/i18n';
import {
  getCachedAsterloopUpdateStatus,
  subscribeAsterloopUpdateStatus,
} from '@/services/asterloopUpdateService';
import { selectArmillaPage, useAppStore } from '@/stores/appStore';
import type { BatchPage } from '@/utils/featureNavigation';
import { loggers } from '@/utils/logger';
import { isTauri } from '@/utils/paths';

export interface ArmillaHeaderProps {
  connOpen: boolean;
  onToggleConn: () => void;
  onOpenInfo: () => void;
}

type TopNavTarget = 'batch' | 'farming' | 'account' | 'more';

interface FriezePalette {
  wallOuter: string;
  wallGroove: string;
  wallBandTop: string;
  wallBandMid: string;
  wallBandBot: string;
  wallInner: string;
  plinthFill: string;
  fillTop: string;
  fillBot: string;
  goldDeep: string;
  goldMain: string;
  goldBright: string;
  goldHi: string;
  kb: string;
  kbDeep: string;
  kbHi: string;
  gemCore: string;
  ornOpacity: number;
}

function getFriezePalette(isActive: boolean): FriezePalette {
  return isActive
    ? {
        wallOuter: '#84682C',
        wallGroove: 'rgba(110, 84, 30, 0.34)',
        wallBandTop: '#F5EFE3',
        wallBandMid: '#EAE0CA',
        wallBandBot: '#DFD2B6',
        wallInner: '#AB8A3E',
        plinthFill: '#E5DAC2',
        fillTop: '#FFFFFF',
        fillBot: '#F4F4F4',
        goldDeep: '#84682C',
        goldMain: '#B08E42',
        goldBright: '#DFC78C',
        goldHi: '#FFFAF0',
        kb: '#1D51C7',
        kbDeep: '#11348F',
        kbHi: '#6CA6FC',
        gemCore: '#FFFAF0',
        ornOpacity: 1,
      }
    : {
        wallOuter: '#C4C3CC',
        wallGroove: 'rgba(145, 144, 158, 0.22)',
        wallBandTop: '#EEEEF2',
        wallBandMid: '#E6E6EC',
        wallBandBot: '#DDDDE5',
        wallInner: '#CECDD6',
        plinthFill: '#E2E2E8',
        fillTop: '#F1F1F4',
        fillBot: '#EBEBEF',
        goldDeep: '#B1B0BA',
        goldMain: '#C3C2CB',
        goldBright: '#D5D4DC',
        goldHi: '#F7F7FA',
        kb: '#BDBCC7',
        kbDeep: '#AAA9B5',
        kbHi: '#D4D3DC',
        gemCore: '#F4F4F6',
        ornOpacity: 0.56,
      };
}

function moteStyle(dur: string, delay: string, dx: string, dy: string, peak: number): CSSProperties {
  return {
    '--dur': dur,
    '--delay': delay,
    '--dx': dx,
    '--dy': dy,
    '--peak': peak,
  } as CSSProperties;
}

function WingPlaqueArt({ side, isActive }: { side: 'L' | 'R'; isActive: boolean }) {
  const uid = useId().replace(/:/g, '');
  const c = getFriezePalette(isActive);
  const isL = side === 'L';

  const outerBand = 'M1,58 L1,20 L14,10 L102,10 L114,4 L226,4 L238,10 L340,10 L340,58 Z';
  const innerSlab =
    'M8.5,58 L8.5,23.5 L18.5,16.5 L105,16.5 L116,11.5 L224,11.5 L235,16.5 L334,16.5 L334,58 Z';
  const outerOpen = 'M1,58 L1,20 L14,10 L102,10 L114,4 L226,4 L238,10 L340,10';
  const grooveLine = 'M3.2,58 L3.2,21 L15,12 L103,12 L114.8,6.2 L225.2,6.2 L237,12 L338,12';
  const ridgeHighlight =
    'M4.5,58 L4.5,21.8 L15.8,13.2 L103.5,13.2 L115.2,7.5 L224.8,7.5 L236.5,13.2 L337,13.2';
  const innerOpen =
    'M8.5,58 L8.5,23.5 L18.5,16.5 L105,16.5 L116,11.5 L224,11.5 L235,16.5 L334,16.5 L334,58';

  return (
    <>
      <svg className="wing-radiance" viewBox="0 0 180 36" aria-hidden="true">
        <defs>
          <radialGradient id={`wr_${uid}`} cx="50%" cy="62%" r="52%">
            <stop offset="0%" stopColor="#6CA6FC" stopOpacity="0.34" />
            <stop offset="48%" stopColor="#DFC78C" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#DFC78C" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse className="ray-breath" cx="90" cy="22" rx="72" ry="16" fill={`url(#wr_${uid})`} />
        <circle
          className="mote"
          style={moteStyle('5.4s', '-0.5s', '-9px', '-11px', 0.8)}
          cx="72"
          cy="18"
          r="1.3"
          fill="#1D51C7"
        />
        <circle
          className="mote"
          style={moteStyle('6.2s', '-2.1s', '11px', '-12px', 0.85)}
          cx="108"
          cy="18"
          r="1.4"
          fill="#B08E42"
        />
        <circle
          className="mote"
          style={moteStyle('4.9s', '-3.4s', '4px', '-13px', 0.75)}
          cx="94"
          cy="14"
          r="1.1"
          fill="#6CA6FC"
        />
      </svg>

      <svg className="plaque-svg" viewBox="0 0 340 58" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id={`wb_${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={c.wallBandTop} />
            <stop offset="52%" stopColor={c.wallBandMid} />
            <stop offset="100%" stopColor={c.wallBandBot} />
          </linearGradient>
          <linearGradient id={`wf_${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={c.fillTop} />
            <stop offset="100%" stopColor={c.fillBot} />
          </linearGradient>
        </defs>
        <g transform={isL ? undefined : 'translate(340,0) scale(-1,1)'}>
          <path d={outerBand} fill={`url(#wb_${uid})`} stroke="none" />
          <path
            d={grooveLine}
            fill="none"
            stroke={c.wallGroove}
            strokeWidth="0.9"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={ridgeHighlight}
            fill="none"
            stroke={c.goldHi}
            strokeWidth="1.15"
            opacity={isActive ? 0.95 : 0.6}
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={outerOpen}
            fill="none"
            stroke={c.wallOuter}
            strokeWidth={isActive ? 2.2 : 1.35}
            vectorEffect="non-scaling-stroke"
          />
          <path d={innerSlab} fill={`url(#wf_${uid})`} stroke="none" />
          <path
            d={innerOpen}
            fill="none"
            stroke={c.wallInner}
            strokeWidth={isActive ? 1.25 : 0.95}
            vectorEffect="non-scaling-stroke"
          />
          <rect
            x="0.5"
            y="51.5"
            width="9.5"
            height="6"
            fill={c.plinthFill}
            stroke={c.wallOuter}
            strokeWidth="0.9"
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1="1"
            y1="53.5"
            x2="9.5"
            y2="53.5"
            stroke={c.goldHi}
            strokeWidth="0.8"
            vectorEffect="non-scaling-stroke"
          />
          {isActive && (
            <>
              <line
                x1="116"
                y1="8"
                x2="152"
                y2="8"
                stroke={c.kb}
                strokeWidth="2.4"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
              <line
                x1="188"
                y1="8"
                x2="224"
                y2="8"
                stroke={c.kb}
                strokeWidth="2.4"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            </>
          )}
          {!isActive && (
            <line
              x1="1"
              y1="57.5"
              x2="340"
              y2="57.5"
              stroke="#CFCFD8"
              strokeWidth="1.1"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </g>
      </svg>

      <svg
        className="wing-top-crest"
        style={{ opacity: c.ornOpacity }}
        viewBox="0 0 142 22"
        aria-hidden="true"
      >
        <g fill={c.goldMain}>
          <path d="M59,11 C53,6.8 46.5,6.4 40.5,8.8 C46.5,10.8 53,11.4 59,11 Z" />
          <path
            d="M56,12 C51,15.5 45.5,16 41,14.2 C46,12.8 51,12.2 56,12 Z"
            fill={c.goldBright}
            opacity="0.85"
          />
          <path d="M44,10 C39,6.8 33.5,6.8 29,9 C34,10.8 39,10.8 44,10 Z" opacity="0.75" />
          <circle cx="24" cy="10.2" r="1.4" fill={isActive ? c.kb : c.goldMain} />
        </g>
        <g transform="translate(142,0) scale(-1,1)" fill={c.goldMain}>
          <path d="M59,11 C53,6.8 46.5,6.4 40.5,8.8 C46.5,10.8 53,11.4 59,11 Z" />
          <path
            d="M56,12 C51,15.5 45.5,16 41,14.2 C46,12.8 51,12.2 56,12 Z"
            fill={c.goldBright}
            opacity="0.85"
          />
          <path d="M44,10 C39,6.8 33.5,6.8 29,9 C34,10.8 39,10.8 44,10 Z" opacity="0.75" />
          <circle cx="24" cy="10.2" r="1.4" fill={isActive ? c.kb : c.goldMain} />
        </g>
        <polygon
          points="71,2 78,11 71,20 64,11"
          fill={c.fillTop}
          stroke={c.goldDeep}
          strokeWidth="1.35"
        />
        <polygon
          points="71,4.8 75.5,11 71,17.2 66.5,11"
          fill={isActive ? c.kb : c.goldBright}
        />
        <polygon points="71,7.5 73.2,11 71,14.5 68.8,11" fill={c.gemCore} />
      </svg>

      <svg
        className={`wing-outer-scroll ${isL ? 'wing-outer-scroll--l' : 'wing-outer-scroll--r'}`}
        style={{ opacity: c.ornOpacity }}
        viewBox="0 0 34 34"
        aria-hidden="true"
      >
        <path d="M2,28 L2,9 L9,2 L28,2" fill="none" stroke={c.goldDeep} strokeWidth="1.35" />
        <path d="M6.5,21 L6.5,11 L11,6.5 L21,6.5" fill="none" stroke={c.goldMain} strokeWidth="1" />
        <path
          d="M11,11 C15.2,10.4 18,12.8 18.6,17 C14.4,16.4 11.6,14 11,11 Z"
          fill={isActive ? c.kb : c.goldMain}
          opacity={isActive ? 0.85 : 0.55}
        />
        <path
          d="M11.5,19 C14.5,18.8 16.8,20.4 17.4,23.2 C14.5,22.8 12.4,21.2 11.5,19 Z"
          fill={c.goldMain}
          opacity="0.78"
        />
        <circle cx="22.5" cy="11.5" r="1.3" fill={c.goldDeep} />
      </svg>
    </>
  );
}

function OrnateBranch({ c, isActive }: { c: FriezePalette; isActive: boolean }) {
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d="M136,24 C112,20 76,20.5 30,32" stroke={c.goldDeep} strokeWidth="1.45" />
      <path d="M134,25 C110,21.5 76,22 32,33" stroke={c.goldBright} strokeWidth="0.7" opacity="0.8" />
      <path
        d="M126,26 C112,33 95,35 84,29 C79,26 81,21 86.5,22.5 C90,23.5 90,27 86.5,27.5"
        stroke={c.goldDeep}
        strokeWidth="1.15"
        opacity="0.88"
      />
      <path
        d="M72,26.5 C59,34 44,36 33,31 C28,28.5 30,24 35,25.5 C38,26.5 37.8,29.5 34.8,30"
        stroke={c.goldMain}
        strokeWidth="1.05"
        opacity="0.8"
      />
      <path d="M131,22 C126,12.5 117,9.5 109,13 C117,18 124.5,21.5 131,22 Z" fill={c.goldDeep} />
      <path
        d="M129,21.5 C124.5,14 117.5,11.5 111.5,14 C117.8,17.8 123.8,20.8 129,21.5 Z"
        fill={c.goldBright}
        opacity="0.85"
      />
      <path
        d="M127,23.5 C122,30 114.5,32.2 108,29.5 C114.8,26.2 121,24.2 127,23.5 Z"
        fill={c.goldMain}
        opacity="0.9"
      />
      <path d="M112,21.2 C107,12.2 98.5,10 91,13.8 C98.8,18.2 105.8,20.8 112,21.2 Z" fill={c.goldDeep} />
      <path
        d="M110,20.8 C105.8,13.8 99,11.8 93.2,14.8 C99.5,18.2 105,20.2 110,20.8 Z"
        fill={c.goldBright}
        opacity="0.85"
      />
      <path
        d="M108,23 C103.5,29.5 96,31.5 89.5,29 C96,25.8 102,23.8 108,23 Z"
        fill={c.goldMain}
        opacity="0.86"
      />
      <path d="M93,21.8 C88,13.6 79.8,11.8 72.8,15.6 C80.2,19.4 86.8,21.5 93,21.8 Z" fill={c.goldDeep} />
      <path
        d="M91,21.4 C86.8,15 80.2,13.5 74.8,16.5 C80.8,19.5 86.2,21 91,21.4 Z"
        fill={c.goldBright}
        opacity="0.82"
      />
      <path
        d="M89,23.6 C84.5,29.8 77.5,31.8 71.2,29.4 C77.5,26.4 83.2,24.5 89,23.6 Z"
        fill={c.goldMain}
        opacity="0.82"
      />
      <path d="M74,23.5 C69.2,16.2 61.5,15 55,18.8 C62,22 68.2,23.6 74,23.5 Z" fill={c.goldDeep} />
      <path
        d="M72.2,23.2 C68.2,17.4 62,16.5 57,19.5 C62.5,22 67.5,23.2 72.2,23.2 Z"
        fill={c.goldBright}
        opacity="0.78"
      />
      <path
        d="M70,25.4 C65.8,31 59.2,32.8 53.5,30.6 C59.2,28 64.8,26.2 70,25.4 Z"
        fill={c.goldMain}
        opacity="0.75"
      />
      <path
        d="M55,26.2 C50.5,20 43.8,19.4 38,22.8 C44.2,25.4 49.8,26.6 55,26.2 Z"
        fill={c.goldDeep}
        opacity="0.9"
      />
      <path
        d="M38,29.5 C34,25 28.5,24.8 24,27.8 C29,29.6 33.8,30.2 38,29.5 Z"
        fill={c.goldMain}
        opacity="0.82"
      />
      <circle
        cx="118"
        cy="10.2"
        r="2.1"
        fill={isActive ? c.kb : c.goldMain}
        stroke={c.goldHi}
        strokeWidth="0.6"
      />
      <circle cx="99" cy="10.5" r="1.5" fill={c.goldDeep} />
      <circle
        cx="80"
        cy="12.2"
        r="1.8"
        fill={isActive ? c.kb : c.goldMain}
        stroke={c.goldHi}
        strokeWidth="0.5"
      />
      <circle cx="62" cy="15.2" r="1.4" fill={c.goldDeep} />
      <polygon points="18,32.5 21.5,30 25,32.5 21.5,35" fill={isActive ? c.kb : c.goldMain} />
    </g>
  );
}

function CenterPlaqueArt({ isActive }: { isActive: boolean }) {
  const uid = useId().replace(/:/g, '');
  const c = getFriezePalette(isActive);

  const outerWall =
    'M0,108 L0,60 L15,44 L38,44 L54,26 Q180,9 306,26 L322,44 L345,44 L360,60 L360,108 Z';
  const grooveLine =
    'M2.6,108 L2.6,61 L16.2,46.2 L39,46.2 L55,28.2 Q180,11.4 305,28.2 L321,46.2 L343.8,46.2 L357.4,61 L357.4,108';
  const bevelHi =
    'M4.2,108 L4.2,62 L17.4,47.8 L40.2,47.8 L56.2,29.8 Q180,13.2 303.8,29.8 L319.8,47.8 L342.6,47.8 L355.8,62 L355.8,108';
  const innerSlab =
    'M9.5,108 L9.5,64.5 L21.5,51.5 L43.5,51.5 L59.5,34.5 Q180,19.5 300.5,34.5 L316.5,51.5 L338.5,51.5 L350.5,64.5 L350.5,108 Z';
  const outerOpen =
    'M0,108 L0,60 L15,44 L38,44 L54,26 Q180,9 306,26 L322,44 L345,44 L360,60 L360,108';
  const innerOpen =
    'M9.5,108 L9.5,64.5 L21.5,51.5 L43.5,51.5 L59.5,34.5 Q180,19.5 300.5,34.5 L316.5,51.5 L338.5,51.5 L350.5,64.5 L350.5,108';

  const renderShoulder = (cls: string) => (
    <svg
      className={`center-shoulder-orn ${cls}`}
      style={{ opacity: c.ornOpacity }}
      viewBox="0 0 28 28"
      aria-hidden="true"
    >
      <path d="M2,24 L2,8 L8,2 L24,2" fill="none" stroke={c.goldDeep} strokeWidth="1.35" />
      <path d="M6.5,18 L6.5,10 L10,6.5 L18,6.5" fill="none" stroke={c.goldMain} strokeWidth="0.95" />
      <polygon
        points="12.5,12.5 16.5,16.5 12.5,20.5 8.5,16.5"
        fill={isActive ? c.kb : c.goldMain}
        stroke={c.goldDeep}
        strokeWidth="0.7"
        opacity={isActive ? 0.9 : 0.45}
      />
    </svg>
  );

  return (
    <>
      <svg className="crown-radiance" viewBox="0 0 440 76" aria-hidden="true">
        <defs>
          <radialGradient id={`irid_${uid}`} cx="50%" cy="38%" r="50%">
            <stop offset="0%" stopColor="#6CA6FC" stopOpacity="0.34" />
            <stop offset="32%" stopColor="#DFC78C" stopOpacity="0.28" />
            <stop offset="62%" stopColor="#B9C8FF" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`beamL_${uid}`} x1="1" y1="0.8" x2="0" y2="0">
            <stop offset="0%" stopColor="#6CA6FC" stopOpacity="0.36" />
            <stop offset="55%" stopColor="#DFC78C" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`beamR_${uid}`} x1="0" y1="0.8" x2="1" y2="0">
            <stop offset="0%" stopColor="#6CA6FC" stopOpacity="0.36" />
            <stop offset="55%" stopColor="#DFC78C" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`beamG_${uid}`} x1="0.5" y1="1" x2="0.5" y2="0">
            <stop offset="0%" stopColor="#DFC78C" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
        </defs>
        <ellipse className="ray-breath" cx="220" cy="28" rx="190" ry="28" fill={`url(#irid_${uid})`} />
        <g className="ray-breath--alt">
          <polygon points="220,28 106,0 144,0" fill={`url(#beamL_${uid})`} />
          <polygon points="220,28 334,0 296,0" fill={`url(#beamR_${uid})`} />
          <polygon points="220,28 48,18 76,6" fill={`url(#beamL_${uid})`} opacity="0.72" />
          <polygon points="220,28 392,18 364,6" fill={`url(#beamR_${uid})`} opacity="0.72" />
          <polygon points="220,28 205,0 235,0" fill={`url(#beamG_${uid})`} opacity="0.78" />
        </g>
      </svg>

      <svg
        className="plaque-svg"
        style={isActive ? { filter: 'drop-shadow(0 2px 5px rgba(17,16,25,0.07))' } : undefined}
        viewBox="0 0 360 108"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`cb_${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={c.wallBandTop} />
            <stop offset="52%" stopColor={c.wallBandMid} />
            <stop offset="100%" stopColor={c.wallBandBot} />
          </linearGradient>
          <linearGradient id={`cf_${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={c.fillTop} />
            <stop offset="100%" stopColor={c.fillBot} />
          </linearGradient>
          <linearGradient id={`cg_${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={c.goldDeep} />
            <stop offset="28%" stopColor={c.goldMain} />
            <stop offset="50%" stopColor={isActive ? '#D9BC77' : c.goldBright} />
            <stop offset="72%" stopColor={c.goldMain} />
            <stop offset="100%" stopColor={c.goldDeep} />
          </linearGradient>
        </defs>
        <path d={outerWall} fill={`url(#cb_${uid})`} stroke="none" />
        <path
          d={grooveLine}
          fill="none"
          stroke={c.wallGroove}
          strokeWidth="0.95"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={bevelHi}
          fill="none"
          stroke={c.goldHi}
          strokeWidth="1.25"
          opacity={isActive ? 0.94 : 0.6}
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={outerOpen}
          fill="none"
          stroke={`url(#cg_${uid})`}
          strokeWidth={isActive ? 2.6 : 1.5}
          vectorEffect="non-scaling-stroke"
        />
        <path d={innerSlab} fill={`url(#cf_${uid})`} stroke="none" />
        <path
          d={innerOpen}
          fill="none"
          stroke={c.wallInner}
          strokeWidth={isActive ? 1.35 : 1}
          vectorEffect="non-scaling-stroke"
        />
        <rect
          x="0"
          y="101"
          width="11"
          height="7"
          fill={c.plinthFill}
          stroke={c.wallOuter}
          strokeWidth="0.95"
          vectorEffect="non-scaling-stroke"
        />
        <line
          x1="0.8"
          y1="103"
          x2="10.2"
          y2="103"
          stroke={c.goldHi}
          strokeWidth="0.85"
          vectorEffect="non-scaling-stroke"
        />
        <rect
          x="349"
          y="101"
          width="11"
          height="7"
          fill={c.plinthFill}
          stroke={c.wallOuter}
          strokeWidth="0.95"
          vectorEffect="non-scaling-stroke"
        />
        <line
          x1="349.8"
          y1="103"
          x2="359.2"
          y2="103"
          stroke={c.goldHi}
          strokeWidth="0.85"
          vectorEffect="non-scaling-stroke"
        />
        {isActive && (
          <>
            <path
              d="M59,30.5 Q92,24.5 126,22"
              fill="none"
              stroke={c.kb}
              strokeWidth="2.6"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
            <path
              d="M234,22 Q268,24.5 301,30.5"
              fill="none"
              stroke={c.kb}
              strokeWidth="2.6"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </>
        )}
        {!isActive && (
          <line
            x1="0"
            y1="107.5"
            x2="360"
            y2="107.5"
            stroke="#CFCFD8"
            strokeWidth="1.1"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>

      <svg
        className="grand-wreath-crown"
        style={{ opacity: c.ornOpacity }}
        viewBox="0 0 326 48"
        aria-hidden="true"
      >
        <OrnateBranch c={c} isActive={isActive} />
        <g transform="translate(326,0) scale(-1,1)">
          <OrnateBranch c={c} isActive={isActive} />
        </g>
        <ellipse
          cx="163"
          cy="23"
          rx="34"
          ry="12.5"
          fill="none"
          stroke={c.goldDeep}
          strokeWidth="1.3"
          opacity="0.88"
        />
        <ellipse
          cx="163"
          cy="23"
          rx="32"
          ry="11"
          fill="none"
          stroke={c.goldBright}
          strokeWidth="0.8"
          opacity="0.9"
        />
        <ellipse
          cx="163"
          cy="23"
          rx="26"
          ry="16"
          transform="rotate(-19 163 23)"
          fill="none"
          stroke={isActive ? c.kb : c.goldMain}
          strokeWidth="1.05"
          opacity="0.68"
        />
        <ellipse
          cx="163"
          cy="23"
          rx="26"
          ry="16"
          transform="rotate(19 163 23)"
          fill="none"
          stroke={c.goldMain}
          strokeWidth="0.85"
          opacity="0.55"
        />
        <g stroke={c.goldDeep} strokeWidth="1" opacity="0.82">
          <line x1="142" y1="9" x2="152" y2="16" />
          <line x1="184" y1="9" x2="174" y2="16" />
          <line x1="142" y1="37" x2="152" y2="30" />
          <line x1="184" y1="37" x2="174" y2="30" />
          <line x1="132" y1="23" x2="146" y2="23" />
          <line x1="194" y1="23" x2="180" y2="23" />
        </g>
        <polygon
          points="163,1.5 176.5,23 163,44.5 149.5,23"
          fill={c.fillTop}
          stroke={c.goldDeep}
          strokeWidth="1.65"
        />
        <polygon
          points="163,4.2 174,23 163,41.8 152,23"
          fill="none"
          stroke={c.goldBright}
          strokeWidth="0.9"
        />
        <polygon
          points="163,6.5 171.5,23 163,39.5 154.5,23"
          fill={isActive ? c.kb : c.goldBright}
        />
        <polygon
          points="163,6.5 163,23 154.5,23"
          fill={isActive ? c.kbHi : c.goldHi}
          opacity="0.55"
        />
        <polygon
          points="163,23 171.5,23 163,39.5"
          fill={isActive ? c.kbDeep : c.goldDeep}
          opacity="0.62"
        />
        <polygon points="163,12.5 166.8,23 163,33.5 159.2,23" fill={c.gemCore} />
      </svg>

      <svg className="crown-motes" viewBox="0 0 360 44" aria-hidden="true">
        <circle
          className="mote"
          style={moteStyle('5.8s', '-0.4s', '-20px', '-14px', 0.86)}
          cx="152"
          cy="22"
          r="1.6"
          fill="#1D51C7"
        />
        <circle
          className="mote"
          style={moteStyle('6.6s', '-2.2s', '22px', '-14px', 0.86)}
          cx="208"
          cy="22"
          r="1.6"
          fill="#B08E42"
        />
        <circle
          className="mote"
          style={moteStyle('5.2s', '-1.3s', '-30px', '-11px', 0.76)}
          cx="118"
          cy="28"
          r="1.35"
          fill="#DFC78C"
        />
        <circle
          className="mote"
          style={moteStyle('6.1s', '-3.6s', '30px', '-11px', 0.76)}
          cx="242"
          cy="28"
          r="1.35"
          fill="#6CA6FC"
        />
        <circle
          className="mote"
          style={moteStyle('7.0s', '-4.4s', '-10px', '-15px', 0.9)}
          cx="166"
          cy="16"
          r="1.25"
          fill="#DFC78C"
        />
        <circle
          className="mote"
          style={moteStyle('6.4s', '-0.9s', '12px', '-15px', 0.9)}
          cx="194"
          cy="16"
          r="1.25"
          fill="#6CA6FC"
        />
        <circle
          className="mote"
          style={moteStyle('5.5s', '-2.9s', '-36px', '-9px', 0.68)}
          cx="82"
          cy="34"
          r="1.2"
          fill="#6CA6FC"
        />
        <circle
          className="mote"
          style={moteStyle('5.9s', '-1.8s', '36px', '-9px', 0.68)}
          cx="278"
          cy="34"
          r="1.2"
          fill="#B08E42"
        />
        <polygon
          className="mote"
          style={moteStyle('6.8s', '-3.1s', '-16px', '-13px', 0.88)}
          points="134,17 136.5,20 134,23 131.5,20"
          fill="#B08E42"
        />
        <polygon
          className="mote"
          style={moteStyle('6.5s', '-0.2s', '16px', '-13px', 0.88)}
          points="226,17 228.5,20 226,23 223.5,20"
          fill="#1D51C7"
        />
      </svg>

      {renderShoulder('center-shoulder-orn--l')}
      {renderShoulder('center-shoulder-orn--r')}
    </>
  );
}

function InscriptionFlank({
  side,
  isCenter,
  isActive,
}: {
  side: 'L' | 'R';
  isCenter: boolean;
  isActive: boolean;
}) {
  const uid = useId().replace(/:/g, '');
  const c = getFriezePalette(isActive);
  const gid = `fg_${uid}`;
  const flipStyle = side === 'R' ? { transformOrigin: 'center' } : undefined;
  const flipAttr = side === 'R' ? 'scale(-1,1)' : undefined;

  if (isCenter) {
    return (
      <svg
        className="inscription__flank--center"
        style={{ opacity: c.ornOpacity }}
        viewBox="0 0 120 12"
        preserveAspectRatio="xMaxYMid meet"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={c.goldMain} stopOpacity="0.18" />
            <stop offset="28%" stopColor={c.goldMain} stopOpacity="0.92" />
            <stop offset="100%" stopColor={c.goldDeep} stopOpacity="1" />
          </linearGradient>
        </defs>
        <g transform={flipAttr} style={flipStyle}>
          <path d="M4,6 L101,4.85 L101,7.15 Z" fill={`url(#${gid})`} />
          <circle cx="3" cy="6" r="1.4" fill={c.goldMain} opacity="0.62" />
          <polygon
            points="110.5,1.6 117,6 110.5,10.4 104,6"
            fill={isActive ? c.kb : c.goldMain}
            stroke={c.goldDeep}
            strokeWidth="0.9"
          />
          <polygon points="110.5,3.9 113,6 110.5,8.1 108,6" fill={c.gemCore} />
        </g>
      </svg>
    );
  }

  return (
    <svg
      className="inscription__flank--wing"
      style={{ opacity: c.ornOpacity }}
      viewBox="0 0 84 10"
      preserveAspectRatio="xMaxYMid meet"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={c.goldMain} stopOpacity="0.16" />
          <stop offset="30%" stopColor={c.goldMain} stopOpacity="0.9" />
          <stop offset="100%" stopColor={c.goldDeep} stopOpacity="1" />
        </linearGradient>
      </defs>
      <g transform={flipAttr} style={flipStyle}>
        <path d="M3,5 L70,4.15 L70,5.85 Z" fill={`url(#${gid})`} />
        <circle cx="2.5" cy="5" r="1.15" fill={c.goldMain} opacity="0.58" />
        <polygon
          points="77.5,1.9 81.8,5 77.5,8.1 73.2,5"
          fill={isActive ? c.kb : c.goldMain}
          stroke={c.goldDeep}
          strokeWidth="0.7"
        />
      </g>
    </svg>
  );
}

/**
 * Armilla 穹仪 · 顶层一体化无边框雕石连体三联门楣（总高 114px，对应规格 T15 / T18）。
 */
export function ArmillaHeader({ connOpen, onToggleConn, onOpenInfo }: ArmillaHeaderProps) {
  const { t } = useTranslation();
  const [isMaximized, setIsMaximized] = useState(false);
  const [pendingNavTarget, setPendingNavTarget] = useState<TopNavTarget | null>(null);

  const asterloopUpdate = useSyncExternalStore(
    subscribeAsterloopUpdateStatus,
    getCachedAsterloopUpdateStatus,
  );

  const armillaPage = useAppStore(selectArmillaPage);
  const instances = useAppStore((s) => s.instances);
  const activeInstanceId = useAppStore((s) => s.activeInstanceId);
  const projectInterface = useAppStore((s) => s.projectInterface);
  const language = useAppStore((s) => s.language);
  const resolveI18nText = useAppStore((s) => s.resolveI18nText);
  const instanceConnectionStatus = useAppStore((s) => s.instanceConnectionStatus);
  const instanceConnectionError = useAppStore((s) => s.instanceConnectionError);
  const instanceResourceLoaded = useAppStore((s) => s.instanceResourceLoaded);
  const selectedResource = useAppStore((s) => s.selectedResource);
  const battleEditorDirty = useAppStore((s) => s.battleEditorDirty);
  const setBattleEditorDirty = useAppStore((s) => s.setBattleEditorDirty);
  const setActiveFeaturePage = useAppStore((s) => s.setActiveFeaturePage);
  const setUtilityPanel = useAppStore((s) => s.setUtilityPanel);

  useEffect(() => {
    if (!isTauri()) return;
    let unlisten: (() => void) | null = null;
    let disposed = false;

    const setup = async () => {
      try {
        const { getCurrentWindow } = await import('@tauri-apps/api/window');
        const appWindow = getCurrentWindow();
        if (!disposed) {
          setIsMaximized(await appWindow.isMaximized());
        }
        const dispose = await appWindow.onResized(async () => {
          if (!disposed) {
            setIsMaximized(await appWindow.isMaximized());
          }
        });
        if (disposed) {
          dispose();
        } else {
          unlisten = dispose;
        }
      } catch (err) {
        loggers.ui.warn('监听窗口最大化状态失败:', err);
      }
    };

    void setup();
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const handleMinimize = async () => {
    if (!isTauri()) return;
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().minimize();
    } catch (err) {
      loggers.ui.warn('最小化窗口失败:', err);
    }
  };

  const handleToggleMaximize = async () => {
    if (!isTauri()) return;
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().toggleMaximize();
    } catch (err) {
      loggers.ui.warn('切换窗口最大化失败:', err);
    }
  };

  const handleClose = async () => {
    if (!isTauri()) return;
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().close();
    } catch (err) {
      loggers.ui.warn('关闭窗口失败:', err);
    }
  };

  const activeInstance = instances.find((i) => i.id === activeInstanceId) ?? instances[0];
  const isAnyRunning = Boolean(activeInstance?.isRunning);
  const activeId = activeInstance?.id ?? '';
  const connStatus = activeId ? instanceConnectionStatus[activeId] : undefined;
  const connError = activeId ? instanceConnectionError[activeId] : null;
  const isResourceReady = activeId ? Boolean(instanceResourceLoaded[activeId]) : false;

  const langKey = getInterfaceLangKey(language);
  const currentResourceName =
    (activeId ? selectedResource[activeId] : undefined) ||
    activeInstance?.resourceName ||
    projectInterface?.resource?.[0]?.name;
  const currentResource = projectInterface?.resource?.find((r) => r.name === currentResourceName);
  const resourceLabel = currentResource
    ? resolveI18nText(currentResource.label, langKey) || currentResource.name
    : '';
  const shortResourceLabel = resourceLabel.replace(/（.*?）|\(.*?\)/g, '').trim() || resourceLabel;

  const savedDev = activeInstance?.savedDevice;
  const deviceDisplay =
    savedDev?.adbDeviceName ||
    savedDev?.windowName ||
    savedDev?.playcoverAddress ||
    savedDev?.iosUdid ||
    savedDev?.wlrSocketPath ||
    (savedDev?.gamescopeDisplayNo !== undefined
      ? `gamescope-${savedDev.gamescopeDisplayNo}`
      : '');

  const connVisualState: 'connected' | 'connecting' | 'error' | 'disconnected' = connError
    ? 'error'
    : connStatus === 'Connected'
      ? 'connected'
      : connStatus === 'Connecting'
        ? 'connecting'
        : 'disconnected';

  const connPrefix =
    connVisualState === 'connected'
      ? isResourceReady
        ? '已连接'
        : '已连设备'
      : connVisualState === 'connecting'
        ? '连接中'
        : connVisualState === 'error'
          ? '连接异常'
          : '未连接';

  const connParts = [connPrefix];
  if (deviceDisplay) connParts.push(deviceDisplay);
  if (shortResourceLabel) connParts.push(shortResourceLabel);
  if (!deviceDisplay && !shortResourceLabel) connParts.push('点击配置设备');
  const connText = connParts.join(' · ');

  const connTooltip = connError
    ? `连接异常：${connError}（点击打开连接设置）`
    : `${connText}（点击打开连接设置）`;

  const hasUpdate = Boolean(asterloopUpdate.hasUpdate || asterloopUpdate.stagedVersion);

  const activeTopPage: TopNavTarget =
    armillaPage === 'batch' || armillaPage === 'lottery' || armillaPage === 'fp_ce'
      ? 'batch'
      : armillaPage === 'account'
        ? 'account'
        : armillaPage === 'more' || armillaPage === 'custom'
          ? 'more'
          : 'farming';

  const returnPage = useRef<Exclude<TopNavTarget, 'more'>>('farming');
  const returnBatch = useRef<BatchPage>('lottery');
  const navigate = (target: TopNavTarget) => {
    if (target === 'more' && activeTopPage !== 'more') {
      returnPage.current = activeTopPage;
      returnBatch.current = useAppStore.getState().activeBatchPage ?? 'lottery';
    }
    if (target === 'batch' && armillaPage === 'more') {
      useAppStore.getState().setActiveBatchPage(returnBatch.current);
    } else {
      setActiveFeaturePage(target);
    }
  };

  const switchTopPage = (target: TopNavTarget) => {
    setUtilityPanel(null);
    if (target === 'more' && armillaPage === 'more') target = returnPage.current;
    if (target === activeTopPage && armillaPage !== 'custom') return;
    if (battleEditorDirty) {
      setPendingNavTarget(target);
      return;
    }
    if (isAnyRunning && target !== activeTopPage) {
      toast.info('当前任务仍在后台运行，可随时切回查看或停止', {
        id: 'armilla-running-nav-hint',
      });
    }
    navigate(target);
  };

  return (
    <>
      <header className="frieze-header" role="banner">
        {/* 左翼：品牌 + 连接胶囊 + 信息 i + 「后勤整理」匾额 */}
        <div className="f-wing f-wing--left">
          <div className="f-wing__top" data-tauri-drag-region>
            <div
              className="f-title-row"
              data-tauri-drag-region
              onDoubleClick={() => void handleToggleMaximize()}
            >
              <img
                src={armillaMiniIcon}
                alt=""
                width={15}
                height={15}
                style={{ flex: 'none', pointerEvents: 'none' }}
                draggable={false}
              />
              <span className="f-brand-name" data-tauri-drag-region>
                Armilla 穹仪
              </span>
            </div>

            <div className="f-meta-row" data-tauri-drag-region>
              <button
                type="button"
                data-testid="nav-connection-btn"
                data-connection-state={connVisualState}
                data-tauri-drag-region="false"
                aria-expanded={connOpen}
                className={`meta-pill${connOpen ? ' active' : ''}`}
                onClick={onToggleConn}
                title={connTooltip}
              >
                <span
                  className={`meta-pill__dot${
                    connVisualState === 'connected'
                      ? ' on'
                      : connVisualState === 'connecting'
                        ? ' connecting'
                        : connVisualState === 'error'
                          ? ' error'
                          : ''
                  }`}
                  aria-hidden="true"
                />
                <span className="meta-pill__txt">{connText}</span>
              </button>

              <button
                type="button"
                data-testid="nav-settings-btn"
                data-tauri-drag-region="false"
                className={`meta-info${hasUpdate ? ' has-update' : ''}`}
                aria-label={t(hasUpdate ? 'info.updateAvailable' : 'info.title')}
                title={t(hasUpdate ? 'info.updateAvailable' : 'info.title')}
                onClick={onOpenInfo}
              >
                i
                {hasUpdate && (
                  <span data-testid="info-update-dot" className="sr-only">
                    {t('info.updateAvailable')}
                  </span>
                )}
              </button>
            </div>
          </div>

          <button
            type="button"
            role="tab"
            aria-selected={activeTopPage === 'batch'}
            aria-current={activeTopPage === 'batch' ? 'page' : undefined}
            data-feature-page="batch"
            data-active={activeTopPage === 'batch'}
            data-tauri-drag-region="false"
            className={`plaque-wing${activeTopPage === 'batch' ? ' active' : ''}`}
            onClick={() => switchTopPage('batch')}
          >
            <WingPlaqueArt side="L" isActive={activeTopPage === 'batch'} />
            <span className="inscription">
              <InscriptionFlank side="L" isCenter={false} isActive={activeTopPage === 'batch'} />
              <span className="inscription__text">后勤整理</span>
              <InscriptionFlank side="R" isCenter={false} isActive={activeTopPage === 'batch'} />
            </span>
          </button>
        </div>

        {/* 中央高台：「周回刷取」凯旋主门 */}
        <div className="f-center-bay">
          <button
            type="button"
            role="tab"
            aria-selected={activeTopPage === 'farming'}
            aria-current={activeTopPage === 'farming' ? 'page' : undefined}
            data-feature-page="farming"
            data-active={activeTopPage === 'farming'}
            data-tauri-drag-region="false"
            className={`plaque-center${activeTopPage === 'farming' ? ' active' : ''}`}
            onClick={() => switchTopPage('farming')}
          >
            <CenterPlaqueArt isActive={activeTopPage === 'farming'} />
            <span className="inscription">
              <InscriptionFlank side="L" isCenter isActive={activeTopPage === 'farming'} />
              <span className="inscription__text">周回刷取</span>
              <InscriptionFlank side="R" isCenter isActive={activeTopPage === 'farming'} />
            </span>
          </button>
        </div>

        {/* 右翼：极简窗口控制 + 「更多功能」 + 「我的迦勒底」匾额 */}
        <div className="f-wing f-wing--right">
          <div className="f-wing__top" data-tauri-drag-region>
            <div
              className="f-title-row"
              data-tauri-drag-region
              onDoubleClick={() => void handleToggleMaximize()}
            >
              <button
                type="button"
                className="win-ctrl"
                data-tauri-drag-region="false"
                title={t('windowControls.minimize')}
                aria-label={t('windowControls.minimize')}
                onClick={() => void handleMinimize()}
              >
                —
              </button>
              <button
                type="button"
                className="win-ctrl"
                data-tauri-drag-region="false"
                title={
                  isMaximized ? t('windowControls.restore') : t('windowControls.maximize')
                }
                aria-label={
                  isMaximized ? t('windowControls.restore') : t('windowControls.maximize')
                }
                onClick={() => void handleToggleMaximize()}
              >
                {isMaximized ? '❐' : '□'}
              </button>
              <button
                type="button"
                className="win-ctrl win-ctrl--close"
                data-tauri-drag-region="false"
                title={t('windowControls.close')}
                aria-label={t('windowControls.close')}
                onClick={() => void handleClose()}
              >
                ✕
              </button>
            </div>

            <div className="f-meta-row" data-tauri-drag-region>
              <button
                type="button"
                role="tab"
                aria-selected={activeTopPage === 'more'}
                aria-current={activeTopPage === 'more' ? 'page' : undefined}
                data-feature-page="more"
                data-active={activeTopPage === 'more'}
                data-tauri-drag-region="false"
                className={`meta-more${activeTopPage === 'more' ? ' active' : ''}`}
                onClick={() => switchTopPage('more')}
              >
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <rect x="2" y="2" width="5" height="5" rx="1" />
                  <rect x="9" y="2" width="5" height="5" rx="1" />
                  <rect x="2" y="9" width="5" height="5" rx="1" />
                  <rect x="9" y="9" width="5" height="5" rx="1" />
                </svg>
                <span>更多功能</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            role="tab"
            aria-selected={activeTopPage === 'account'}
            aria-current={activeTopPage === 'account' ? 'page' : undefined}
            data-feature-page="account"
            data-active={activeTopPage === 'account'}
            data-tauri-drag-region="false"
            className={`plaque-wing${activeTopPage === 'account' ? ' active' : ''}`}
            onClick={() => switchTopPage('account')}
          >
            <WingPlaqueArt side="R" isActive={activeTopPage === 'account'} />
            <span className="inscription">
              <InscriptionFlank side="L" isCenter={false} isActive={activeTopPage === 'account'} />
              <span className="inscription__text">我的迦勒底</span>
              <InscriptionFlank side="R" isCenter={false} isActive={activeTopPage === 'account'} />
            </span>
          </button>
        </div>
      </header>

      <ConfirmDialog
        open={pendingNavTarget !== null}
        title="编队编辑器有未保存修改"
        message={t('armilla.leaveEditor')}
        confirmText="放弃并切换"
        cancelText="留在此页"
        destructive
        onConfirm={() => {
          if (pendingNavTarget) {
            setBattleEditorDirty(false);
            navigate(pendingNavTarget);
          }
          setPendingNavTarget(null);
        }}
        onCancel={() => setPendingNavTarget(null)}
      />
    </>
  );
}

export default ArmillaHeader;
