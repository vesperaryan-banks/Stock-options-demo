import React, { useState } from 'react';
import { Download, EyeOff, Eye } from 'lucide-react';

export const AvTrajectoryLogo: React.FC<{ className?: string }> = ({
  className = 'w-12 h-10',
}) => (
  <svg
    viewBox="0 0 140 96"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="avCyanGrad" x1="10" y1="84" x2="132" y2="14" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="var(--accent-gold)" />
        <stop offset="52%" stopColor="var(--accent-champagne)" />
        <stop offset="100%" stopColor="var(--accent-info)" />
      </linearGradient>
    </defs>
    {/* Left A leg */}
    <path
      d="M16 80 L43 22 C45.5 17 51 17 53.5 22 L72 62"
      stroke="url(#avCyanGrad)"
      strokeWidth="9.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* Right V descending & ascending wing */}
    <path
      d="M54 20 L80 76 C82.5 81.5 89.5 81.5 92.5 76 L116 27"
      stroke="url(#avCyanGrad)"
      strokeWidth="9.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* Upward trajectory wing swoosh slicing across A and V */}
    <path
      d="M11 77 C38 56 76 42 128 16 C116 28 103 33 93 33 C76 45 48 59 11 77 Z"
      fill="url(#avCyanGrad)"
    />
    {/* Subtle upper arc accent over A */}
    <path
      d="M34 19 C49 10 66 15 74 33"
      stroke="var(--accent-champagne)"
      strokeWidth="3.5"
      strokeLinecap="round"
      opacity="0.85"
    />
  </svg>
);

const STANDALONE_BANNER_SVG = `<svg width="1200" height="320" viewBox="0 0 1200 320" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1200" y2="320" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#0B0F19"/>
      <stop offset="55%" stop-color="#121826"/>
      <stop offset="100%" stop-color="#0D1320"/>
    </linearGradient>
    <linearGradient id="gold" x1="80" y1="240" x2="310" y2="75" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#9A7D46"/>
      <stop offset="55%" stop-color="#D4AF37"/>
      <stop offset="100%" stop-color="#E2C384"/>
    </linearGradient>
    <linearGradient id="silver" x1="360" y1="90" x2="880" y2="180" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#F5F7FA"/>
      <stop offset="50%" stop-color="#E2C384"/>
      <stop offset="100%" stop-color="#F5F7FA"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="320" rx="18" fill="url(#bg)"/>
  <rect x="1" y="1" width="1198" height="318" rx="17" stroke="#2A3346" stroke-width="2"/>
  <path d="M620 265 L780 265 L920 135 L1160 135" stroke="#10B981" stroke-opacity="0.28" stroke-width="2.5" stroke-dasharray="6 6"/>
  <path d="M620 225 C740 225 840 190 960 120 C1040 75 1110 75 1160 75" stroke="#D4AF37" stroke-opacity="0.25" stroke-width="2"/>
  <line x1="600" y1="225" x2="1160" y2="225" stroke="#334155" stroke-opacity="0.45" stroke-width="1"/>
  <g transform="translate(88, 66) scale(1.95)">
    <path d="M16 80 L43 22 C45.5 17 51 17 53.5 22 L72 62" stroke="url(#gold)" stroke-width="9.5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M54 20 L80 76 C82.5 81.5 89.5 81.5 92.5 76 L116 27" stroke="url(#gold)" stroke-width="9.5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M11 77 C38 56 76 42 128 16 C116 28 103 33 93 33 C76 45 48 59 11 77 Z" fill="url(#gold)"/>
    <path d="M34 19 C49 10 66 15 74 33" stroke="#E2C384" stroke-width="3.5" stroke-linecap="round" opacity="0.85"/>
  </g>
  <text x="385" y="108" fill="#E2C384" font-family="Plus Jakarta Sans, Segoe UI, Arial, sans-serif" font-size="18" font-weight="600" letter-spacing="7">ARYAN VESPER</text>
  <text x="382" y="182" fill="url(#silver)" font-family="Plus Jakarta Sans, Segoe UI, Arial, sans-serif" font-size="68" font-weight="700" letter-spacing="-1">VesperOptions</text>
  <text x="386" y="226" fill="#8F9CAE" font-family="JetBrains Mono, monospace" font-size="18" letter-spacing="1.2">STOCK OPTIONS MECHANICS  ·  PAYOFF TOPOLOGY  ·  AI SIGNALS</text>
</svg>`;

export const BrandBanner: React.FC = () => {
  const [collapsed, setCollapsed] = useState(false);

  const handleDownloadBanner = () => {
    const blob = new Blob([STANDALONE_BANNER_SVG], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vesperoptions-aryan-vesper-banner.svg';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (collapsed) {
    return (
      <div
        className="mb-4 flex items-center justify-between px-4 py-2 rounded-xl text-xs vesper-card"
      >
        <div className="flex items-center gap-2.5">
          <AvTrajectoryLogo className="w-6 h-4" />
          <span className="font-semibold text-[var(--text-primary)]">VesperOptions</span>
          <span className="text-[var(--text-muted)]">·</span>
          <span className="text-[var(--text-secondary)]">Aryan Vesper Stock Options Terminal</span>
        </div>
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="inline-flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
        >
          <Eye className="w-3.5 h-3.5" />
          Show Banner
        </button>
      </div>
    );
  }

  return (
    <div
      style={{
        background: 'var(--bg-banner)',
        borderColor: 'var(--border-gold)',
      }}
      className="mb-6 relative overflow-hidden rounded-xl border px-5 py-4 sm:px-7 sm:py-5"
    >
      {/* Subtle geometric options payoff contour watermark on the right */}
      <svg
        viewBox="0 0 420 120"
        fill="none"
        className="pointer-events-none absolute right-0 top-0 h-full w-auto opacity-30 hidden lg:block"
        aria-hidden="true"
      >
        <path
          d="M20 98 L140 98 L240 28 L410 28"
          stroke="var(--status-bullish)"
          strokeWidth="1.5"
          strokeDasharray="4 4"
        />
        <path
          d="M20 80 C110 80 185 60 265 25 C315 6 365 8 410 8"
          stroke="var(--accent-gold)"
          strokeWidth="1.5"
        />
        <line x1="10" y1="78" x2="410" y2="78" stroke="var(--border-hairline)" strokeWidth="1" />
      </svg>

      <div className="relative flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4 sm:gap-5">
          <div
            style={{ borderColor: 'var(--border-gold)' }}
            className="shrink-0 flex items-center justify-center rounded-lg bg-[var(--bg-recessed)] border px-2.5 py-2"
          >
            <AvTrajectoryLogo className="w-14 h-10 sm:w-16 sm:h-11" />
          </div>

          <div>
            <div className="text-[11px] font-semibold tracking-[0.28em] text-[var(--accent-gold)] uppercase">
              Aryan Vesper
            </div>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2.5">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)] font-display">
                VesperOptions
              </h1>
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                Stock Options Mechanics &amp; AI Signal Desk
              </span>
            </div>
            <div className="mt-1 text-[11px] font-mono text-[var(--text-secondary)] flex flex-wrap items-center gap-x-2">
              <span>22 Option Structures</span>
              <span className="text-[var(--text-muted)]">·</span>
              <span>Payoff &amp; Loss Topology</span>
              <span className="text-[var(--text-muted)]">·</span>
              <span>Automated Risk-Gated Signals</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 z-10">
          <button
            type="button"
            onClick={handleDownloadBanner}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 vesper-btn-inspect"
          >
            <Download className="w-3.5 h-3.5" />
            Download Banner (.SVG)
          </button>
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            title="Collapse brand banner"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg transition-colors whitespace-nowrap shrink-0 vesper-btn-outline"
          >
            <EyeOff className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
