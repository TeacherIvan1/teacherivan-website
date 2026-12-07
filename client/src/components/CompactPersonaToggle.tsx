import React from 'react';
import { useTeachingStore } from '../modules/teaching/teachingStore';
import { personaVoicePlayer } from '../modules/audio/personaVoicePlayer';
import type { TutorPersona } from '../modules/teaching/types';
import { useTranslation } from '../modules/i18n/languageStore';
import { getMascotAlt, getMascotAssetUrl } from '../config/mascotAssets';

export interface CompactPersonaToggleProps {
  compact?: boolean;
  darkSurface?: boolean;
  className?: string;
}

export const CompactPersonaToggle: React.FC<CompactPersonaToggleProps> = ({
  compact = false,
  darkSurface = true,
  className = '',
}) => {
  const { isEs } = useTranslation();
  const persona = useTeachingStore((s) => s.persona);
  const setPersona = useTeachingStore((s) => s.setPersona);
  const isLocked = useTeachingStore((s) => s.isLocked);

  const handleSelect = (next: TutorPersona) => {
    if (isLocked || next === persona) return;
    personaVoicePlayer.stop();
    setPersona(next);
  };

  const options: Array<{ id: TutorPersona; label: string; avatar: string; alt: string }> = [
    {
      id: 'teacher-ivan',
      label: 'Ivan',
      avatar: getMascotAssetUrl('teacher-ivan'),
      alt: getMascotAlt('teacher-ivan'),
    },
    {
      id: 'emma',
      label: 'Emma',
      avatar: getMascotAssetUrl('emma'),
      alt: getMascotAlt('emma'),
    },
  ];

  return (
    <div
      role="radiogroup"
      aria-label={isEs ? 'Voz del tutor: Ivan o Emma' : 'Tutor voice: Ivan or Emma'}
      className={`inline-flex items-center p-1 rounded-full border shrink-0 ${
        darkSurface
          ? 'bg-[#091326] border-[#A7C7E7]/30'
          : 'bg-[var(--bg-sunken)] border-[var(--border-hairline)]'
      } ${className}`}
    >
      {options.map((opt) => {
        const active = persona === opt.id;
        return (
          <button
            key={opt.id}
            id={`compact-persona-toggle-${opt.id}`}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={isLocked}
            onClick={() => handleSelect(opt.id)}
            className={`inline-flex items-center gap-1.5 rounded-full font-montserrat font-extrabold transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
              compact ? 'min-h-[34px] px-2.5 py-1 text-[11px]' : 'min-h-[38px] px-3 py-1 text-xs'
            } ${
              active
                ? 'bg-[#E09B30] text-[#091326] shadow-sm'
                : darkSurface
                ? 'text-[#A7C7E7] hover:text-[#FAFAFA]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <img
              src={opt.avatar}
              alt={opt.alt}
              className="w-6 h-6 rounded-full object-contain bg-[#1A3153] p-0.5 shrink-0"
            />
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
};

export default CompactPersonaToggle;
