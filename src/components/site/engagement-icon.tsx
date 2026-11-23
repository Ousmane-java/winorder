import {
  BadgeCheck, Clock, Flame, Heart, Leaf, MapPin, ShieldCheck, Sparkles, Utensils, Wheat,
  type LucideIcon,
} from 'lucide-react';
import type { EngagementIcon } from '@/lib/data/content';

export const ENGAGEMENT_GLYPHS: Record<EngagementIcon, LucideIcon> = {
  flame: Flame,
  leaf: Leaf,
  clock: Clock,
  heart: Heart,
  'shield-check': ShieldCheck,
  sparkles: Sparkles,
  utensils: Utensils,
  'map-pin': MapPin,
  'badge-check': BadgeCheck,
  wheat: Wheat,
};
