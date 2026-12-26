type Child = Node | string | number | null | undefined | false;
type Props = Record<string, unknown>;

type Tags = HTMLElementTagNameMap;
type NameOf<T extends string> = T extends `${infer N}.${string}` ? N : T;
type ElementOf<T extends string> = NameOf<T> extends keyof Tags ? Tags[NameOf<T>] : HTMLElement;

/** Tiny element builder: `h('button.cta', { onclick }, 'Jugar')`. */
export function h<T extends string>(tag: T, props?: Props | Child, ...kids: (Child | Child[])[]): ElementOf<T> {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name!);
  if (classes.length) el.className = classes.join(' ');
  if (props !== null && typeof props === 'object' && !(props instanceof Node)) {
    for (const [k, v] of Object.entries(props as Props)) {
      if (v === undefined || v === false || v === null) continue;
      if (k === 'style' && typeof v === 'object') {
        for (const [p, val] of Object.entries(v as Record<string, string>)) el.style.setProperty(p, String(val));
      } else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
      else if (k === 'html') el.innerHTML = String(v);
      else if (k === 'class') el.className = `${el.className} ${String(v)}`.trim();
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  } else if (props !== undefined) kids.unshift(props as Child);
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c));
  return el as ElementOf<T>;
}

const svg = (body: string, box = '0 0 24 24'): string =>
  `<svg viewBox="${box}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  back: svg('<path d="M15 5l-7 7 7 7"/>'),
  next: svg('<path d="M9 5l7 7-7 7"/>'),
  pause: svg('<path d="M8.5 5.5v13M15.5 5.5v13" stroke-width="4"/>'),
  sound: svg('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.500z" fill="currentColor"/><path d="M15.5 9a4.2 4.2 0 010 6M18 6.500a7.8 7.8 0 010 11"/>'),
  mute: svg('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.500z" fill="currentColor"/><path d="M16 9.500l5 5M21 9.500l-5 5"/>'),
  coin: svg('<circle cx="12" cy="12" r="9" fill="#ffd02e" stroke="#b97a00"/><path d="M12 7.500l1.4 2.9 3.1.4-2.3 2.2.6 3.100L12 14.600l-2.8 1.5.6-3.1-2.3-2.2 3.1-.4z" fill="#b97a00" stroke="none"/>'),
  star: svg('<path d="M12 3l2.7 5.7 6.2.8-4.6 4.3 1.2 6.200L12 17l-5.5 3 1.2-6.200L3.1 9.500l6.2-.8z" fill="currentColor"/>'),
  lock: svg('<rect x="5" y="11" width="14" height="9" rx="2.5" fill="currentColor"/><path d="M8 11V8a4 4 0 018 0v3"/>'),
  check: svg('<path d="M5 12.500l4.5 4.500L19 7.5" stroke-width="3.6"/>'),
  cross: svg('<path d="M6.5 6.500l11 11M17.5 6.500l-11 11" stroke-width="3.6"/>'),
  cup: svg('<path d="M7 4h10v5a5 5 0 01-10 0z" fill="currentColor"/><path d="M7 6H4a3.5 3.5 0 003.5 4M17 6h3a3.5 3.5 0 01-3.5 4M12 14v3M8 20h8M9.5 17h5"/>'),
  target: svg('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.2"/><circle cx="12" cy="12" r=".8" fill="currentColor"/>'),
  ladder: svg('<path d="M4 20V14h5v6M9.5 20V9h5v11M15 20V4h5v16" fill="currentColor"/>'),
  shirt: svg('<path d="M8 4L3 7l2 4 2-1v10h10V10l2 1 2-4-5-3a4 4 0 01-8 0z" fill="currentColor"/>'),
  wind: svg('<path d="M3 9h11a2.7 2.7 0 10-2.7-2.700M3 14h15a2.7 2.7 0 11-2.7 2.7"/>'),
  arrow: svg('<path d="M12 20V5M6 10.500L12 4.500l6 6" stroke-width="3.6"/>'),
  lift: svg('<path d="M12 20V5M6 10.500L12 4.500l6 6" stroke-width="3.4"/>'),
  dip: svg('<path d="M12 4v15M6 13.500l6 6 6-6" stroke-width="3.4"/>'),
  curveLeft: svg('<path d="M17 21c2.500-7-1-13.500-10-14.500M11.500 2.500L6.500 6.500l4.500 4.800" stroke-width="3"/>'),
  curveRight: svg('<path d="M7 21C4.500 14 8 7.500 17 6.500M12.500 2.500l5 4-4.500 4.800" stroke-width="3"/>'),
  hand: svg('<path d="M9 11.500V4.700a1.900 1.900 0 013.800 0v5.600l4.600 1a2.600 2.600 0 012 2.900l-.6 4.200A3.600 3.600 0 0115.200 21.500h-2.600a4 4 0 01-3-1.400l-4.300-5.100a1.700 1.700 0 012.500-2.300z" fill="#fff" stroke="#1d2f38" stroke-width="1.700"/>', '2 1 20 22'),
  alert: svg('<path d="M12 4v10" stroke-width="4.400"/><path d="M12 19.500v.01" stroke-width="5"/>'),
  help: svg('<path d="M8 8.500a4 4 0 117 2.700c-1.300 1.300-3 1.900-3 4.300" stroke-width="3.200"/><path d="M12 20v.01" stroke-width="4.200"/>'),
  retry: svg('<path d="M19 12a7 7 0 11-2.2-5.100M19 3.500V8h-4.5"/>'),
} as const;

export const icon = (name: keyof typeof ICONS, cls = ''): HTMLSpanElement => h('span', { class: `icon ${cls}`.trim(), html: ICONS[name] });

/** Chunky toy button. Every tap in the game goes through here. */
export function button(label: Child | Child[], opts: { cls?: string; onTap: () => void; disabled?: boolean; aria?: string }): HTMLButtonElement {
  const b = h('button.btn', { type: 'button', class: opts.cls, 'aria-label': opts.aria, disabled: opts.disabled }, ...(Array.isArray(label) ? label : [label]));
  b.addEventListener('click', () => {
    if (!b.disabled) opts.onTap();
  });
  return b;
}
