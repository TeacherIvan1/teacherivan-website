import { withVersion } from '../utils/assetUrl';

export type MascotPersonaKey = 'teacher-ivan' | 'ivan' | 'emma';

export const MASCOT_SVG_PATHS: Record<MascotPersonaKey, string> = {
  'teacher-ivan': '/assets/teacher-ivan-rig.svg',
  ivan: '/assets/teacher-ivan-rig.svg',
  emma: '/assets/emma-rig.svg',
} as const;

export const MASCOT_ALT_LABELS: Record<MascotPersonaKey, string> = {
  'teacher-ivan': 'Teacher Ivan — Golden Retriever Puppy Tutor',
  ivan: 'Teacher Ivan — Golden Retriever Puppy Tutor',
  emma: 'Emma — Fluffy Tabby Kitten Tutor',
} as const;

export function getMascotAssetUrl(persona: MascotPersonaKey): string {
  return withVersion(MASCOT_SVG_PATHS[persona] || MASCOT_SVG_PATHS['teacher-ivan']);
}

export function getMascotAlt(persona: MascotPersonaKey): string {
  return MASCOT_ALT_LABELS[persona] || MASCOT_ALT_LABELS['teacher-ivan'];
}
