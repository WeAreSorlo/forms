// A few line icons drawn on a 24px grid, so core's controls need no icon library. Themes size and colour them.
const paths = {
  plus: 'M12 5v14M5 12h14',
  arrowUp: 'M12 19V5M5 12l7-7 7 7',
  arrowDown: 'M12 5v14M19 12l-7 7-7-7',
  arrowLeft: 'M19 12H5M12 19l-7-7 7-7',
  arrowRight: 'M5 12h14M12 5l7 7-7 7',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  chevronDown: 'M6 9l6 6 6-6',
  chevronRight: 'M9 6l6 6-6 6',
  close: 'M6 6l12 12M18 6L6 18',
}

export type IconName = keyof typeof paths

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className='sorlo-icon' viewBox='0 0 24 24' aria-hidden='true' focusable='false'>
      <path d={paths[name]} />
    </svg>
  )
}

// A square button showing only an icon, named for screen readers and in a tooltip by its label
export function IconButton({
  icon,
  label,
  danger,
  ...props
}: { icon: IconName; label: string; danger?: boolean } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'type'>) {
  return (
    <button
      {...props}
      type='button'
      className={`sorlo-icon-button${danger ? ' sorlo-icon-button--danger' : ''}`}
      aria-label={label}
      title={label}
    >
      <Icon name={icon} />
    </button>
  )
}
