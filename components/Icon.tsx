interface IconProps {
  name: 'refresh' | 'clock' | 'check' | 'alert' | 'x' | 'external' | 'gift' | 'chevron' | 'copy' | 'settings' | 'trash';
  size?: number;
  title?: string;
}

const PATHS: Record<IconProps['name'], string> = {
  refresh: 'M20 11a8 8 0 10-2.3 6.3M20 5v6h-6',
  clock: 'M12 7v5l3 2M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  check: 'M5 13l4 4L19 7',
  alert: 'M12 9v4M12 17h.01M10.3 4l-8 14a2 2 0 001.7 3h16a2 2 0 001.7-3l-8-14a2 2 0 00-3.4 0z',
  x: 'M6 6l12 12M18 6L6 18',
  external: 'M14 5h5v5M19 5l-8 8M11 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-5',
  gift: 'M20 12v9H4v-9M2 7h20v5H2zM12 7v14M12 7c-2 0-4-1-4-3a2 2 0 014 0c0 2 2 3 4 3s2-1 2-3a2 2 0 00-4 0',
  chevron: 'M6 9l6 6 6-6',
  copy: 'M9 9h10v12H9zM5 15V3h10v2',
  settings: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19 12l2-1-2-4-2 1-2-1V4h-4v2L9 7 7 6 5 10l2 1v2l-2 1 2 4 2-1 2 1v2h4v-2l2-1 2 1 2-4-2-1z',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
};

export function Icon({ name, size = 16, title }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
      aria-label={title}
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
