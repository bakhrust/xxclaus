import { useEffect, useRef } from 'react';
import { WORLD_LANDMASSES } from '../data/worldLandmasses.ts';
import { computeTakeoverTarget, findNearestCountryAtPoint, projectLonLat } from '../game/rules.ts';
import type { CountryState, FlightEvent } from '../game/types.ts';

interface WorldMapCanvasProps {
  countries: CountryState[];
  leaderCode: string;
  selectedCode: string | null;
  activeFlight: FlightEvent | null;
  interactive: boolean;
  onSelectCountry: (code: string) => void;
  onTapSelectedCountry: (clientX: number, clientY: number) => void;
}

interface Snowflake {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
  isStar: boolean;
}

interface Sparkle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
}

const SNOW_COUNT = 80;
const SPARKLE_POOL_SIZE = 72;
const FLIGHT_DURATION_MS = 2100;

function drawSleighAndRudolph(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facingRight: boolean,
  timeSec: number,
  scale = 1,
  auraSprite?: HTMLCanvasElement
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facingRight ? scale : -scale, scale);

  // Soft warm storybook aura around sleigh (pre-rendered sprite)
  if (auraSprite) {
    ctx.drawImage(auraSprite, -30, -32, 64, 64);
  }

  // Golden curled sleigh runners (chunky cartoon outline)
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 3.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-16, 6.5);
  ctx.quadraticCurveTo(-4, 9.5, 7, 6);
  ctx.quadraticCurveTo(11, 4.5, 11.5, 1);
  ctx.stroke();

  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-16, 6.5);
  ctx.quadraticCurveTo(-4, 9.5, 7, 6);
  ctx.quadraticCurveTo(11, 4.5, 11.5, 1);
  ctx.stroke();

  // Overflowing toy sack & gift box in back of sleigh
  ctx.fillStyle = '#16a34a';
  ctx.strokeStyle = '#052e16';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(-14.5, -6, 6.5, 6.5, 1.5);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-11.2, -6);
  ctx.lineTo(-11.2, 0.5);
  ctx.stroke();

  // Plump crimson cartoon sleigh body
  ctx.fillStyle = '#ef4444';
  ctx.strokeStyle = '#450a0a';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-15, 3.5);
  ctx.lineTo(-17, -4.5);
  ctx.quadraticCurveTo(-8, -1.5, -2, -4.5);
  ctx.lineTo(6.5, -2);
  ctx.quadraticCurveTo(8.5, 3.5, 3, 5.5);
  ctx.lineTo(-13, 5.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Golden trim along top rim
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-16, -4);
  ctx.quadraticCurveTo(-8, -1.5, -2, -4.2);
  ctx.lineTo(6, -1.8);
  ctx.stroke();

  // Jolly Santa (rosy face, fluffy white beard, hat with pom-pom)
  ctx.fillStyle = '#fed7aa';
  ctx.strokeStyle = '#450a0a';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(-4.5, -6.5, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Fluffy beard
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-3.5, -4.8, 2.3, 0, Math.PI);
  ctx.fill();

  // Red Santa hat + white trim + pom-pom
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.moveTo(-8, -8);
  ctx.lineTo(-1, -8);
  ctx.lineTo(-6.2, -13.5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(-8.3, -8.8, 7.5, 2, 1);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-6.4, -13.8, 1.5, 0, Math.PI * 2);
  ctx.fill();

  // Golden reins to Rudolph
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(5, -1);
  ctx.quadraticCurveTo(12, -3.5, 19, -2);
  ctx.stroke();

  // Cute leaping cartoon Rudolph
  const gallop = Math.sin(timeSec * 8) * 1.5;
  ctx.fillStyle = '#b4693e';
  ctx.strokeStyle = '#431407';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(21, -0.8 + gallop * 0.4, 5.6, 3.3, -0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Fluffy little tail
  ctx.fillStyle = '#fef3c7';
  ctx.beginPath();
  ctx.arc(15.2, -1.6 + gallop * 0.4, 1.4, 0, Math.PI * 2);
  ctx.fill();

  // Rudolph head
  ctx.fillStyle = '#c2784a';
  ctx.beginPath();
  ctx.arc(26.5, -4.4 + gallop * 0.5, 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Expressive eye
  ctx.fillStyle = '#1e1b4b';
  ctx.beginPath();
  ctx.arc(27.2, -5 + gallop * 0.5, 0.75, 0, Math.PI * 2);
  ctx.fill();

  // Antlers
  ctx.strokeStyle = '#fde68a';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(25.5, -6.8 + gallop * 0.5);
  ctx.lineTo(24, -10.8 + gallop * 0.5);
  ctx.moveTo(26.6, -6.8 + gallop * 0.5);
  ctx.lineTo(28.2, -10.2 + gallop * 0.5);
  ctx.stroke();

  // Bright cartoon glowing red nose!
  const nosePulse = 0.85 + Math.sin(timeSec * 10) * 0.15;
  ctx.fillStyle = `rgba(255, 65, 65, ${nosePulse})`;
  ctx.beginPath();
  ctx.arc(29.6, -4.2 + gallop * 0.5, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(29.1, -4.7 + gallop * 0.5, 0.65, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

export function WorldMapCanvas({
  countries,
  leaderCode,
  selectedCode,
  activeFlight,
  interactive,
  onSelectCountry,
  onTapSelectedCountry,
}: WorldMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const countriesRef = useRef(countries);
  const leaderCodeRef = useRef(leaderCode);
  const selectedCodeRef = useRef(selectedCode);
  const interactiveRef = useRef(interactive);
  const hoveredCodeRef = useRef<string | null>(null);
  const onSelectRef = useRef(onSelectCountry);
  const onTapSelectedRef = useRef(onTapSelectedCountry);

  countriesRef.current = countries;
  leaderCodeRef.current = leaderCode;
  selectedCodeRef.current = selectedCode;
  interactiveRef.current = interactive;
  onSelectRef.current = onSelectCountry;
  onTapSelectedRef.current = onTapSelectedCountry;

  const flightAnimRef = useRef<{
    id: number;
    fromCode: string;
    toCode: string;
    startMs: number;
  } | null>(null);

  useEffect(() => {
    if (activeFlight && flightAnimRef.current?.id !== activeFlight.id) {
      flightAnimRef.current = {
        id: activeFlight.id,
        fromCode: activeFlight.fromCode,
        toCode: activeFlight.toCode,
        startMs: performance.now(),
      };
    }
  }, [activeFlight]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const maybeCtx = canvas.getContext('2d');
    if (!maybeCtx) return;
    const ctx: CanvasRenderingContext2D = maybeCtx;

    let width = container.clientWidth || 800;
    let height = container.clientHeight || 500;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const staticLayer = document.createElement('canvas');
    const staticCtx = staticLayer.getContext('2d');

    const goldGlowSprite = document.createElement('canvas');
    goldGlowSprite.width = 32;
    goldGlowSprite.height = 32;
    const ggCtx = goldGlowSprite.getContext('2d');
    if (ggCtx) {
      const g = ggCtx.createRadialGradient(16, 16, 0, 16, 16, 16);
      g.addColorStop(0, 'rgba(253, 224, 71, 0.7)');
      g.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ggCtx.fillStyle = g;
      ggCtx.fillRect(0, 0, 32, 32);
    }

    const leaderGlowSprite = document.createElement('canvas');
    leaderGlowSprite.width = 56;
    leaderGlowSprite.height = 56;
    const lgCtx = leaderGlowSprite.getContext('2d');
    if (lgCtx) {
      const g = lgCtx.createRadialGradient(28, 28, 2, 28, 28, 28);
      g.addColorStop(0, 'rgba(253, 224, 71, 0.95)');
      g.addColorStop(0.5, 'rgba(239, 68, 68, 0.42)');
      g.addColorStop(1, 'rgba(253, 224, 71, 0)');
      lgCtx.fillStyle = g;
      lgCtx.fillRect(0, 0, 56, 56);
    }

    const sleighAuraSprite = document.createElement('canvas');
    sleighAuraSprite.width = 64;
    sleighAuraSprite.height = 64;
    const saCtx = sleighAuraSprite.getContext('2d');
    if (saCtx) {
      const g = saCtx.createRadialGradient(32, 32, 2, 32, 32, 32);
      g.addColorStop(0, 'rgba(253, 224, 71, 0.42)');
      g.addColorStop(1, 'rgba(253, 224, 71, 0)');
      saCtx.fillStyle = g;
      saCtx.fillRect(0, 0, 64, 64);
    }

    const snowflakes: Snowflake[] = Array.from({ length: SNOW_COUNT }, (_, idx) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1.1 + Math.random() * 2.1,
      vx: -8 + Math.random() * 16,
      vy: 14 + Math.random() * 22,
      alpha: 0.22 + Math.random() * 0.48,
      isStar: idx % 9 === 0,
    }));

    const sparkles: Sparkle[] = Array.from({ length: SPARKLE_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 1,
      size: 2,
    }));
    let sparkleCursor = 0;

    function spawnSparkle(x: number, y: number): void {
      const s = sparkles[sparkleCursor];
      sparkleCursor = (sparkleCursor + 1) % SPARKLE_POOL_SIZE;
      s.active = true;
      s.x = x + (Math.random() - 0.5) * 7;
      s.y = y + (Math.random() - 0.5) * 7;
      s.vx = (Math.random() - 0.5) * 34;
      s.vy = (Math.random() - 0.5) * 34 + 6;
      s.life = 0;
      s.maxLife = 0.48 + Math.random() * 0.45;
      s.size = 1.8 + Math.random() * 2.4;
    }

    function getMapPadding(): { padX: number; padY: number } {
      const padX = width < 640 ? 12 : 28;
      const padY = width < 640 ? 14 : 26;
      return { padX, padY };
    }

    function drawStaticLayer(): void {
      if (!staticCtx) return;
      staticLayer.width = Math.floor(width * dpr);
      staticLayer.height = Math.floor(height * dpr);
      staticCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 1. Storybook Midnight Sky-Ocean Gradient
      const bgGrad = staticCtx.createRadialGradient(
        width * 0.5,
        height * 0.4,
        Math.min(width, height) * 0.08,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.85
      );
      bgGrad.addColorStop(0, '#122752');
      bgGrad.addColorStop(0.6, '#091633');
      bgGrad.addColorStop(1, '#040a1a');
      staticCtx.fillStyle = bgGrad;
      staticCtx.fillRect(0, 0, width, height);

      // Soft northern aurora ribbon
      const auroraGrad = staticCtx.createLinearGradient(0, 0, width, height * 0.25);
      auroraGrad.addColorStop(0, 'rgba(45, 212, 191, 0.07)');
      auroraGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.05)');
      auroraGrad.addColorStop(1, 'rgba(253, 224, 71, 0.05)');
      staticCtx.fillStyle = auroraGrad;
      staticCtx.beginPath();
      staticCtx.moveTo(0, 0);
      staticCtx.lineTo(width, 0);
      staticCtx.lineTo(width, height * 0.22);
      staticCtx.quadraticCurveTo(width * 0.5, height * 0.1, 0, height * 0.26);
      staticCtx.closePath();
      staticCtx.fill();

      // Subtle background twinkle stars
      for (let i = 0; i < 48; i++) {
        const sx = ((i * 197 + 43) % 1000) / 1000 * width;
        const sy = ((i * 313 + 71) % 1000) / 1000 * height;
        staticCtx.fillStyle =
          i % 4 === 0 ? 'rgba(253, 224, 71, 0.35)' : 'rgba(226, 232, 240, 0.24)';
        staticCtx.beginPath();
        staticCtx.arc(sx, sy, i % 5 === 0 ? 1.5 : 0.9, 0, Math.PI * 2);
        staticCtx.fill();
      }

      const { padX, padY } = getMapPadding();

      // 2. Crisp Storybook Graticule Lines
      staticCtx.lineWidth = 0.8;
      for (let lon = -150; lon <= 150; lon += 30) {
        const top = projectLonLat(lon, 82, width, height, padX, padY);
        const bot = projectLonLat(lon, -58, width, height, padX, padY);
        staticCtx.strokeStyle =
          lon === 0 ? 'rgba(253, 224, 71, 0.16)' : 'rgba(148, 163, 184, 0.08)';
        staticCtx.beginPath();
        staticCtx.moveTo(top.x, top.y);
        staticCtx.lineTo(bot.x, bot.y);
        staticCtx.stroke();
      }
      for (let lat = -40; lat <= 80; lat += 20) {
        const left = projectLonLat(-180, lat, width, height, padX, padY);
        const right = projectLonLat(180, lat, width, height, padX, padY);
        staticCtx.strokeStyle =
          lat === 0 ? 'rgba(253, 224, 71, 0.18)' : 'rgba(148, 163, 184, 0.08)';
        staticCtx.beginPath();
        staticCtx.moveTo(left.x, left.y);
        staticCtx.lineTo(right.x, right.y);
        staticCtx.stroke();
      }

      // 3. Cut-Paper 3D Drop Shadow under Continents
      staticCtx.lineJoin = 'round';
      staticCtx.fillStyle = 'rgba(3, 7, 18, 0.65)';
      for (const poly of WORLD_LANDMASSES) {
        staticCtx.beginPath();
        poly.forEach(([lon, lat], idx) => {
          const p = projectLonLat(lon, lat, width, height, padX, padY);
          if (idx === 0) staticCtx.moveTo(p.x, p.y + 3.5);
          else staticCtx.lineTo(p.x, p.y + 3.5);
        });
        staticCtx.closePath();
        staticCtx.fill();
      }

      // 4. Cozy Evergreen-Indigo Continents with Warm Gold Storybook Outlines
      staticCtx.fillStyle = '#173257';
      staticCtx.strokeStyle = 'rgba(253, 224, 71, 0.36)';
      staticCtx.lineWidth = 1.5;
      for (const poly of WORLD_LANDMASSES) {
        staticCtx.beginPath();
        poly.forEach(([lon, lat], idx) => {
          const p = projectLonLat(lon, lat, width, height, padX, padY);
          if (idx === 0) staticCtx.moveTo(p.x, p.y);
          else staticCtx.lineTo(p.x, p.y);
        });
        staticCtx.closePath();
        staticCtx.fill();
        staticCtx.stroke();
      }
    }

    function syncSize(): void {
      if (!container || !canvas) return;
      width = Math.max(280, container.clientWidth);
      height = Math.max(220, container.clientHeight);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      drawStaticLayer();
    }

    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(container);

    let rafId = 0;
    let frameTimerId = 0;
    let disposed = false;
    let lastFrameMs = performance.now();

    function scheduleNextFrame(): void {
      if (disposed) return;
      frameTimerId = window.setTimeout(() => {
        if (!disposed) {
          rafId = requestAnimationFrame(render);
        }
      }, 48);
    }

    function render(nowMs: number): void {
      const rawElapsed = nowMs - lastFrameMs;
      const dt = Math.min(Math.max(rawElapsed, 16) / 1000, 0.05);
      lastFrameMs = nowMs;
      const timeSec = nowMs / 1000;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.drawImage(staticLayer, 0, 0, width, height);

      const { padX, padY } = getMapPadding();

      // 5. Fluffy Cartoon Snowflakes & Sparkle Stars
      for (const flake of snowflakes) {
        flake.x += (flake.vx + Math.sin(timeSec * 0.8 + flake.y * 0.012) * 7) * dt;
        flake.y += flake.vy * dt;
        if (flake.y > height + 4) {
          flake.y = -4;
          flake.x = Math.random() * width;
        }
        if (flake.x < -4) flake.x = width + 4;
        if (flake.x > width + 4) flake.x = -4;

        ctx.fillStyle = `rgba(241, 245, 249, ${flake.alpha})`;
        if (flake.isStar) {
          const s = flake.r * 1.4;
          ctx.fillRect(flake.x - s, flake.y - 0.5, s * 2, 1);
          ctx.fillRect(flake.x - 0.5, flake.y - s, 1, s * 2);
        } else {
          ctx.beginPath();
          ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 6. Country Ornaments Pass
      const list = countriesRef.current;
      const leaderCodeVal = leaderCodeRef.current;
      const selectedCodeVal = selectedCodeRef.current;
      const hoveredCodeVal = hoveredCodeRef.current;

      let maxVotes = 1;
      let leaderVotes = 0;
      for (const c of list) {
        if (c.votes > maxVotes) maxVotes = c.votes;
        if (c.code === leaderCodeVal) leaderVotes = c.votes;
      }
      const takeoverTarget = computeTakeoverTarget(leaderVotes);
      const hotThreshold = Math.max(4, Math.ceil(takeoverTarget * 0.75));
      const hotPulse = 0.5 + 0.5 * Math.sin(timeSec * 5.2);

      let leaderCountry: CountryState | null = null;
      let selectedCountry: CountryState | null = null;
      let hoveredCountry: CountryState | null = null;

      for (const c of list) {
        if (c.code === leaderCodeVal) leaderCountry = c;
        if (c.code === selectedCodeVal) selectedCountry = c;
        if (c.code === hoveredCodeVal) hoveredCountry = c;

        if (c.code === leaderCodeVal || c.code === selectedCodeVal) continue;

        const pt = projectLonLat(c.lon, c.lat, width, height, padX, padY);
        if (c.votes > 0) {
          const ratio = Math.min(1, c.votes / maxVotes);
          const radius = 3.1 + ratio * 2.5;
          const glowSize = radius * 6.4;
          ctx.drawImage(
            goldGlowSprite,
            pt.x - glowSize * 0.5,
            pt.y - glowSize * 0.5,
            glowSize,
            glowSize
          );

          if (c.votes >= hotThreshold) {
            ctx.strokeStyle = `rgba(244, 63, 94, ${0.45 + hotPulse * 0.45})`;
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, radius + 3.5 + hotPulse * 3.2, 0, Math.PI * 2);
            ctx.stroke();
          }

          ctx.fillStyle = '#fde047';
          ctx.strokeStyle = '#78350f';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          // Glossy bauble shine
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(pt.x - radius * 0.3, pt.y - radius * 0.3, radius * 0.28, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle =
            c.code === hoveredCodeVal ? '#f8fafc' : 'rgba(148, 163, 184, 0.42)';
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, c.code === hoveredCodeVal ? 4 : 2.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Selected country teal ornament
      if (selectedCountry && selectedCountry.code !== leaderCodeVal) {
        const pt = projectLonLat(
          selectedCountry.lon,
          selectedCountry.lat,
          width,
          height,
          padX,
          padY
        );
        const pulse = 1 + Math.sin(timeSec * 4.5) * 0.16;
        if (selectedCountry.votes >= hotThreshold) {
          ctx.strokeStyle = `rgba(244, 63, 94, ${0.45 + hotPulse * 0.45})`;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 13.5 + hotPulse * 3, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(45, 212, 191, 0.7)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 10.5 * pulse, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#2dd4bf';
        ctx.strokeStyle = '#042f2e';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 5.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(pt.x - 1.8, pt.y - 1.8, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Current Leader pulsing golden beacon
      let leaderPt = { x: width * 0.5, y: height * 0.35 };
      if (leaderCountry) {
        leaderPt = projectLonLat(
          leaderCountry.lon,
          leaderCountry.lat,
          width,
          height,
          padX,
          padY
        );
        const beaconPhase = (timeSec * 0.9) % 1;
        const ringRadius = 8 + beaconPhase * 20;
        const ringAlpha = (1 - beaconPhase) * 0.75;

        ctx.strokeStyle = `rgba(253, 224, 71, ${ringAlpha})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(leaderPt.x, leaderPt.y, ringRadius, 0, Math.PI * 2);
        ctx.stroke();

        ctx.drawImage(leaderGlowSprite, leaderPt.x - 22, leaderPt.y - 22, 44, 44);

        if (selectedCountry?.code === leaderCountry.code) {
          ctx.strokeStyle = '#2dd4bf';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(leaderPt.x, leaderPt.y, 9.8, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.fillStyle = '#facc15';
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(leaderPt.x, leaderPt.y, 6.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#fffbeb';
        ctx.beginPath();
        ctx.arc(leaderPt.x - 2.1, leaderPt.y - 2.1, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // 7. Separate Labels Pass (strictly above all dots)
      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';

      const drawCrispLabel = (
        text: string,
        x: number,
        y: number,
        fill: string,
        font: string
      ) => {
        ctx.font = font;
        ctx.lineWidth = 4.2;
        ctx.strokeStyle = 'rgba(4, 9, 23, 0.95)';
        const clampedX = Math.max(64, Math.min(width - 64, x));
        const clampedY = Math.max(18, Math.min(height - 10, y));
        ctx.strokeText(text, clampedX, clampedY);
        ctx.fillStyle = fill;
        ctx.fillText(text, clampedX, clampedY);
      };

      if (hoveredCountry && hoveredCountry.code !== leaderCodeVal && hoveredCountry.code !== selectedCodeVal) {
        const hp = projectLonLat(hoveredCountry.lon, hoveredCountry.lat, width, height, padX, padY);
        drawCrispLabel(
          `${hoveredCountry.flag} ${hoveredCountry.name}`,
          hp.x,
          hp.y - 13,
          '#f8fafc',
          '600 12px "Fredoka", "Plus Jakarta Sans", sans-serif'
        );
      }

      if (selectedCountry && selectedCountry.code !== leaderCodeVal) {
        const sp = projectLonLat(
          selectedCountry.lon,
          selectedCountry.lat,
          width,
          height,
          padX,
          padY
        );
        drawCrispLabel(
          `${selectedCountry.flag} ${selectedCountry.name}`,
          sp.x,
          sp.y + 20,
          '#5eead4',
          '600 13px "Fredoka", "Plus Jakarta Sans", sans-serif'
        );
      }

      // Leader label strictly BELOW its point so Santa's sleigh above never overlaps it
      if (leaderCountry) {
        drawCrispLabel(
          `${leaderCountry.flag} ${leaderCountry.name}`,
          leaderPt.x,
          leaderPt.y + 22,
          '#fde047',
          '700 13.5px "Fredoka", "Plus Jakarta Sans", sans-serif'
        );
      }

      // 8. Santa Flight Arc & Sparkles OR Orbit ABOVE Leader Point
      const activeAnim = flightAnimRef.current;
      let santaDrawnOnFlight = false;

      if (activeAnim) {
        const elapsed = nowMs - activeAnim.startMs;
        const progress = elapsed / FLIGHT_DURATION_MS;
        if (progress >= 1) {
          flightAnimRef.current = null;
        } else {
          const fromC = list.find((c) => c.code === activeAnim.fromCode);
          const toC = list.find((c) => c.code === activeAnim.toCode);
          if (fromC && toC) {
            santaDrawnOnFlight = true;
            const p0 = projectLonLat(fromC.lon, fromC.lat, width, height, padX, padY);
            const p2 = projectLonLat(toC.lon, toC.lat, width, height, padX, padY);
            const midX = (p0.x + p2.x) * 0.5;
            const dist = Math.hypot(p2.x - p0.x, p2.y - p0.y);
            const arcLift = Math.max(48, Math.min(170, dist * 0.36));
            const p1 = { x: midX, y: Math.min(p0.y, p2.y) - arcLift };

            ctx.save();
            ctx.strokeStyle = 'rgba(253, 224, 71, 0.8)';
            ctx.lineWidth = 2.8;
            ctx.setLineDash([7, 5]);
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            const steps = 28;
            const maxStep = Math.max(1, Math.floor(progress * steps));
            for (let i = 1; i <= maxStep; i++) {
              const t = i / steps;
              const inv = 1 - t;
              const bx = inv * inv * p0.x + 2 * inv * t * p1.x + t * t * p2.x;
              const by = inv * inv * p0.y + 2 * inv * t * p1.y + t * t * p2.y;
              ctx.lineTo(bx, by);
            }
            ctx.stroke();
            ctx.restore();

            const eased =
              progress < 0.5
                ? 2 * progress * progress
                : 1 - Math.pow(-2 * progress + 2, 2) / 2;
            const inv = 1 - eased;
            const sx = inv * inv * p0.x + 2 * inv * eased * p1.x + eased * eased * p2.x;
            const sy = inv * inv * p0.y + 2 * inv * eased * p1.y + eased * eased * p2.y;

            spawnSparkle(sx, sy);
            const facingRight = p2.x >= p0.x;
            drawSleighAndRudolph(
              ctx,
              sx,
              sy - 9,
              facingRight,
              timeSec,
              width < 640 ? 0.88 : 1.12,
              sleighAuraSprite
            );
          }
        }
      }

      for (const sp of sparkles) {
        if (!sp.active) continue;
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          sp.active = false;
          continue;
        }
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        const alpha = 1 - sp.life / sp.maxLife;
        ctx.fillStyle = `rgba(253, 224, 71, ${alpha})`;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size * alpha, 0, Math.PI * 2);
        ctx.fill();
      }

      // Default orbit strictly ABOVE the leader's point
      if (!santaDrawnOnFlight && leaderCountry) {
        const orbitX = leaderPt.x + Math.sin(timeSec * 1.4) * 18;
        const orbitY = Math.max(26, leaderPt.y - 28 + Math.cos(timeSec * 2.1) * 4);
        const facingRight = Math.cos(timeSec * 1.4) >= 0;
        drawSleighAndRudolph(
          ctx,
          orbitX,
          orbitY,
          facingRight,
          timeSec,
          width < 640 ? 0.86 : 1.04,
          sleighAuraSprite
        );
      }

      scheduleNextFrame();
    }

    rafId = requestAnimationFrame(render);

    function handlePointerMove(e: PointerEvent): void {
      if (!interactiveRef.current || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const { padX, padY } = getMapPadding();
      const hit = findNearestCountryAtPoint(
        px,
        py,
        countriesRef.current,
        width,
        height,
        15,
        padX,
        padY
      );
      hoveredCodeRef.current = hit ? hit.code : null;
      canvas.style.cursor = hit ? 'pointer' : 'default';
    }

    function handlePointerLeave(): void {
      hoveredCodeRef.current = null;
      if (canvas) canvas.style.cursor = 'default';
    }

    function handleClick(e: MouseEvent): void {
      if (!interactiveRef.current || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const { padX, padY } = getMapPadding();
      const hit = findNearestCountryAtPoint(
        px,
        py,
        countriesRef.current,
        width,
        height,
        18,
        padX,
        padY
      );
      if (!hit) return;
      if (hit.code === selectedCodeRef.current) {
        onTapSelectedRef.current(e.clientX, e.clientY);
      } else {
        onSelectRef.current(hit.code);
      }
    }

    canvas.addEventListener('pointermove', handlePointerMove);
    canvas.addEventListener('pointerleave', handlePointerLeave);
    canvas.addEventListener('click', handleClick);

    return () => {
      disposed = true;
      window.clearTimeout(frameTimerId);
      cancelAnimationFrame(rafId);
      ro.disconnect();
      canvas.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('pointerleave', handlePointerLeave);
      canvas.removeEventListener('click', handleClick);
    };
  }, []);

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden">
      <canvas
        ref={canvasRef}
        data-testid="world-map-canvas"
        className="block h-full w-full select-none touch-manipulation"
      />
    </div>
  );
}
