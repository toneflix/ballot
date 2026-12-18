import type { SVGProps } from 'react';

const base = (props: SVGProps<SVGSVGElement>) => ({
  viewBox: '0 0 20 20',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  className: 'size-[18px] shrink-0',
  ...props,
});

export const Icons = {
  overview: (p: SVGProps<SVGSVGElement>) => (
    <svg {...base(p)}>
      <rect x="3" y="3" width="6" height="6" rx="1.5" />
      <rect x="11" y="3" width="6" height="6" rx="1.5" />
      <rect x="3" y="11" width="6" height="6" rx="1.5" />
      <rect x="11" y="11" width="6" height="6" rx="1.5" />
    </svg>
  ),
  elections: (p: SVGProps<SVGSVGElement>) => (
    <svg {...base(p)}>
      <rect x="3.5" y="8" width="13" height="9" rx="2" />
      <path d="M7 8V5.5a1 1 0 011-1h4a1 1 0 011 1V8M7.5 12.5h5" />
    </svg>
  ),
  registry: (p: SVGProps<SVGSVGElement>) => (
    <svg {...base(p)}>
      <circle cx="8" cy="7" r="3" />
      <path d="M2.5 16.5c.8-2.6 3-4 5.5-4s4.7 1.4 5.5 4M13.5 4.5a3 3 0 010 5M15.5 12.8c1 .7 1.7 2 2 3.7" />
    </svg>
  ),
  roles: (p: SVGProps<SVGSVGElement>) => (
    <svg {...base(p)}>
      <path d="M10 2.5l6 2.3v4.6c0 3.7-2.5 6.6-6 8.1-3.5-1.5-6-4.4-6-8.1V4.8l6-2.3z" />
    </svg>
  ),
  audit: (p: SVGProps<SVGSVGElement>) => (
    <svg {...base(p)}>
      <rect x="4" y="2.5" width="12" height="15" rx="2" />
      <path d="M7 7h6M7 10h6M7 13h4" />
    </svg>
  ),
  settings: (p: SVGProps<SVGSVGElement>) => (
    <svg {...base(p)}>
      <circle cx="10" cy="10" r="2.5" />
      <path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4" />
    </svg>
  ),
  chevron: (p: SVGProps<SVGSVGElement>) => (
    <svg {...base(p)}>
      <path d="M6 8l4 4 4-4" />
    </svg>
  ),
  menu: (p: SVGProps<SVGSVGElement>) => (
    <svg {...base(p)}>
      <path d="M3.5 6h13M3.5 10h13M3.5 14h13" />
    </svg>
  ),
  signOut: (p: SVGProps<SVGSVGElement>) => (
    <svg {...base(p)}>
      <path d="M8 3.5H5a1.5 1.5 0 00-1.5 1.5v10A1.5 1.5 0 005 16.5h3M12 6.5l3.5 3.5-3.5 3.5M15.5 10H8" />
    </svg>
  ),
};
