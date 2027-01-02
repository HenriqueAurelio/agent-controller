import { useEffect, useRef, useState, type ReactNode } from 'react';

export interface MenuItem {
  id: string;
  label: string;
  /** What is shown at the end, such as a count. */
  note?: ReactNode;
  /** The keys that do the same: shown in every menu, which is where they are learned. */
  shortcut?: string;
  icon?: ReactNode;
  /** Explains the item, on hover. */
  title?: string;
  active?: boolean;
  disabled?: boolean;
  /** For who looks for the item: the tests, mostly. */
  testId?: string;
  className?: string;
  /** Draws a line above it. */
  separated?: boolean;
  onSelect(): void;
}

interface Props {
  /** What the button says to who cannot see it, and on hover. */
  label: string;
  children: ReactNode;
  items: MenuItem[];
  className?: string;
  testId?: string;
  disabled?: boolean;
  /** Said at the top of the list. */
  heading?: string;
}

/** Out of the name of the item: who listens gets it from `aria-keyshortcuts`. */
export function MenuShortcut({ keys }: { keys: string | undefined }) {
  return keys ? (
    <span className="menu-shortcut" aria-hidden="true">
      ({keys})
    </span>
  ) : null;
}

/** A button that opens a list of actions, each one with its name written. */
export function Menu({
  label,
  children,
  items,
  className,
  testId,
  disabled = false,
  heading,
}: Props) {
  const [place, setPlace] = useState<{ top: number; left?: number; right?: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const open = place !== null;

  useEffect(() => {
    if (!open) return;
    list.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
    const away = (event: Event) => {
      const target = event.target as Node;
      if (!list.current?.contains(target) && !button.current?.contains(target)) setPlace(null);
    };
    const close = () => setPlace(null);
    window.addEventListener('mousedown', away, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('mousedown', away, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  const toggle = () => {
    if (open) return setPlace(null);
    const box = button.current!.getBoundingClientRect();
    // Opens towards the side with room: to the left from the right half of the window.
    const fromRight = box.left > window.innerWidth / 2;
    setPlace({
      top: box.bottom + 4,
      ...(fromRight ? { right: window.innerWidth - box.right } : { left: box.left }),
    });
  };

  const move = (step: number) => {
    const all = [...list.current!.querySelectorAll<HTMLElement>('button:not(:disabled)')];
    const index = all.indexOf(document.activeElement as HTMLElement);
    all[(index + step + all.length) % all.length]?.focus();
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        className={className}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid={testId}
        disabled={disabled}
        onClick={toggle}
      >
        {children}
      </button>
      {open && (
        <ul
          ref={list}
          className="context-menu menu"
          role="menu"
          aria-label={label}
          style={{ ...place, maxHeight: `calc(100vh - ${place.top + 8}px)` }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') move(1);
            else if (event.key === 'ArrowUp') move(-1);
            else if (event.key === 'Escape') {
              setPlace(null);
              button.current?.focus();
            } else return;
            event.preventDefault();
            event.stopPropagation();
          }}
        >
          {heading && (
            <li role="presentation" className="menu-heading">
              {heading}
            </li>
          )}
          {items.map((item) => (
            <li key={item.id} role="none" className={item.separated ? 'separated' : undefined}>
              <button
                role="menuitem"
                className={`${item.className ?? ''} ${item.active ? 'active' : ''}`}
                title={item.title}
                aria-keyshortcuts={item.shortcut?.replace('Ctrl', 'Control')}
                disabled={item.disabled}
                data-testid={item.testId}
                onClick={() => {
                  setPlace(null);
                  item.onSelect();
                }}
              >
                {item.icon !== undefined && (
                  <span className="menu-icon" aria-hidden="true">
                    {item.icon}
                  </span>
                )}
                <span className="menu-label">{item.label}</span>
                {item.note !== undefined && <span className="menu-note">{item.note}</span>}
                <MenuShortcut keys={item.shortcut} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
