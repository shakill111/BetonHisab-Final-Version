import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';

const HeroCenterpieceIllustration: React.FC<{ reduced: boolean }> = ({ reduced }) => {
  const easeOut = [0.22, 1, 0.36, 1] as const;

  return (
    <div
      className="relative my-5 rounded-[12px] border border-[#232F26] bg-[#0B100C] p-4 sm:p-5 overflow-hidden"
      aria-hidden="true"
    >
      {/* Subtle crisp architectural ledger grid lines (flat, zero glow) */}
      <svg
        viewBox="0 0 320 132"
        className="w-full h-auto block"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern id="bhLedgerGrid" width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M 24 0 L 0 0 0 24" stroke="#18221B" strokeWidth="1" />
          </pattern>
        </defs>
        <rect x="0" y="0" width="320" height="132" fill="url(#bhLedgerGrid)" />

        {/* Back ledger sheet */}
        <motion.rect
          x="22"
          y="16"
          width="176"
          height="100"
          rx="8"
          fill="#111813"
          stroke="#263329"
          strokeWidth="1.25"
          initial={reduced ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: easeOut }}
        />

        {/* Header rule & label dot inside ledger */}
        <motion.circle
          cx="38"
          cy="34"
          r="4"
          fill="#B8FF35"
          initial={reduced ? false : { scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ duration: 0.3, delay: 0.15, ease: easeOut }}
        />
        <motion.rect
          x="48"
          y="31"
          width="64"
          height="6"
          rx="3"
          fill="#E6EFE7"
          initial={reduced ? false : { scaleX: 0 }}
          animate={{ scaleX: 1 }}
          style={{ transformOrigin: '48px 34px' }}
          transition={{ duration: 0.4, delay: 0.18, ease: easeOut }}
        />
        <rect x="136" y="30" width="46" height="8" rx="4" fill="#1C281F" stroke="#2C3E31" strokeWidth="1" />
        <text
          x="159"
          y="36.5"
          textAnchor="middle"
          fill="#B8FF35"
          fontSize="6.5"
          fontWeight="700"
          fontFamily="JetBrains Mono, ui-monospace, monospace"
        >
          208H
        </text>

        {/* Divider line */}
        <line x1="34" y1="48" x2="186" y2="48" stroke="#1E2A21" strokeWidth="1" />

        {/* Animated wage breakdown bars */}
        <g>
          <rect x="36" y="60" width="112" height="7" rx="3.5" fill="#1B251E" />
          <motion.rect
            x="36"
            y="60"
            width="92"
            height="7"
            rx="3.5"
            fill="#B8FF35"
            initial={reduced ? false : { scaleX: 0 }}
            animate={reduced ? { scaleX: 1 } : { scaleX: [0, 1, 0.94, 1] }}
            style={{ transformOrigin: '36px 63.5px' }}
            transition={{
              duration: reduced ? 0 : 0.75,
              delay: 0.25,
              ease: easeOut,
            }}
          />
          <text
            x="184"
            y="66"
            textAnchor="end"
            fill="#C7D0C8"
            fontSize="7"
            fontWeight="600"
            fontFamily="JetBrains Mono, ui-monospace, monospace"
          >
            BASIC
          </text>
        </g>

        <g>
          <rect x="36" y="77" width="112" height="7" rx="3.5" fill="#1B251E" />
          <motion.rect
            x="36"
            y="77"
            width="68"
            height="7"
            rx="3.5"
            fill="#FF8A24"
            initial={reduced ? false : { scaleX: 0 }}
            animate={reduced ? { scaleX: 1 } : { scaleX: [0, 1, 0.92, 1] }}
            style={{ transformOrigin: '36px 80.5px' }}
            transition={{
              duration: reduced ? 0 : 0.75,
              delay: 0.36,
              ease: easeOut,
            }}
          />
          <text
            x="184"
            y="83"
            textAnchor="end"
            fill="#FF8A24"
            fontSize="7"
            fontWeight="700"
            fontFamily="JetBrains Mono, ui-monospace, monospace"
          >
            2× OT
          </text>
        </g>

        <g>
          <rect x="36" y="94" width="112" height="7" rx="3.5" fill="#1B251E" />
          <motion.rect
            x="36"
            y="94"
            width="48"
            height="7"
            rx="3.5"
            fill="#38BDF8"
            initial={reduced ? false : { scaleX: 0 }}
            animate={{ scaleX: 1 }}
            style={{ transformOrigin: '36px 97.5px' }}
            transition={{
              duration: reduced ? 0 : 0.65,
              delay: 0.46,
              ease: easeOut,
            }}
          />
          <text
            x="184"
            y="100"
            textAnchor="end"
            fill="#879188"
            fontSize="7"
            fontWeight="600"
            fontFamily="JetBrains Mono, ui-monospace, monospace"
          >
            BONUS
          </text>
        </g>

        {/* Right Card: OT Clock Dial */}
        <motion.g
          initial={reduced ? false : { opacity: 0, x: 8 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.45, delay: 0.22, ease: easeOut }}
        >
          <rect
            x="212"
            y="16"
            width="86"
            height="46"
            rx="8"
            fill="#111813"
            stroke="#263329"
            strokeWidth="1.25"
          />
          {/* Crisp flat clock dial */}
          <circle cx="236" cy="39" r="13" fill="#0D130F" stroke="#2D3E31" strokeWidth="1.5" />
          <line x1="236" y1="29" x2="236" y2="31.5" stroke="#5C675E" strokeWidth="1.2" strokeLinecap="round" />
          <line x1="236" y1="46.5" x2="236" y2="49" stroke="#5C675E" strokeWidth="1.2" strokeLinecap="round" />
          <line x1="226" y1="39" x2="228.5" y2="39" stroke="#5C675E" strokeWidth="1.2" strokeLinecap="round" />
          <line x1="243.5" y1="39" x2="246" y2="39" stroke="#5C675E" strokeWidth="1.2" strokeLinecap="round" />
          {/* Fixed hour hand */}
          <line
            x1="236"
            y1="39"
            x2="242"
            y2="39"
            stroke="#E6EFE7"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          {/* Smooth rotating minute hand */}
          <motion.g
            style={{ originX: '236px', originY: '39px' }}
            animate={reduced ? undefined : { rotate: [0, 360] }}
            transition={{ duration: 10, repeat: Infinity, ease: 'linear' }}
          >
            <line
              x1="236"
              y1="39"
              x2="236"
              y2="30"
              stroke="#FF8A24"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </motion.g>
          <circle cx="236" cy="39" r="1.8" fill="#B8FF35" />
          <text
            x="257"
            y="36"
            fill="#F4F7F4"
            fontSize="9"
            fontWeight="700"
            fontFamily="JetBrains Mono, ui-monospace, monospace"
          >
            OT
          </text>
          <text
            x="257"
            y="47"
            fill="#FF8A24"
            fontSize="8"
            fontWeight="700"
            fontFamily="JetBrains Mono, ui-monospace, monospace"
          >
            ×2.0
          </text>
        </motion.g>

        {/* Bottom-Right Card: Verified Shield Lock */}
        <motion.g
          initial={reduced ? false : { opacity: 0, x: 8 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.45, delay: 0.34, ease: easeOut }}
        >
          <rect
            x="212"
            y="70"
            width="86"
            height="46"
            rx="8"
            fill="#111813"
            stroke="#263329"
            strokeWidth="1.25"
          />
          {/* Crisp Shield */}
          <path
            d="M236 81L246.5 85V93.5C246.5 99.6 242.1 103.9 236 106C229.9 103.9 225.5 99.6 225.5 93.5V85L236 81Z"
            fill="#162319"
            stroke="#B8FF35"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <motion.path
            d="M231.5 93.2L234.6 96.3L240.8 89.8"
            stroke="#B8FF35"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={reduced ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.55, delay: 0.55, ease: easeOut }}
          />
          <text
            x="255"
            y="90"
            fill="#F4F7F4"
            fontSize="8"
            fontWeight="700"
            fontFamily="JetBrains Mono, ui-monospace, monospace"
          >
            SAFE
          </text>
          <text
            x="255"
            y="101"
            fill="#879188"
            fontSize="7"
            fontWeight="600"
            fontFamily="JetBrains Mono, ui-monospace, monospace"
          >
            SLIP
          </text>
        </motion.g>

        {/* Crisp connector bracket lines */}
        <motion.path
          d="M198 39 H212 M198 93 H212"
          stroke="#2E4234"
          strokeWidth="1.2"
          strokeDasharray="3 3"
          initial={reduced ? false : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.45, delay: 0.4 }}
        />
      </svg>
    </div>
  );
};

const LedgerVectorIcon: React.FC<{ reduced: boolean }> = ({ reduced }) => (
  <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" aria-hidden="true">
    <rect x="4" y="3.5" width="16" height="17" rx="3" stroke="#B8FF35" strokeWidth="1.6" />
    <motion.path
      d="M8 8.5H16"
      stroke="#B8FF35"
      strokeWidth="1.6"
      strokeLinecap="round"
      initial={reduced ? false : { pathLength: 0 }}
      animate={{ pathLength: 1 }}
      transition={{ duration: 0.4, delay: 0.2 }}
    />
    <motion.path
      d="M8 12.5H13.5"
      stroke="#C7D0C8"
      strokeWidth="1.6"
      strokeLinecap="round"
      initial={reduced ? false : { pathLength: 0 }}
      animate={{ pathLength: 1 }}
      transition={{ duration: 0.4, delay: 0.3 }}
    />
    <motion.path
      d="M8 16.5H11.5"
      stroke="#B8FF35"
      strokeWidth="1.6"
      strokeLinecap="round"
      initial={reduced ? false : { pathLength: 0 }}
      animate={{ pathLength: 1 }}
      transition={{ duration: 0.4, delay: 0.4 }}
    />
  </svg>
);

const ClockVectorIcon: React.FC<{ reduced: boolean }> = ({ reduced }) => (
  <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" aria-hidden="true">
    <circle cx="12" cy="12" r="8.25" stroke="#FF8A24" strokeWidth="1.6" />
    <line x1="12" y1="12" x2="15.5" y2="12" stroke="#F4F7F4" strokeWidth="1.6" strokeLinecap="round" />
    <motion.g
      style={{ originX: '12px', originY: '12px' }}
      animate={reduced ? undefined : { rotate: [0, 360] }}
      transition={{ duration: 12, repeat: Infinity, ease: 'linear' }}
    >
      <line x1="12" y1="12" x2="12" y2="7.2" stroke="#FF8A24" strokeWidth="1.7" strokeLinecap="round" />
    </motion.g>
    <circle cx="12" cy="12" r="1.2" fill="#FF8A24" />
  </svg>
);

const ShieldLockVectorIcon: React.FC<{ reduced: boolean }> = ({ reduced }) => (
  <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" aria-hidden="true">
    <path
      d="M12 3.2L19 5.9V11.6C19 16 15.9 19.3 12 20.8C8.1 19.3 5 16 5 11.6V5.9L12 3.2Z"
      stroke="#38BDF8"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
    <motion.path
      d="M8.8 11.9L11.1 14.2L15.4 9.7"
      stroke="#B8FF35"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      initial={reduced ? false : { pathLength: 0 }}
      animate={{ pathLength: 1 }}
      transition={{ duration: 0.55, delay: 0.35 }}
    />
  </svg>
);

export const AuthHeroPanel: React.FC = () => {
  const { t } = useTranslation();
  const reduced = Boolean(useReducedMotion());

  const features = [
    {
      key: 'ledger',
      iconBg: 'bg-[#162318] border-[#2C4524]',
      icon: <LedgerVectorIcon reduced={reduced} />,
      title: t('auth.heroLedgerTitle'),
      desc: t('auth.heroLedgerDesc'),
    },
    {
      key: 'ot',
      iconBg: 'bg-[#261B12] border-[#4B311B]',
      icon: <ClockVectorIcon reduced={reduced} />,
      title: t('auth.heroOtTitle'),
      desc: t('auth.heroOtDesc'),
    },
    {
      key: 'lock',
      iconBg: 'bg-[#111E26] border-[#213B4C]',
      icon: <ShieldLockVectorIcon reduced={reduced} />,
      title: t('auth.heroLockTitle'),
      desc: t('auth.heroLockDesc'),
    },
  ];

  return (
    <section
      aria-label={t('auth.welcomeTitle')}
      className="rounded-[var(--radius-card)] glossy-hero p-5 sm:p-7 flex flex-col justify-between mb-5 lg:mb-0"
    >
      {/* Top headline copy */}
      <div className="relative z-10">
        <div className="inline-flex items-center gap-2 rounded-[6px] border border-[#263329] bg-[#141D17] px-2.5 py-1">
          <span className="h-1.5 w-1.5 rounded-full bg-[#B8FF35]" aria-hidden="true" />
          <span className="text-[11px] font-semibold tracking-wide text-[#C9F47A]">
            {t('appTagline')}
          </span>
        </div>

        <h1 className="mt-3.5 text-[24px] sm:text-[28px] font-bold tracking-tight leading-[1.2] text-white">
          {t('auth.welcomeTitle')}
        </h1>
        <p className="mt-2.5 text-[13px] sm:text-sm text-[#AEB9B0] leading-relaxed">
          {t('auth.welcomeSubtitle')}
        </p>

        {/* Animated vector centerpiece */}
        <HeroCenterpieceIllustration reduced={reduced} />
      </div>

      {/* Neat structured capability rows */}
      <div className="relative z-10 pt-4 border-t border-[#222E25] space-y-3">
        {features.map((item, idx) => (
          <motion.div
            key={item.key}
            initial={reduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.14 + idx * 0.08, ease: [0.22, 1, 0.36, 1] }}
            className="flex items-start gap-3"
          >
            <div
              className={`shrink-0 h-9 w-9 rounded-[var(--radius-control)] border flex items-center justify-center ${item.iconBg}`}
            >
              {item.icon}
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-[#F4F7F4] leading-snug">
                {item.title}
              </p>
              <p className="text-[11.5px] text-[#8E9B91] leading-relaxed mt-0.5">
                {item.desc}
              </p>
            </div>
          </motion.div>
        ))}
      </div>
    </section>
  );
};
