import type { ReactNode } from "react";

/** Filled, two-tone icons for the side menu: the main shape is solid, the second part is lighter. */
const shapes = {
  home: <path d="M12 2.8 3 10v9.2A1.8 1.8 0 0 0 4.800 21H9v-6h6v6h4.200A1.800 1.800 0 0 0 21 19.200V10Z" />,
  learn: (
    <>
      <path d="M12 4 1.500 9.200 12 14.400l10.500-5.200Z" />
      <path d="M5.500 12.800V17c0 1.500 3 3 6.500 3s6.500-1.500 6.500-3v-4.200L12 16.200Z" opacity=".45" />
    </>
  ),
  people: (
    <>
      <circle cx="9" cy="7.500" r="4" />
      <path d="M1.500 20c0-4 3.300-6.500 7.500-6.500s7.500 2.500 7.500 6.500Z" />
      <path d="M15.500 11.300a4 4 0 0 0 0-7.600 5.800 5.800 0 0 1 0 7.600ZM18.500 20h4c0-3.400-2-5.600-5-6.300 1 1.500 1.200 3.900 1 6.300Z" opacity=".45" />
    </>
  ),
  megaphone: (
    <>
      <path d="M19 3.500v14L11 14H6.500A3.500 3.500 0 0 1 3 10.500 3.500 3.500 0 0 1 6.500 7H11Z" />
      <path d="M6.500 15.500h4l1 5h-4ZM20.500 8.200v4.600a2.500 2.500 0 0 0 0-4.600Z" opacity=".45" />
    </>
  ),
  chat: (
    <>
      <path d="M3 5.500A2.500 2.500 0 0 1 5.500 3h8A2.500 2.500 0 0 1 16 5.500v5a2.500 2.500 0 0 1-2.500 2.500H8l-5 3.500Z" />
      <path d="M18 8h.5A2.500 2.500 0 0 1 21 10.500V21l-4.500-3.500h-5A2.500 2.500 0 0 1 9 15h5a4 4 0 0 0 4-4Z" opacity=".45" />
    </>
  ),
  bell: (
    <>
      <path d="M12 2.500a6.500 6.500 0 0 0-6.500 6.500c0 5-2 6.500-2 8h17c0-1.500-2-3-2-8A6.500 6.500 0 0 0 12 2.500Z" />
      <path d="M9 18.800a3 3 0 0 0 6 0Z" opacity=".45" />
    </>
  ),
  bag: (
    <>
      <path d="M4.500 8h15l1 11.200A1.800 1.800 0 0 1 18.700 21H5.300a1.800 1.800 0 0 1-1.800-1.800Z" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" strokeWidth="2" opacity=".5" />
    </>
  ),
  chart: (
    <>
      <rect x="10" y="3" width="4.500" height="18" rx="1.600" />
      <path d="M4.600 10h1.300a1.600 1.600 0 0 1 1.600 1.600v7.800A1.600 1.600 0 0 1 5.900 21H4.600A1.600 1.600 0 0 1 3 19.400v-7.800A1.600 1.600 0 0 1 4.600 10ZM18.600 7h1.300a1.600 1.600 0 0 1 1.600 1.600v10.800a1.600 1.600 0 0 1-1.600 1.600h-1.300a1.600 1.600 0 0 1-1.600-1.600V8.600A1.600 1.600 0 0 1 18.600 7Z" opacity=".45" />
    </>
  ),
  robot: (
    <>
      <path
        fillRule="evenodd"
        d="M8 7h8a4.500 4.500 0 0 1 4.500 4.500V15a4.500 4.500 0 0 1-4.500 4.500H8A4.500 4.500 0 0 1 3.500 15v-3.500A4.500 4.500 0 0 1 8 7Zm1 4.500a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3Zm6 0a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3Z"
      />
      <path d="M12 7V3.500" stroke="currentColor" strokeWidth="2" opacity=".5" />
    </>
  ),
  person: (
    <>
      <circle cx="12" cy="7.500" r="4.500" />
      <path d="M3.500 21c0-4.500 3.800-7 8.500-7s8.500 2.500 8.500 7Z" opacity=".45" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4.800" />
      <path d="M12 2v2.500M12 19.500V22M2 12h2.500M19.500 12H22M4.900 4.900l1.800 1.800M17.300 17.300l1.800 1.800M4.900 19.100l1.800-1.800M17.300 6.700l1.800-1.800" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity=".5" />
    </>
  ),
  moon: <path d="M20.500 14.500A9 9 0 0 1 9.500 3.500a9 9 0 1 0 11 11Z" />,
} satisfies Record<string, ReactNode>;

export function NavIcon({ name }: { name: keyof typeof shapes }) {
  return (
    <span className="rail-icon">
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden focusable="false">
        {shapes[name]}
      </svg>
    </span>
  );
}
