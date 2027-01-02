interface IconProps {
  name:
    | 'refresh'
    | 'clock'
    | 'check'
    | 'alert'
    | 'x'
    | 'external'
    | 'gift'
    | 'chevron'
    | 'copy'
    | 'settings'
    | 'trash'
    | 'heart'
    | 'coffee'
    | 'star'
    | 'github'
    | 'shield'
    | 'list'
    | 'activity'
    | 'lock'
    | 'library'
    | 'spinner';
  size?: number;
  title?: string;
  className?: string;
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
  heart: 'M12 20s-7-4.4-7-9.5A4 4 0 0 1 12 8a4 4 0 0 1 7 2.5C19 15.6 12 20 12 20z',
  coffee: 'M4 9h13v5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4zM17 10h2a2 2 0 0 1 0 4h-2M8 3v3M12 3v3M16 3v3',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
  github: 'M9 19c-4 1.3-4-2.1-5.6-2.6M15 21v-3.4c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12 12 0 0 0-6.2 0C6.5 2.9 5.4 3.2 5.4 3.2a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.6c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21',
  shield: 'M12 3l8 3v6c0 5-3.4 8.2-8 9-4.6-.8-8-4-8-9V6l8-3zM9 12l2 2 4-4',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  activity: 'M3 12h4l2-7 4 14 2-7h6',
  lock: 'M6 11h12v9H6zM9 11V8a3 3 0 016 0v3',
  library: 'M4 5h4v14H4zM10 5h4v14h-4zM16 6l3-1 4 13-3 1z',
  spinner: 'M12 3a9 9 0 109 9',
};

export function Icon({ name, size = 16, title, className }: IconProps) {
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
      className={className ? `icon ${className}` : 'icon'}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
