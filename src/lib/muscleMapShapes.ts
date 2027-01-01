import type { Muscle } from './muscles';

// Geometry for the finished-session muscle map: an original front and back
// figure drawn for Ironform. Each view is 160 × 400 units. Shapes are listed
// for the figure's left half (viewer's left) as point loops and mirrored
// across x = 80, then smoothed into closed curves, so the figure stays
// symmetric and each region stays easy to adjust by hand.

export const VIEW_WIDTH = 160;
export const VIEW_HEIGHT = 400;
const CENTER = VIEW_WIDTH / 2;

type Point = [number, number];

export interface MuscleShape {
  muscle: Muscle;
  d: string;
}

export interface BodyView {
  id: 'front' | 'back';
  label: string;
  outline: string;
  muscles: MuscleShape[];
}

const r = (n: number) => Math.round(n * 10) / 10;
const mirror = ([x, y]: Point): Point => [2 * CENTER - x, y];

/** A closed Catmull-Rom curve through every point, as cubic Béziers. */
export function smoothPath(points: Point[]): string {
  const n = points.length;
  const at = (i: number) => points[(i + n) % n];
  let d = `M${r(points[0][0])} ${r(points[0][1])}`;
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const c1: Point = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Point = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${r(c1[0])} ${r(c1[1])} ${r(c2[0])} ${r(c2[1])} ${r(p2[0])} ${r(p2[1])}`;
  }
  return `${d}Z`;
}

/** Left-half outline from the crown to the crotch, both on the centre line. */
const OUTLINE_LEFT: Point[] = [
  [80, 6], [70, 10], [66, 24], [68, 40], [73, 49], [73, 57],
  [62, 61], [50, 64], [42, 71], [38, 88], [35, 112], [32, 138],
  [27, 166], [24, 196], [21, 208], [22, 221], [27, 223], [30, 212],
  [33, 199], [41, 168], [46, 143], [50, 118], [54, 98], [56, 122],
  [58, 158], [55, 178], [53, 200], [52, 230], [56, 270], [57, 292],
  [55, 322], [58, 356], [62, 378], [57, 390], [66, 394], [73, 390],
  [74, 374], [73, 340], [75, 300], [77, 262], [78, 222], [80, 208],
];

function outline(): string {
  const right = OUTLINE_LEFT.slice(1, -1).reverse().map(mirror);
  return smoothPath([...OUTLINE_LEFT, ...right]);
}

function pair(muscle: Muscle, left: Point[]): MuscleShape[] {
  return [
    { muscle, d: smoothPath(left) },
    { muscle, d: smoothPath(left.map(mirror).reverse()) },
  ];
}

const SHOULDER: Point[] = [[58, 65], [48, 67], [42, 76], [41, 92], [46, 97], [52, 86], [57, 74]];
const FOREARM: Point[] = [[44, 146], [36, 148], [30, 168], [27, 192], [32, 195], [39, 172]];

const FRONT: MuscleShape[] = [
  ...pair('traps', [[73, 58], [63, 62], [73, 64]]),
  ...pair('shoulders', SHOULDER),
  ...pair('chest', [[78, 70], [63, 67], [56, 75], [55, 92], [64, 100], [78, 98]]),
  ...pair('biceps', [[51, 100], [44, 102], [39, 120], [39, 137], [46, 139], [50, 120]]),
  ...pair('forearms', FOREARM),
  ...pair('abs', [[78, 102], [68, 103], [66, 132], [67, 160], [71, 180], [78, 188]]),
  ...pair('obliques', [[64, 106], [58, 112], [58, 142], [60, 162], [65, 170], [64, 136]]),
  ...pair('quads', [[60, 204], [55, 228], [57, 262], [64, 284], [72, 280], [75, 248], [71, 214]]),
  ...pair('adductors', [[78, 210], [74, 216], [74, 240], [77, 254]]),
  ...pair('shins', [[61, 302], [58, 328], [62, 364], [66, 362], [66, 330], [65, 302]]),
];

const BACK: MuscleShape[] = [
  ...pair('traps', [[78, 50], [74, 56], [60, 63], [67, 70], [73, 88], [78, 110]]),
  ...pair('rearDelts', SHOULDER),
  ...pair('upperBack', [[71, 90], [65, 73], [58, 77], [57, 90], [64, 97], [71, 96]]),
  ...pair('lats', [[72, 101], [62, 101], [56, 100], [57, 122], [61, 146], [67, 158], [72, 136]]),
  ...pair('lowerBack', [[78, 112], [75, 136], [70, 160], [69, 180], [78, 186]]),
  ...pair('triceps', [[51, 100], [44, 102], [39, 120], [39, 137], [46, 139], [50, 120]]),
  ...pair('forearms', FOREARM),
  ...pair('glutes', [[78, 190], [66, 188], [57, 198], [56, 216], [64, 226], [78, 222]]),
  ...pair('hamstrings', [[60, 230], [57, 252], [60, 280], [67, 286], [74, 272], [76, 240], [70, 230]]),
  ...pair('calves', [[59, 298], [56, 320], [60, 344], [66, 346], [72, 330], [73, 306], [67, 296]]),
];

export const BODY_VIEWS: BodyView[] = [
  { id: 'front', label: 'Front', outline: outline(), muscles: FRONT },
  { id: 'back', label: 'Back', outline: outline(), muscles: BACK },
];
