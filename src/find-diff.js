import * as THREE from 'three';

// --- Constants ---

const SCENE_SIZE = 0.4; // 40cm quad
const SCENE_GAP = 0.04; // 4cm between scenes
const SCENE_DISTANCE = 0.8; // 80cm from user
const SCENE_Y_OFFSET = 0.0;

const TOTAL_DIFFERENCES = 5;
const BASE_TIME = 60;
const TIME_BONUS = 8;
const TIME_PENALTY = 3;
const BASE_SCORE = 100;
const COMBO_WINDOW = 5; // seconds (game clock)
const NEAR_MISS_THRESHOLD = 0.08;
const DIFFICULTY_BONUS = { EASY: 0, MEDIUM: 25, HARD: 50 };

const PINCH_THRESHOLD = 0.04;
const CANVAS_RES = 512;

const PARTICLE_POOL_SIZE = 60;
const PARTICLE_LIFETIME = 1.0;
const PARTICLES_PER_HIT = 15;
const PARTICLES_PER_MISS = 8;
const PARTICLES_COMBO = 25;
const PARTICLE_GRAVITY = -1.2;

// Found highlight animation
const FOUND_ANIM_DURATION = 1.0;

const STATE = {
  WAITING: 'WAITING',
  PLAYING: 'PLAYING',
  LEVEL_COMPLETE: 'LEVEL_COMPLETE',
  LEVEL_FAILED: 'LEVEL_FAILED',
};

// --- Procedural scene data ---

function createCafeSceneData() {
  function drawBase(ctx, w, h) {
    // Background - warm cream wall
    ctx.fillStyle = '#f5e6d3';
    ctx.fillRect(0, 0, w, h);

    // Floor
    ctx.fillStyle = '#8b6f4e';
    ctx.fillRect(0, h * 0.75, w, h * 0.25);

    // Floor boards
    ctx.strokeStyle = '#7a5f3e';
    ctx.lineWidth = 1;
    for (let i = 0; i < 5; i++) {
      const y = h * 0.75 + i * (h * 0.05);
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    // Window (top right)
    ctx.fillStyle = '#87ceeb';
    ctx.fillRect(w * 0.6, h * 0.05, w * 0.35, h * 0.35);
    ctx.strokeStyle = '#deb887';
    ctx.lineWidth = 4;
    ctx.strokeRect(w * 0.6, h * 0.05, w * 0.35, h * 0.35);
    ctx.beginPath();
    ctx.moveTo(w * 0.775, h * 0.05); ctx.lineTo(w * 0.775, h * 0.4);
    ctx.moveTo(w * 0.6, h * 0.225); ctx.lineTo(w * 0.95, h * 0.225);
    ctx.stroke();

    // Shelf on left wall
    ctx.fillStyle = '#a0522d';
    ctx.fillRect(w * 0.02, h * 0.2, w * 0.4, h * 0.03);

    // Table
    ctx.fillStyle = '#cd853f';
    ctx.fillRect(w * 0.15, h * 0.55, w * 0.7, h * 0.06);
    ctx.fillRect(w * 0.18, h * 0.61, w * 0.04, h * 0.14);
    ctx.fillRect(w * 0.78, h * 0.61, w * 0.04, h * 0.14);

    // Chalkboard on wall
    ctx.fillStyle = '#2f4f4f';
    ctx.fillRect(w * 0.05, h * 0.3, w * 0.25, h * 0.18);
    ctx.strokeStyle = '#deb887';
    ctx.lineWidth = 3;
    ctx.strokeRect(w * 0.05, h * 0.3, w * 0.25, h * 0.18);
  }

  const differences = [
    {
      cx: 0.35, cy: 0.52, radius: 0.07,
      difficulty: 'EASY',
      hint: 'Check the coffee cup',
      drawA(ctx, w, h) {
        ctx.fillStyle = '#4488cc';
        ctx.beginPath();
        ctx.ellipse(w * 0.35, h * 0.52, w * 0.04, h * 0.035, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#3366aa';
        ctx.fillRect(w * 0.31, h * 0.5, w * 0.08, h * 0.04);
        ctx.strokeStyle = '#4488cc';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(w * 0.395, h * 0.52, w * 0.02, -Math.PI / 2, Math.PI / 2);
        ctx.stroke();
      },
      drawB(ctx, w, h) {
        ctx.fillStyle = '#cc4444';
        ctx.beginPath();
        ctx.ellipse(w * 0.35, h * 0.52, w * 0.04, h * 0.035, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#aa3333';
        ctx.fillRect(w * 0.31, h * 0.5, w * 0.08, h * 0.04);
        ctx.strokeStyle = '#cc4444';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(w * 0.395, h * 0.52, w * 0.02, -Math.PI / 2, Math.PI / 2);
        ctx.stroke();
      },
    },
    {
      cx: 0.175, cy: 0.39, radius: 0.08,
      difficulty: 'MEDIUM',
      hint: 'Read the chalkboard',
      drawA(ctx, w, h) {
        ctx.fillStyle = '#e0e0c0';
        ctx.font = `bold ${Math.round(w * 0.04)}px Arial`;
        ctx.textAlign = 'center';
        ctx.fillText('LATTE', w * 0.175, h * 0.38);
        ctx.font = `${Math.round(w * 0.03)}px Arial`;
        ctx.fillText('$4.50', w * 0.175, h * 0.43);
      },
      drawB(ctx, w, h) {
        ctx.fillStyle = '#e0e0c0';
        ctx.font = `bold ${Math.round(w * 0.04)}px Arial`;
        ctx.textAlign = 'center';
        ctx.fillText('MOCHA', w * 0.175, h * 0.38);
        ctx.font = `${Math.round(w * 0.03)}px Arial`;
        ctx.fillText('$5.00', w * 0.175, h * 0.43);
      },
    },
    {
      cx: 0.12, cy: 0.17, radius: 0.06,
      difficulty: 'EASY',
      hint: 'Look at the shelf',
      drawA(ctx, w, h) {
        ctx.fillStyle = '#cc6633';
        ctx.fillRect(w * 0.09, h * 0.15, w * 0.06, h * 0.05);
        ctx.fillStyle = '#228b22';
        ctx.beginPath();
        ctx.arc(w * 0.12, h * 0.13, w * 0.04, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2ea82e';
        ctx.beginPath();
        ctx.arc(w * 0.105, h * 0.11, w * 0.025, 0, Math.PI * 2);
        ctx.fill();
      },
      drawB() { /* absent */ },
    },
    {
      cx: 0.85, cy: 0.15, radius: 0.07,
      difficulty: 'HARD',
      hint: 'Look outside the window',
      drawA(ctx, w, h) {
        ctx.fillStyle = '#ffd700';
        ctx.beginPath();
        ctx.arc(w * 0.85, h * 0.15, w * 0.035, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffd700';
        ctx.lineWidth = 2;
        for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
          ctx.beginPath();
          ctx.moveTo(w * 0.85 + Math.cos(a) * w * 0.04, h * 0.15 + Math.sin(a) * w * 0.04);
          ctx.lineTo(w * 0.85 + Math.cos(a) * w * 0.055, h * 0.15 + Math.sin(a) * w * 0.055);
          ctx.stroke();
        }
      },
      drawB(ctx, w, h) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(w * 0.83, h * 0.15, w * 0.03, 0, Math.PI * 2);
        ctx.arc(w * 0.86, h * 0.14, w * 0.035, 0, Math.PI * 2);
        ctx.arc(w * 0.89, h * 0.155, w * 0.025, 0, Math.PI * 2);
        ctx.fill();
      },
    },
    {
      cx: 0.65, cy: 0.52, radius: 0.06,
      difficulty: 'MEDIUM',
      hint: 'Check the table items',
      drawA(ctx, w, h) {
        ctx.fillStyle = '#f0f0f0';
        ctx.beginPath();
        ctx.ellipse(w * 0.65, h * 0.535, w * 0.045, h * 0.015, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#daa520';
        ctx.beginPath();
        ctx.moveTo(w * 0.62, h * 0.53);
        ctx.quadraticCurveTo(w * 0.65, h * 0.5, w * 0.68, h * 0.53);
        ctx.quadraticCurveTo(w * 0.65, h * 0.52, w * 0.62, h * 0.53);
        ctx.fill();
        ctx.strokeStyle = '#b8860b';
        ctx.lineWidth = 1;
        ctx.stroke();
      },
      drawB(ctx, w, h) {
        ctx.fillStyle = '#f0f0f0';
        ctx.beginPath();
        ctx.ellipse(w * 0.65, h * 0.535, w * 0.045, h * 0.015, 0, 0, Math.PI * 2);
        ctx.fill();
      },
    },
  ];

  return { drawBase, differences };
}

// Level 2: Library — harder, subtler differences with smaller hotspots
function createLibrarySceneData() {
  function drawBase(ctx, w, h) {
    // Dark wood panelled wall
    ctx.fillStyle = '#3e2723';
    ctx.fillRect(0, 0, w, h);

    // Wainscoting (lower wall)
    ctx.fillStyle = '#4e342e';
    ctx.fillRect(0, h * 0.6, w, h * 0.4);
    ctx.strokeStyle = '#5d4037';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, h * 0.6); ctx.lineTo(w, h * 0.6); ctx.stroke();

    // Carpet
    ctx.fillStyle = '#800020';
    ctx.fillRect(w * 0.1, h * 0.85, w * 0.8, h * 0.15);
    ctx.strokeStyle = '#a0002e';
    ctx.lineWidth = 2;
    ctx.strokeRect(w * 0.12, h * 0.87, w * 0.76, h * 0.11);
    // Carpet pattern - diamond border
    ctx.strokeStyle = '#c0a050';
    ctx.lineWidth = 1;
    ctx.strokeRect(w * 0.14, h * 0.89, w * 0.72, h * 0.07);

    // Large bookshelf (left side, floor to ceiling)
    ctx.fillStyle = '#5d4037';
    ctx.fillRect(w * 0.02, h * 0.02, w * 0.35, h * 0.78);
    // Shelf dividers
    ctx.fillStyle = '#4e342e';
    for (let i = 0; i < 5; i++) {
      const y = h * 0.02 + i * (h * 0.16);
      ctx.fillRect(w * 0.02, y, w * 0.35, h * 0.015);
    }
    // Books on shelves
    const bookColors = ['#c0392b', '#2980b9', '#27ae60', '#8e44ad', '#d35400', '#2c3e50', '#16a085', '#e74c3c'];
    for (let row = 0; row < 4; row++) {
      const shelfY = h * 0.035 + row * (h * 0.16);
      let bx = w * 0.03;
      for (let b = 0; b < 8; b++) {
        const hash = ((row * 8 + b) * 2654435761 >>> 0) / 4294967296;
        const bw = w * 0.03 + hash * w * 0.01;
        const bh = h * 0.12 + ((hash * 7.3) % 1) * h * 0.03;
        ctx.fillStyle = bookColors[(row * 8 + b) % bookColors.length];
        ctx.fillRect(bx, shelfY + (h * 0.145 - bh), bw, bh);
        bx += bw + w * 0.003;
      }
    }

    // Fireplace (center-right)
    ctx.fillStyle = '#6d4c41';
    ctx.fillRect(w * 0.55, h * 0.35, w * 0.3, h * 0.45);
    ctx.fillStyle = '#3e2723';
    ctx.fillRect(w * 0.58, h * 0.4, w * 0.24, h * 0.35);
    // Mantle
    ctx.fillStyle = '#795548';
    ctx.fillRect(w * 0.52, h * 0.33, w * 0.36, h * 0.04);
    // Fire glow
    ctx.fillStyle = '#ff6f00';
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    ctx.moveTo(w * 0.62, h * 0.75);
    ctx.quadraticCurveTo(w * 0.7, h * 0.5, w * 0.78, h * 0.75);
    ctx.fill();
    ctx.fillStyle = '#ffab00';
    ctx.beginPath();
    ctx.moveTo(w * 0.65, h * 0.75);
    ctx.quadraticCurveTo(w * 0.7, h * 0.55, w * 0.75, h * 0.75);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Reading desk (bottom center-left)
    ctx.fillStyle = '#5d4037';
    ctx.fillRect(w * 0.35, h * 0.7, w * 0.2, h * 0.04);
    ctx.fillRect(w * 0.38, h * 0.74, w * 0.03, h * 0.11);
    ctx.fillRect(w * 0.49, h * 0.74, w * 0.03, h * 0.11);

    // Open book on desk
    ctx.fillStyle = '#f5f5dc';
    ctx.fillRect(w * 0.37, h * 0.66, w * 0.08, h * 0.05);
    ctx.fillRect(w * 0.455, h * 0.66, w * 0.08, h * 0.05);
    ctx.strokeStyle = '#8b7355';
    ctx.lineWidth = 1;
    ctx.strokeRect(w * 0.37, h * 0.66, w * 0.08, h * 0.05);
    ctx.strokeRect(w * 0.455, h * 0.66, w * 0.08, h * 0.05);
    // Text lines
    ctx.strokeStyle = '#c0b090';
    for (let i = 0; i < 3; i++) {
      const ly = h * 0.67 + i * h * 0.012;
      ctx.beginPath(); ctx.moveTo(w * 0.38, ly); ctx.lineTo(w * 0.44, ly); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(w * 0.465, ly); ctx.lineTo(w * 0.525, ly); ctx.stroke();
    }

    // Portrait frame above fireplace
    ctx.fillStyle = '#8d6e63';
    ctx.fillRect(w * 0.62, h * 0.08, w * 0.16, h * 0.22);
    ctx.fillStyle = '#3e2723';
    ctx.fillRect(w * 0.635, h * 0.095, w * 0.13, h * 0.19);
    // Silhouette in portrait
    ctx.fillStyle = '#5d4037';
    ctx.beginPath();
    ctx.arc(w * 0.7, h * 0.16, w * 0.03, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(w * 0.67, h * 0.19, w * 0.06, h * 0.08);

    // Desk lamp
    ctx.fillStyle = '#b8860b';
    ctx.fillRect(w * 0.54, h * 0.64, w * 0.015, h * 0.06);
    ctx.fillStyle = '#daa520';
    ctx.beginPath();
    ctx.moveTo(w * 0.52, h * 0.64);
    ctx.lineTo(w * 0.575, h * 0.64);
    ctx.lineTo(w * 0.555, h * 0.6);
    ctx.lineTo(w * 0.54, h * 0.6);
    ctx.closePath();
    ctx.fill();

    // Globe on mantle
    ctx.fillStyle = '#4a90d9';
    ctx.beginPath();
    ctx.arc(w * 0.57, h * 0.28, w * 0.025, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3a7bc8';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(w * 0.57, h * 0.28, w * 0.025, w * 0.01, 0.3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#6d4c41';
    ctx.fillRect(w * 0.565, h * 0.305, w * 0.01, h * 0.02);
  }

  const differences = [
    {
      // Missing book spine — one book removed from shelf row 2
      cx: 0.18, cy: 0.27, radius: 0.04,
      difficulty: 'HARD',
      hint: 'Count the books on the second shelf',
      drawA(ctx, w, h) {
        // Extra book spine
        ctx.fillStyle = '#f39c12';
        ctx.fillRect(w * 0.165, h * 0.215, w * 0.035, h * 0.13);
        ctx.strokeStyle = '#e67e22';
        ctx.lineWidth = 1;
        ctx.strokeRect(w * 0.165, h * 0.215, w * 0.035, h * 0.13);
      },
      drawB() { /* book missing */ },
    },
    {
      // Clock on mantle — different time (hands at different angles)
      cx: 0.82, cy: 0.28, radius: 0.04,
      difficulty: 'HARD',
      hint: 'What time is it on the mantle?',
      drawA(ctx, w, h) {
        // Clock face
        ctx.fillStyle = '#faf8f0';
        ctx.beginPath();
        ctx.arc(w * 0.82, h * 0.28, w * 0.022, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#5d4037';
        ctx.lineWidth = 2;
        ctx.stroke();
        // Hands at 3:00
        ctx.strokeStyle = '#1a1a1a';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(w * 0.82, h * 0.28); ctx.lineTo(w * 0.84, h * 0.28); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(w * 0.82, h * 0.28); ctx.lineTo(w * 0.82, h * 0.26); ctx.stroke();
      },
      drawB(ctx, w, h) {
        // Clock face
        ctx.fillStyle = '#faf8f0';
        ctx.beginPath();
        ctx.arc(w * 0.82, h * 0.28, w * 0.022, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#5d4037';
        ctx.lineWidth = 2;
        ctx.stroke();
        // Hands at 9:00
        ctx.strokeStyle = '#1a1a1a';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(w * 0.82, h * 0.28); ctx.lineTo(w * 0.80, h * 0.28); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(w * 0.82, h * 0.28); ctx.lineTo(w * 0.82, h * 0.26); ctx.stroke();
      },
    },
    {
      // Desk lamp shade color change (gold → green)
      cx: 0.548, cy: 0.62, radius: 0.035,
      difficulty: 'MEDIUM',
      hint: 'Check the lamp on the desk',
      drawA(ctx, w, h) {
        // Warm glow under lamp
        ctx.fillStyle = '#fff3cd';
        ctx.globalAlpha = 0.3;
        ctx.beginPath();
        ctx.ellipse(w * 0.548, h * 0.66, w * 0.03, h * 0.015, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      },
      drawB(ctx, w, h) {
        // Lamp shade recolored green (drawn over base)
        ctx.fillStyle = '#2e7d32';
        ctx.beginPath();
        ctx.moveTo(w * 0.52, h * 0.64);
        ctx.lineTo(w * 0.575, h * 0.64);
        ctx.lineTo(w * 0.555, h * 0.6);
        ctx.lineTo(w * 0.54, h * 0.6);
        ctx.closePath();
        ctx.fill();
      },
    },
    {
      // Portrait silhouette missing
      cx: 0.7, cy: 0.18, radius: 0.045,
      difficulty: 'MEDIUM',
      hint: 'Look at the portrait',
      drawA() { /* silhouette already in base */ },
      drawB(ctx, w, h) {
        // Paint over the silhouette with background color
        ctx.fillStyle = '#3e2723';
        ctx.beginPath();
        ctx.arc(w * 0.7, h * 0.16, w * 0.032, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(w * 0.668, h * 0.19, w * 0.064, h * 0.085);
      },
    },
    {
      // Carpet pattern — border color change (gold → same as carpet, invisible)
      cx: 0.5, cy: 0.925, radius: 0.04,
      difficulty: 'HARD',
      hint: 'Examine the carpet border',
      drawA() { /* gold border in base */ },
      drawB(ctx, w, h) {
        // Redraw carpet border in carpet color (hiding it)
        ctx.strokeStyle = '#800020';
        ctx.lineWidth = 1;
        ctx.strokeRect(w * 0.14, h * 0.89, w * 0.72, h * 0.07);
      },
    },
  ];

  return { drawBase, differences };
}

// Simple seeded PRNG (mulberry32) for deterministic scenes
function seededRandom(seed) {
  let s = seed | 0;
  return function () {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Level 3: Night cityscape — hardest, very subtle differences
function createCityscapeSceneData() {
  function drawBase(ctx, w, h) {
    const rand = seededRandom(42);
    // Night sky gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.5);
    skyGrad.addColorStop(0, '#0a0a2e');
    skyGrad.addColorStop(1, '#1a1a4e');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h * 0.5);

    // Stars
    ctx.fillStyle = '#ffffff';
    const starPositions = [
      [0.1, 0.05], [0.25, 0.12], [0.4, 0.03], [0.55, 0.08], [0.7, 0.15],
      [0.85, 0.04], [0.15, 0.18], [0.35, 0.2], [0.6, 0.22], [0.78, 0.1],
      [0.05, 0.25], [0.3, 0.06], [0.5, 0.16], [0.65, 0.05], [0.9, 0.2],
      [0.2, 0.08], [0.45, 0.14], [0.75, 0.02], [0.88, 0.12], [0.12, 0.22],
    ];
    for (const [sx, sy] of starPositions) {
      const size = 1 + ((sx * 1000 + sy * 777) % 1.5);
      ctx.beginPath();
      ctx.arc(w * sx, h * sy, size, 0, Math.PI * 2);
      ctx.fill();
    }

    // Moon
    ctx.fillStyle = '#e8e0d0';
    ctx.beginPath();
    ctx.arc(w * 0.82, h * 0.1, w * 0.04, 0, Math.PI * 2);
    ctx.fill();
    // Moon craters
    ctx.fillStyle = '#d0c8b8';
    ctx.beginPath(); ctx.arc(w * 0.81, h * 0.09, w * 0.008, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(w * 0.835, h * 0.11, w * 0.006, 0, Math.PI * 2); ctx.fill();

    // City skyline — buildings
    const buildings = [
      { x: 0.0, bw: 0.08, bh: 0.25 },
      { x: 0.07, bw: 0.06, bh: 0.35 },
      { x: 0.12, bw: 0.1, bh: 0.2 },
      { x: 0.21, bw: 0.05, bh: 0.42 },
      { x: 0.25, bw: 0.08, bh: 0.3 },
      { x: 0.32, bw: 0.07, bh: 0.38 },
      { x: 0.38, bw: 0.06, bh: 0.28 },
      { x: 0.43, bw: 0.09, bh: 0.45 },
      { x: 0.51, bw: 0.05, bh: 0.32 },
      { x: 0.55, bw: 0.08, bh: 0.22 },
      { x: 0.62, bw: 0.06, bh: 0.4 },
      { x: 0.67, bw: 0.1, bh: 0.26 },
      { x: 0.76, bw: 0.05, bh: 0.36 },
      { x: 0.8, bw: 0.08, bh: 0.3 },
      { x: 0.87, bw: 0.06, bh: 0.2 },
      { x: 0.92, bw: 0.09, bh: 0.33 },
    ];

    for (const b of buildings) {
      const bx = w * b.x;
      const by = h * 0.5 - h * b.bh;
      const bWidth = w * b.bw;
      const bHeight = h * b.bh;

      // Building body
      ctx.fillStyle = `rgb(${25 + Math.floor(rand() * 20)}, ${25 + Math.floor(rand() * 20)}, ${40 + Math.floor(rand() * 25)})`;
      ctx.fillRect(bx, by, bWidth, bHeight);

      // Windows — grid pattern
      const winSize = w * 0.008;
      const winGap = w * 0.014;
      ctx.fillStyle = '#ffcc44';
      for (let wy = by + winGap; wy < by + bHeight - winGap; wy += winGap) {
        for (let wx = bx + winGap * 0.7; wx < bx + bWidth - winGap * 0.5; wx += winGap) {
          if (rand() > 0.35) {
            ctx.globalAlpha = 0.5 + rand() * 0.5;
            ctx.fillRect(wx, wy, winSize, winSize);
          }
        }
      }
      ctx.globalAlpha = 1;
    }

    // River / water at bottom
    ctx.fillStyle = '#0d1b3e';
    ctx.fillRect(0, h * 0.75, w, h * 0.25);
    // Water reflections
    ctx.strokeStyle = '#1a3a6e';
    ctx.lineWidth = 1;
    for (let i = 0; i < 12; i++) {
      const ry = h * 0.76 + rand() * h * 0.22;
      const rx = rand() * w;
      const rLen = w * 0.03 + rand() * w * 0.06;
      ctx.globalAlpha = 0.3 + rand() * 0.3;
      ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx + rLen, ry); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // Shimmer reflections of lights
    ctx.fillStyle = '#ffcc44';
    ctx.globalAlpha = 0.15;
    for (let i = 0; i < 8; i++) {
      const rx = w * 0.05 + rand() * w * 0.9;
      ctx.fillRect(rx, h * 0.77, w * 0.006, h * 0.2);
    }
    ctx.globalAlpha = 1;

    // Bridge
    ctx.fillStyle = '#2a2a3a';
    ctx.fillRect(w * 0.15, h * 0.72, w * 0.7, h * 0.04);
    // Bridge cables
    ctx.strokeStyle = '#4a4a6a';
    ctx.lineWidth = 1;
    for (let i = 0; i < 6; i++) {
      const cx = w * 0.2 + i * w * 0.1;
      ctx.beginPath();
      ctx.moveTo(cx, h * 0.72);
      ctx.quadraticCurveTo(cx + w * 0.05, h * 0.65, cx + w * 0.1, h * 0.72);
      ctx.stroke();
    }
    // Bridge pillars
    ctx.fillStyle = '#3a3a4a';
    ctx.fillRect(w * 0.25, h * 0.62, w * 0.02, h * 0.14);
    ctx.fillRect(w * 0.55, h * 0.62, w * 0.02, h * 0.14);
    ctx.fillRect(w * 0.73, h * 0.62, w * 0.02, h * 0.14);

    // Billboard on tall building
    ctx.fillStyle = '#220033';
    ctx.fillRect(w * 0.44, h * 0.08, w * 0.07, h * 0.05);
    ctx.strokeStyle = '#ff00ff';
    ctx.lineWidth = 1;
    ctx.strokeRect(w * 0.44, h * 0.08, w * 0.07, h * 0.05);
    ctx.fillStyle = '#ff44aa';
    ctx.font = `bold ${Math.round(w * 0.02)}px Arial`;
    ctx.textAlign = 'center';
    ctx.fillText('NEON', w * 0.475, h * 0.11);

    // Antenna on a building
    ctx.strokeStyle = '#666688';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w * 0.235, h * 0.08);
    ctx.lineTo(w * 0.235, h * 0.04);
    ctx.stroke();
    // Blinking red light
    ctx.fillStyle = '#ff0000';
    ctx.beginPath();
    ctx.arc(w * 0.235, h * 0.04, w * 0.005, 0, Math.PI * 2);
    ctx.fill();
  }

  const differences = [
    {
      // Moon phase change — full moon vs crescent
      cx: 0.82, cy: 0.1, radius: 0.045,
      difficulty: 'HARD',
      hint: 'Look at the moon carefully',
      drawA() { /* full moon in base */ },
      drawB(ctx, w, h) {
        // Bite out of moon to make crescent
        ctx.fillStyle = '#0a0a2e';
        ctx.beginPath();
        ctx.arc(w * 0.84, h * 0.095, w * 0.035, 0, Math.PI * 2);
        ctx.fill();
      },
    },
    {
      // Antenna light color — red vs green (tiny, hard to spot)
      cx: 0.235, cy: 0.04, radius: 0.025,
      difficulty: 'HARD',
      hint: 'Check the rooftop antenna',
      drawA() { /* red light in base */ },
      drawB(ctx, w, h) {
        // Paint over red with sky color, then draw green
        ctx.fillStyle = '#0a0a2e';
        ctx.beginPath();
        ctx.arc(w * 0.235, h * 0.04, w * 0.007, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#00ff44';
        ctx.beginPath();
        ctx.arc(w * 0.235, h * 0.04, w * 0.005, 0, Math.PI * 2);
        ctx.fill();
      },
    },
    {
      // Billboard text different
      cx: 0.475, cy: 0.1, radius: 0.04,
      difficulty: 'MEDIUM',
      hint: 'Read the billboard sign',
      drawA() { /* "NEON" in base */ },
      drawB(ctx, w, h) {
        // Repaint billboard with different text
        ctx.fillStyle = '#220033';
        ctx.fillRect(w * 0.44, h * 0.08, w * 0.07, h * 0.05);
        ctx.strokeStyle = '#ff00ff';
        ctx.lineWidth = 1;
        ctx.strokeRect(w * 0.44, h * 0.08, w * 0.07, h * 0.05);
        ctx.fillStyle = '#44aaff';
        ctx.font = `bold ${Math.round(w * 0.02)}px Arial`;
        ctx.textAlign = 'center';
        ctx.fillText('GLOW', w * 0.475, h * 0.11);
      },
    },
    {
      // Extra bridge pillar missing
      cx: 0.74, cy: 0.69, radius: 0.035,
      difficulty: 'HARD',
      hint: 'Count the bridge pillars',
      drawA() { /* third pillar in base */ },
      drawB(ctx, w, h) {
        // Erase the rightmost bridge pillar
        ctx.fillStyle = '#0d1b3e';
        ctx.fillRect(w * 0.725, h * 0.62, w * 0.03, h * 0.1);
        // Redraw bridge surface over gap
        ctx.fillStyle = '#2a2a3a';
        ctx.fillRect(w * 0.725, h * 0.72, w * 0.03, h * 0.04);
      },
    },
    {
      // Extra star / missing star (one bright star present in A, absent in B)
      cx: 0.5, cy: 0.16, radius: 0.03,
      difficulty: 'HARD',
      hint: 'Look at the stars between buildings',
      drawA(ctx, w, h) {
        // Bright star with glow
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = 0.4;
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 0.16, w * 0.01, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 0.16, w * 0.004, 0, Math.PI * 2);
        ctx.fill();
      },
      drawB() { /* star absent */ },
    },
  ];

  return { drawBase, differences };
}

const LEVEL_SCENES = [createCafeSceneData, createLibrarySceneData, createCityscapeSceneData];
const LEVEL_TIME = [60, 50, 45]; // less time each level

// --- FindDiffGame class ---

export class FindDiffGame {
  constructor(scene) {
    this.scene = scene;
    this.state = STATE.WAITING;
    this._objects = [];

    // Level tracking
    this.currentLevel = 0;
    this.totalScore = 0;

    // Game state
    this.score = 0;
    this.timeRemaining = LEVEL_TIME[0];
    this.differencesFound = 0;
    this.consecutiveFinds = 0;
    this.lastFindTime = -999;
    this.multiplier = 1;
    this.wrongAttempts = 0;
    this.elapsedTime = 0;

    // Gaze
    this.gazeOrigin = new THREE.Vector3();
    this.gazeDir = new THREE.Vector3();
    this.hasGaze = false;
    this._gazeUV = { u: 0, v: 0, scene: null };

    // Pinch
    this.isPinching = false;
    this.wasPinching = false;

    // Dirty flags — redraw each scene canvas at most once per frame
    this._needsRedrawA = false;
    this._needsRedrawB = false;

    // Found highlight animations
    this._foundAnims = []; // { diffIdx, timer }

    // Flash text
    this.flashText = '';
    this.flashTimer = 0;
    this.flashColor = '#ffffff';

    // Scene positioning
    this._scenesPositioned = false;

    // Temp vectors
    this._tmpVec = new THREE.Vector3();
    this._tmpVec2 = new THREE.Vector3();
    this._tmpVec3 = new THREE.Vector3();

    // Raycaster
    this.raycaster = new THREE.Raycaster();

    // Load scene data
    this.sceneData = LEVEL_SCENES[0]();
    this.foundMask = new Array(TOTAL_DIFFERENCES).fill(false);

    // Build 3D objects
    this._buildSceneQuads();
    this._buildParticles();
    this._buildHUD();
    this._buildGazeCursor();

    // Draw initial scenes
    this._drawScene('A');
    this._drawScene('B');
    this._updateHUD();
  }

  // --- Scene quads ---

  _buildSceneQuads() {
    const halfGap = SCENE_GAP / 2;
    const geo = new THREE.PlaneGeometry(SCENE_SIZE, SCENE_SIZE);

    // Scene A (left)
    this.canvasA = document.createElement('canvas');
    this.canvasA.width = CANVAS_RES;
    this.canvasA.height = CANVAS_RES;
    this.ctxA = this.canvasA.getContext('2d');
    this.textureA = new THREE.CanvasTexture(this.canvasA);
    this.quadA = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      map: this.textureA, transparent: true,
    }));
    this.quadA.position.set(-(SCENE_SIZE / 2 + halfGap), SCENE_Y_OFFSET, -SCENE_DISTANCE);
    this.quadA.userData._findDiffScene = 'A';
    this.scene.add(this.quadA);
    this._objects.push(this.quadA);

    // Scene B (right)
    this.canvasB = document.createElement('canvas');
    this.canvasB.width = CANVAS_RES;
    this.canvasB.height = CANVAS_RES;
    this.ctxB = this.canvasB.getContext('2d');
    this.textureB = new THREE.CanvasTexture(this.canvasB);
    this.quadB = new THREE.Mesh(geo.clone(), new THREE.MeshBasicMaterial({
      map: this.textureB, transparent: true,
    }));
    this.quadB.position.set(SCENE_SIZE / 2 + halfGap, SCENE_Y_OFFSET, -SCENE_DISTANCE);
    this.quadB.userData._findDiffScene = 'B';
    this.scene.add(this.quadB);
    this._objects.push(this.quadB);

    // Scene frames (subtle border)
    const frameMat = new THREE.MeshBasicMaterial({ color: 0xfaf8f5 });
    for (const quad of [this.quadA, this.quadB]) {
      const s = SCENE_SIZE;
      const t = 0.005;
      const bars = [
        [s + t * 2, t, 0, s / 2 + t / 2],
        [s + t * 2, t, 0, -(s / 2 + t / 2)],
        [t, s + t * 2, -(s / 2 + t / 2), 0],
        [t, s + t * 2, s / 2 + t / 2, 0],
      ];
      for (const [bw, bh, bx, by] of bars) {
        const bar = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), frameMat);
        bar.position.set(
          quad.position.x + bx,
          quad.position.y + by,
          quad.position.z + 0.001,
        );
        this.scene.add(bar);
        this._objects.push(bar);
      }
    }
  }

  _positionScenes(frame, refSpace) {
    if (this._scenesPositioned || !frame || !refSpace) return;
    const viewerPose = frame.getViewerPose(refSpace);
    if (!viewerPose) return;

    const m = viewerPose.transform.matrix;
    const headX = m[12], headY = m[13], headZ = m[14];
    // Forward = -Z column (negated)
    let fx = -m[8], fy = -m[9], fz = -m[10];
    const fLen = Math.sqrt(fx * fx + fy * fy + fz * fz);
    if (fLen > 0.001) { fx /= fLen; fy /= fLen; fz /= fLen; }
    // Right = X column
    let rx = m[0], ry = m[1], rz = m[2];
    const rLen = Math.sqrt(rx * rx + ry * ry + rz * rz);
    if (rLen > 0.001) { rx /= rLen; ry /= rLen; rz /= rLen; }

    // Center point ahead of user
    const cx = headX + fx * SCENE_DISTANCE;
    const cy = headY + fy * SCENE_DISTANCE;
    const cz = headZ + fz * SCENE_DISTANCE;

    const offset = SCENE_SIZE / 2 + SCENE_GAP / 2;

    this.quadA.position.set(
      cx - rx * offset, cy - ry * offset, cz - rz * offset,
    );
    this.quadB.position.set(
      cx + rx * offset, cy + ry * offset, cz + rz * offset,
    );

    // Make quads face the user
    this.quadA.lookAt(headX, headY, headZ);
    this.quadB.lookAt(headX, headY, headZ);

    // Reposition frame bars
    let frameIdx = 0;
    for (const quad of [this.quadA, this.quadB]) {
      const s = SCENE_SIZE;
      const t = 0.005;
      const bars = [
        [0, s / 2 + t / 2],
        [0, -(s / 2 + t / 2)],
        [-(s / 2 + t / 2), 0],
        [s / 2 + t / 2, 0],
      ];
      for (const [bx, by] of bars) {
        // Frame bars start at index 2 in _objects (after quadA, quadB)
        const bar = this._objects[2 + frameIdx];
        if (bar) {
          // Get quad's world position and orientation, offset locally
          const localOffset = new THREE.Vector3(bx, by, 0.001);
          localOffset.applyQuaternion(quad.quaternion);
          bar.position.copy(quad.position).add(localOffset);
          bar.quaternion.copy(quad.quaternion);
        }
        frameIdx++;
      }
    }

    // Reposition HUD above scenes
    const hudOffset = SCENE_SIZE / 2 + 0.12;
    this.hud.position.set(cx, cy + hudOffset, cz);
    this.hud.quaternion.copy(this.quadA.quaternion);

    this._scenesPositioned = true;
  }

  _drawScene(which) {
    const ctx = which === 'A' ? this.ctxA : this.ctxB;
    const w = CANVAS_RES;
    const h = CANVAS_RES;
    const data = this.sceneData;

    data.drawBase(ctx, w, h);

    for (let i = 0; i < data.differences.length; i++) {
      const diff = data.differences[i];
      if (which === 'A') {
        diff.drawA(ctx, w, h);
      } else {
        diff.drawB(ctx, w, h);
      }

      // Found marker
      if (this.foundMask[i]) {
        // Check for active animation
        const anim = this._foundAnims.find(a => a.diffIdx === i);
        const t = anim ? anim.timer / FOUND_ANIM_DURATION : 1;

        // Expanding ring that settles into dashed circle
        const animScale = anim ? 1 + (1 - t) * 0.5 : 1; // starts 1.5x, settles to 1x
        const animAlpha = anim ? 0.5 + t * 0.5 : 1; // fades in

        ctx.save();
        ctx.globalAlpha = animAlpha;
        ctx.strokeStyle = '#2dd4bf';
        ctx.lineWidth = anim ? 4 : 3;
        ctx.setLineDash(anim ? [] : [6, 4]);
        ctx.beginPath();
        ctx.arc(diff.cx * w, diff.cy * h, diff.radius * w * animScale, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Checkmark (only after animation)
        if (!anim) {
          ctx.fillStyle = '#2dd4bf';
          ctx.font = `bold ${Math.round(w * 0.04)}px Arial`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('\u2713', diff.cx * w, diff.cy * h);
        }
        ctx.restore();
      }
    }

    if (which === 'A') this.textureA.needsUpdate = true;
    else this.textureB.needsUpdate = true;
  }

  // --- Particles ---

  _buildParticles() {
    this.particles = [];
    const geo = new THREE.BoxGeometry(0.012, 0.012, 0.012);

    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const mesh = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1 }),
      );
      mesh.visible = false;
      this.scene.add(mesh);
      this._objects.push(mesh);
      this.particles.push({
        mesh,
        active: false,
        velocity: new THREE.Vector3(),
        life: 0,
        maxLife: PARTICLE_LIFETIME,
      });
    }
  }

  _spawnParticles(worldPos, color, count) {
    let spawned = 0;
    for (const p of this.particles) {
      if (p.active) continue;
      if (spawned >= count) break;

      p.mesh.position.copy(worldPos);
      p.mesh.material.color.setStyle(color);
      p.mesh.material.opacity = 1;
      p.mesh.scale.set(1, 1, 1);
      p.velocity.set(
        (Math.random() - 0.5) * 2,
        (Math.random() - 0.5) * 2 + 0.5,
        (Math.random() - 0.5) * 2,
      );
      p.life = PARTICLE_LIFETIME;
      p.maxLife = PARTICLE_LIFETIME;
      p.active = true;
      p.mesh.visible = true;
      spawned++;
    }
  }

  _spawnParticlesAtUV(which, cu, cv, color, count) {
    const quad = which === 'A' ? this.quadA : this.quadB;
    // Convert UV to local position on quad, then to world
    this._tmpVec3.set((cu - 0.5) * SCENE_SIZE, (0.5 - cv) * SCENE_SIZE, 0.02);
    this._tmpVec3.applyQuaternion(quad.quaternion);
    this._tmpVec3.add(quad.position);
    this._spawnParticles(this._tmpVec3, color, count);
  }

  _updateParticles(dt) {
    for (const p of this.particles) {
      if (!p.active) continue;

      p.velocity.y += PARTICLE_GRAVITY * dt;
      p.mesh.position.x += p.velocity.x * dt;
      p.mesh.position.y += p.velocity.y * dt;
      p.mesh.position.z += p.velocity.z * dt;

      p.life -= dt;
      const t = Math.max(0, p.life / p.maxLife);
      p.mesh.scale.setScalar(t);
      p.mesh.material.opacity = t;

      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
      }
    }
  }

  // --- Gaze cursor ---

  _buildGazeCursor() {
    this.gazeCursor = new THREE.Mesh(
      new THREE.SphereGeometry(0.006, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xffd93d, transparent: true, opacity: 0.7 }),
    );
    this.gazeCursor.visible = false;
    this.scene.add(this.gazeCursor);
    this._objects.push(this.gazeCursor);
  }

  // --- HUD (world-locked plane, not sprite) ---

  _buildHUD() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    this.hudCanvas = canvas;
    this.hudCtx = canvas.getContext('2d');

    this.hudTexture = new THREE.CanvasTexture(canvas);

    this.hud = new THREE.Mesh(
      new THREE.PlaneGeometry(0.6, 0.15),
      new THREE.MeshBasicMaterial({ map: this.hudTexture, transparent: true }),
    );
    this.hud.position.set(0, SCENE_Y_OFFSET + SCENE_SIZE / 2 + 0.12, -SCENE_DISTANCE + 0.01);
    this.scene.add(this.hud);
    this._objects.push(this.hud);
  }

  _updateHUD() {
    const ctx = this.hudCtx;
    if (!ctx) return;
    ctx.clearRect(0, 0, 512, 128);

    // Background
    ctx.fillStyle = 'rgba(26, 29, 46, 0.85)';
    _roundRect(ctx, 4, 4, 504, 120, 12);
    ctx.fill();

    // Border color based on timer state
    const borderColor = this.state === STATE.PLAYING && this.timeRemaining < 15
      ? (this.timeRemaining < 5 ? '#ff4444' : '#ff9f43')
      : '#7c9cbf';
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 2;
    _roundRect(ctx, 4, 4, 504, 120, 12);
    ctx.stroke();

    ctx.textBaseline = 'middle';

    const levelNames = ['Cafe', 'Library', 'Cityscape'];
    const levelLabel = `Level ${this.currentLevel + 1}: ${levelNames[this.currentLevel] || '???'}`;

    if (this.state === STATE.WAITING) {
      ctx.font = 'bold 28px Arial';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd93d';
      ctx.fillText(`${levelLabel} — Pinch to Start!`, 256, 45);
      ctx.font = '20px Arial';
      ctx.fillStyle = '#b8c5d6';
      ctx.fillText('Look at a difference, then pinch', 256, 85);
    } else if (this.state === STATE.LEVEL_COMPLETE) {
      ctx.font = 'bold 32px Arial';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#2dd4bf';
      const isLastLevel = this.currentLevel >= LEVEL_SCENES.length - 1;
      ctx.fillText(isLastLevel ? 'ALL LEVELS COMPLETE!' : 'LEVEL COMPLETE!', 256, 40);
      ctx.font = 'bold 22px Arial';
      ctx.fillStyle = '#ffd93d';
      const nextLabel = isLastLevel ? 'Pinch to restart' : 'Pinch for next level';
      ctx.fillText(`Score: ${this.score}  |  ${nextLabel}`, 256, 85);
    } else if (this.state === STATE.LEVEL_FAILED) {
      ctx.font = 'bold 36px Arial';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ff8c7a';
      ctx.fillText('TIME\'S UP!', 256, 40);
      ctx.font = '22px Arial';
      ctx.fillStyle = '#b8c5d6';
      ctx.fillText(`Found ${this.differencesFound}/${TOTAL_DIFFERENCES} | Score: ${this.score} | Pinch to retry`, 256, 85);
    } else {
      // --- Playing HUD ---

      // Timer ring (circular progress, left side)
      const ringCx = 50, ringCy = 52, ringR = 28;
      const progress = Math.min(1, Math.max(0, this.timeRemaining / BASE_TIME));
      const ringColor = this.timeRemaining < 5 ? '#ff4444'
        : this.timeRemaining < 15 ? '#ff9f43'
          : '#7c9cbf';

      // Ring background
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(ringCx, ringCy, ringR, 0, Math.PI * 2);
      ctx.stroke();

      // Ring progress
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(ringCx, ringCy, ringR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
      ctx.stroke();
      ctx.lineCap = 'butt';

      // Pulse effect when low
      if (this.timeRemaining < 15) {
        const pulse = Math.sin(this.elapsedTime * (this.timeRemaining < 5 ? 12 : 6));
        if (pulse > 0) {
          ctx.strokeStyle = ringColor;
          ctx.lineWidth = 2;
          ctx.globalAlpha = pulse * 0.4;
          ctx.beginPath();
          ctx.arc(ringCx, ringCy, ringR + 4, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }

      // Timer text inside ring
      ctx.font = 'bold 22px Arial';
      ctx.textAlign = 'center';
      ctx.fillStyle = ringColor;
      ctx.fillText(`${Math.ceil(this.timeRemaining)}`, ringCx, ringCy + 2);

      // Level label
      ctx.font = '13px Arial';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#7c9cbf';
      ctx.fillText(levelLabel, 230, 18);

      // Score (center)
      ctx.font = 'bold 30px Arial';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#faf8f5';
      ctx.fillText(`${this.score}`, 230, 45);

      // Multiplier badge
      if (this.multiplier > 1) {
        ctx.font = 'bold 20px Arial';
        ctx.fillStyle = '#ffd93d';
        ctx.fillText(`x${this.multiplier}`, 310, 45);
      }

      // Found counter (right side)
      ctx.font = 'bold 22px Arial';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#2dd4bf';
      let foundStr = '';
      for (let i = 0; i < TOTAL_DIFFERENCES; i++) {
        foundStr += this.foundMask[i] ? '\u2713 ' : '\u25cb ';
      }
      ctx.fillText(foundStr.trim(), 500, 38);

      // "FOUND" label
      ctx.font = '14px Arial';
      ctx.fillStyle = '#b8c5d6';
      ctx.fillText(`${this.differencesFound}/${TOTAL_DIFFERENCES} FOUND`, 480, 58);

      // Flash text
      if (this.flashTimer > 0) {
        ctx.font = 'bold 24px Arial';
        ctx.textAlign = 'center';
        ctx.fillStyle = this.flashColor;
        ctx.globalAlpha = Math.min(1, this.flashTimer * 2);
        ctx.fillText(this.flashText, 256, 100);
        ctx.globalAlpha = 1;
      }
    }

    this.hudTexture.needsUpdate = true;
  }

  // --- Gaze extraction ---

  _extractGaze(frame, refSpace, session) {
    this.hasGaze = false;
    if (!frame || !refSpace || !session) return;

    for (const src of session.inputSources) {
      if (src.targetRayMode === 'gaze') {
        const pose = frame.getPose(src.targetRaySpace, refSpace);
        if (pose) {
          this.hasGaze = true;
          const m = pose.transform.matrix;
          this.gazeOrigin.set(m[12], m[13], m[14]);
          let gdx = -m[8], gdy = -m[9], gdz = -m[10];
          const len = Math.sqrt(gdx * gdx + gdy * gdy + gdz * gdz);
          if (len > 0.001) { gdx /= len; gdy /= len; gdz /= len; }
          this.gazeDir.set(gdx, gdy, gdz);
        }
        break;
      }
    }
  }

  _gazeHitTest() {
    this._gazeUV.scene = null;
    this.gazeCursor.visible = false;
    if (!this.hasGaze) return;

    this.raycaster.set(this.gazeOrigin, this.gazeDir);
    const hits = this.raycaster.intersectObjects([this.quadA, this.quadB]);
    if (hits.length > 0) {
      const hit = hits[0];
      if (hit.uv) {
        this._gazeUV.u = hit.uv.x;
        this._gazeUV.v = 1 - hit.uv.y;
        this._gazeUV.scene = hit.object.userData._findDiffScene;

        this.gazeCursor.position.copy(hit.point);
        this.gazeCursor.position.addScaledVector(
          this.quadA.getWorldDirection(this._tmpVec), 0.005,
        );
        this.gazeCursor.visible = true;
      }
    }
  }

  // --- Input ---

  _detectPinch(hands) {
    if (!hands) return false;
    for (let h = 0; h < hands.length; h++) {
      const hand = hands[h];
      if (!hand || !hand.joints) continue;
      const thumbTip = hand.joints['thumb-tip'];
      const indexTip = hand.joints['index-finger-tip'];
      if (!thumbTip || !indexTip) continue;

      thumbTip.getWorldPosition(this._tmpVec);
      indexTip.getWorldPosition(this._tmpVec2);
      if (this._tmpVec.distanceTo(this._tmpVec2) < PINCH_THRESHOLD) {
        return true;
      }
    }
    return false;
  }

  _checkGazeHit(u, v) {
    let bestDist = Infinity;
    let bestIdx = -1;
    let nearMiss = false;

    for (let i = 0; i < this.sceneData.differences.length; i++) {
      if (this.foundMask[i]) continue;
      const diff = this.sceneData.differences[i];
      const dist = Math.sqrt((u - diff.cx) ** 2 + (v - diff.cy) ** 2);

      if (dist < diff.radius) {
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      } else if (dist < diff.radius + NEAR_MISS_THRESHOLD) {
        nearMiss = true;
      }
    }

    return { hitIdx: bestIdx, nearMiss: bestIdx < 0 && nearMiss };
  }

  // --- Game events ---

  _onCorrectFind(diffIdx, gazeScene) {
    this.foundMask[diffIdx] = true;
    this.differencesFound++;
    this.wrongAttempts = 0;

    const diff = this.sceneData.differences[diffIdx];

    // Score calculation
    let points = BASE_SCORE;
    points += DIFFICULTY_BONUS[diff.difficulty] || 0;

    // Combo
    if (this.elapsedTime - this.lastFindTime < COMBO_WINDOW) {
      this.consecutiveFinds++;
    } else {
      this.consecutiveFinds = 1;
    }
    this.lastFindTime = this.elapsedTime;

    this.multiplier = this.consecutiveFinds >= 3 ? 2
      : this.consecutiveFinds >= 2 ? 1.5 : 1;

    const total = Math.round(points * this.multiplier);
    this.score += total;
    this.timeRemaining += TIME_BONUS;

    if (this.multiplier > 1) {
      this.flashText = `COMBO x${this.multiplier}! +${total} +${TIME_BONUS}s`;
      this.flashColor = '#ffd93d';
    } else {
      this.flashText = `+${total} +${TIME_BONUS}s`;
      this.flashColor = '#2dd4bf';
    }
    this.flashTimer = 1.5;

    // Found highlight animation
    this._foundAnims.push({ diffIdx, timer: 0 });

    // Particles
    const pColor = this.multiplier >= 2 ? '#ffd93d' : '#2dd4bf';
    const pCount = this.multiplier >= 2 ? PARTICLES_COMBO : PARTICLES_PER_HIT;
    this._spawnParticlesAtUV(gazeScene, diff.cx, diff.cy, pColor, pCount);

    // Mark scenes for redraw
    this._needsRedrawA = true;
    this._needsRedrawB = true;

    // Check win
    if (this.differencesFound >= TOTAL_DIFFERENCES) {
      this.state = STATE.LEVEL_COMPLETE;
    }
  }

  _onWrongSelect(nearMiss, gazeScene, u, v) {
    this.wrongAttempts++;
    this.consecutiveFinds = 0;
    this.multiplier = 1;

    const penalty = nearMiss ? 1 : TIME_PENALTY;
    this.timeRemaining -= penalty;

    if (nearMiss) {
      this.flashText = `So close! -${penalty}s`;
      this.flashColor = '#ffd93d';
    } else {
      const msgs = ['Not quite!', 'Keep looking!', 'Try again!'];
      this.flashText = `${msgs[Math.floor(Math.random() * msgs.length)]} -${penalty}s`;
      this.flashColor = '#ff8c7a';
    }
    this.flashTimer = 1.2;

    // Smoke particles at gaze point
    this._spawnParticlesAtUV(
      gazeScene, u, v,
      nearMiss ? '#ffd93d' : '#888888',
      PARTICLES_PER_MISS,
    );

    // Hint after 5 wrong
    if (this.wrongAttempts >= 5) {
      const unfound = this.sceneData.differences.find((_, i) => !this.foundMask[i]);
      if (unfound) {
        this.flashText = `Hint: ${unfound.hint}`;
        this.flashColor = '#b8c5d6';
        this.flashTimer = 2.5;
        this.wrongAttempts = 0;
      }
    }
  }

  _loadLevel(levelIdx) {
    this.state = STATE.WAITING;
    this.score = 0;
    this.timeRemaining = LEVEL_TIME[levelIdx] || BASE_TIME;
    this.differencesFound = 0;
    this.consecutiveFinds = 0;
    this.lastFindTime = -999;
    this.multiplier = 1;
    this.wrongAttempts = 0;
    this.elapsedTime = 0;
    this.foundMask.fill(false);
    this.flashText = '';
    this.flashTimer = 0;
    this._foundAnims = [];
    this._needsRedrawA = false;
    this._needsRedrawB = false;
    this._scenesPositioned = false;

    this.sceneData = LEVEL_SCENES[levelIdx]();

    for (const p of this.particles) {
      p.active = false;
      p.mesh.visible = false;
    }

    this._drawScene('A');
    this._drawScene('B');
    this._updateHUD();
  }

  // --- Main update ---

  update(dt, hands, frame, refSpace, session) {
    if (dt <= 0 || dt > 0.1) return;

    this._extractGaze(frame, refSpace, session);
    this._gazeHitTest();

    this.wasPinching = this.isPinching;
    this.isPinching = this._detectPinch(hands);
    const justPinched = this.isPinching && !this.wasPinching;

    // Flash timer
    if (this.flashTimer > 0) this.flashTimer -= dt;

    // Found animations
    if (this._foundAnims.length > 0) {
      for (let i = this._foundAnims.length - 1; i >= 0; i--) {
        this._foundAnims[i].timer += dt;
        if (this._foundAnims[i].timer >= FOUND_ANIM_DURATION) {
          this._foundAnims.splice(i, 1);
        }
      }
      this._needsRedrawA = true;
      this._needsRedrawB = true;
    }

    // Particles
    this._updateParticles(dt);

    switch (this.state) {
      case STATE.WAITING:
        // Position scenes relative to user on first frame with valid pose
        this._positionScenes(frame, refSpace);
        if (justPinched) {
          this.state = STATE.PLAYING;
          this.elapsedTime = 0;
        }
        break;

      case STATE.PLAYING: {
        this.elapsedTime += dt;
        this.timeRemaining -= dt;

        // Position scenes if not yet done (in case WAITING had no valid pose)
        this._positionScenes(frame, refSpace);

        if (this.timeRemaining <= 0) {
          this.timeRemaining = 0;
          this.state = STATE.LEVEL_FAILED;
          break;
        }

        // --- Gaze + pinch selection ---
        if (justPinched && this._gazeUV.scene) {
          const result = this._checkGazeHit(this._gazeUV.u, this._gazeUV.v);
          if (result.hitIdx >= 0) {
            this._onCorrectFind(result.hitIdx, this._gazeUV.scene);
          } else {
            this._onWrongSelect(result.nearMiss, this._gazeUV.scene, this._gazeUV.u, this._gazeUV.v);
          }
        }
        break;
      }

      case STATE.LEVEL_COMPLETE:
        if (justPinched) {
          this.totalScore += this.score;
          if (this.currentLevel < LEVEL_SCENES.length - 1) {
            this.currentLevel++;
            this._loadLevel(this.currentLevel);
          } else {
            // All levels done — restart from level 1
            this.currentLevel = 0;
            this.totalScore = 0;
            this._loadLevel(0);
          }
        }
        break;

      case STATE.LEVEL_FAILED:
        if (justPinched) {
          this._loadLevel(this.currentLevel);
        }
        break;
    }

    // --- Flush: redraw dirty scene canvases (at most once each per frame) ---
    if (this._needsRedrawA) {
      this._drawScene('A');
      this._needsRedrawA = false;
    }
    if (this._needsRedrawB) {
      this._drawScene('B');
      this._needsRedrawB = false;
    }

    this._updateHUD();
  }

  // --- Cleanup ---

  destroy() {
    for (const obj of this._objects) {
      this.scene.remove(obj);
    }
    this._objects = [];
  }
}

// --- Helpers ---

function _roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
