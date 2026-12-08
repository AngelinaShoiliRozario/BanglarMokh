import {
  AtSign,
  Bike,
  BriefcaseBusiness,
  Building2,
  CalendarCheck,
  CalendarDays,
  CheckCheck,
  CirclePlus,
  Clock,
  CreditCard,
  Crown,
  Droplets,
  FileSignature,
  FileText,
  HandCoins,
  HardHat,
  IdCard,
  Info,
  Languages,
  Layers,
  type LucideIcon,
  Mail,
  Rocket,
  Scale,
  Settings,
  Share2,
  Shirt,
  Smile,
  Sprout,
  Star,
  ThumbsUp,
  Trash2,
  TriangleAlert,
  Truck,
  User,
  UserRound,
  Utensils,
  WandSparkles,
  Wheat,
  Wrench,
  Zap,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { DESIGN_SHAPES, type Shape } from './icon-shapes';

/**
 * Icons the design does not draw itself. They come from lucide-react, which has the same thin, rounded outline style,
 * so they sit well next to the design's own icons.
 */
const EXTRA = {
  at: AtSign,
  bolt: Zap,
  briefcase: BriefcaseBusiness,
  building: Building2,
  'calendar-check': CalendarCheck,
  'calendar-days': CalendarDays,
  'check-double': CheckCheck,
  'circle-info': Info,
  'circle-plus': CirclePlus,
  clock: Clock,
  'credit-card': CreditCard,
  crown: Crown,
  envelope: Mail,
  'face-smile': Smile,
  'faucet-drip': Droplets,
  'file-contract': FileSignature,
  'file-pdf': FileText,
  gear: Settings,
  'hand-holding-dollar': HandCoins,
  'helmet-safety': HardHat,
  'id-card': IdCard,
  language: Languages,
  'layer-group': Layers,
  motorcycle: Bike,
  rocket: Rocket,
  'scale-balanced': Scale,
  'screwdriver-wrench': Wrench,
  seedling: Sprout,
  share: Share2,
  shirt: Shirt,
  star: Star,
  'thumbs-up': ThumbsUp,
  trash: Trash2,
  'triangle-exclamation': TriangleAlert,
  truck: Truck,
  user: User,
  'user-tie': UserRound,
  utensils: Utensils,
  'wand-magic-sparkles': WandSparkles,
  'wheat-awn': Wheat,
} as const satisfies Record<string, LucideIcon>;

/** Older names that now draw one of the design's icons. */
const ALIAS = {
  comment: 'message-square',
  'comment-dots': 'message-circle',
  'house-user': 'house',
  'shield-halved': 'shield-check',
  'user-group': 'users',
} as const satisfies Record<string, keyof typeof DESIGN_SHAPES>;

type DesignName = keyof typeof DESIGN_SHAPES;
export type SolidIcon = DesignName | keyof typeof EXTRA | keyof typeof ALIAS;
export type RegularIcon = 'comment' | 'thumbs-up';

type FaProps = {
  name: SolidIcon;
  /** The outline version of an icon that is normally drawn filled (the "not liked yet" thumb). */
  regular?: boolean;
  /** Fill colour of the shape, for example "currentColor". Leave it out for a plain outline. */
  fill?: string;
  /** Line thickness. The design uses 2 almost everywhere. */
  strokeWidth?: number;
  className?: string;
};

/** These are drawn filled by default (a liked heart or thumb, a rating star, play and pause). `regular` turns that off. */
const FILLED = new Set<SolidIcon>(['heart', 'thumbs-up', 'star', 'bookmark', 'play', 'pause']);

function isDesign(name: string): name is DesignName {
  return name in DESIGN_SHAPES;
}

function drawShape(shape: Shape, index: number) {
  switch (shape[0]) {
    case 'p':
      return <path key={index} d={shape[1]} />;
    case 'l':
      return <line key={index} x1={shape[1]} y1={shape[2]} x2={shape[3]} y2={shape[4]} />;
    case 'c':
      return <circle key={index} cx={shape[1]} cy={shape[2]} r={shape[3]} />;
    case 'r':
      return <rect key={index} x={shape[1]} y={shape[2]} width={shape[3]} height={shape[4]} rx={shape[5] || undefined} />;
    case 'pl':
      return <polyline key={index} points={shape[1]} />;
    case 'pg':
      return <polygon key={index} points={shape[1]} />;
  }
}

/**
 * An icon of the Culture bg design: a thin rounded outline on a 24 x 24 canvas, drawn as a small inline SVG.
 * It is 1em tall, so it grows with the text size around it. The name "Fa" is from the time when the app used
 * Font Awesome; the names of the icons are the same, so no screen had to change.
 * It is only decoration: the button or the text next to it carries the meaning, so screen readers skip it.
 */
export function Fa({ name, regular = false, fill, strokeWidth = 2, className }: FaProps) {
  const fillColor = fill ?? (!regular && FILLED.has(name) ? 'currentColor' : 'none');
  const classes = cn('inline-block flex-none overflow-visible align-[-0.125em]', className);
  const designName = isDesign(name) ? name : name in ALIAS ? ALIAS[name as keyof typeof ALIAS] : null;
  if (designName) {
    return (
      <svg
        viewBox="0 0 24 24"
        width="1em"
        height="1em"
        fill={fillColor}
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
        className={classes}
      >
        {DESIGN_SHAPES[designName].map(drawShape)}
      </svg>
    );
  }
  const Extra: LucideIcon = EXTRA[name as keyof typeof EXTRA];
  return <Extra size="1em" strokeWidth={strokeWidth} fill={fillColor} aria-hidden="true" focusable="false" className={classes} />;
}
