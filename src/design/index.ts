/**
 * INVISIBLE PREMIUM — Design System
 *
 * Personal State OS · Premium Design System
 *
 * Philosophy:
 *   Human-designed. Calm. Editorial. Precise. Premium. Trustworthy.
 *   Spacious. Highly readable. Emotionally stable.
 *
 * Architecture:
 *   tokens/     → spacing, typography, radius, elevation, motion, colors
 *   typography/ → scale system + utility helpers
 *   motion/     → framer-motion presets
 *   components/ → reusable premium primitives
 *   layout/     → ContentBlock, SectionSpacing, GroupBlock
 *   primitives/ → Surface, Text
 *   theme/      → accent scope + neutral scope
 */

// Tokens
export * from './tokens';

// Typography
export { typographyClasses, textColorClasses, t } from './typography';
export type { TypographyLevel, TextColor } from './typography';

// Motion
export * from './motion';

// Components
export * from './components';

// Layout
export * from './layout';

// Primitives
export * from './primitives';

// Theme scope
export * from './theme';

// Adaptive Experience Layer
export * from './adaptive';
