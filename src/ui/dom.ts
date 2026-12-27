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
  tracer: svg('<circle cx="4.700" cy="19.300" r="3.200" fill="currentColor" stroke="none"/><path d="M6 12.500C8 4.500 15.500 3 20.500 10.500" stroke-width="2.800"/><path d="M21 4.200v6.600h-6.600" stroke-width="2.800"/>'),
  rewind: svg('<path d="M4.800 9.300a8 8 0 11-.6 4.700" stroke-width="3.400"/><path d="M3.700 3v6.700h6.700" stroke-width="3.400"/>'),
  flame: svg('<path d="M12.500 2.500c.6 3.600 5.900 5.600 5.900 11.300a6.400 6.400 0 01-12.800 0c0-2.700 1.500-4.300 2.500-5.600.4 1.700 1.200 2.500 2.100 2.900-.3-3.200.3-6.300 2.300-8.600z" fill="currentColor"/>'),
  bolt: svg('<path d="M13.500 2.500L5 13.500h5.500L9.500 21.500 19 10h-6z" fill="currentColor"/>'),
  share: svg('<path d="M12 15V4M7.500 8L12 3.500 16.500 8M5 13v6.500h14V13" stroke-width="3"/>'),
  calendar: svg('<rect x="4" y="5.500" width="16" height="15" rx="2.500"/><path d="M4 10.500h16M8.500 3v4M15.500 3v4"/>'),
  boot: svg('<path d="M4 5h6.500c.6 3.600 3 5.200 6.500 5.700 3 .4 4.500 2 4.500 4.300v2H4z" fill="currentColor"/><path d="M5.500 17v2.500M10 17v2.500M15 17v2.500M19.500 17v2.500"/>'),
  ball: svg('<circle cx="12" cy="12" r="9"/><path d="M12 8l3.800 2.800-1.500 4.500H9.700l-1.500-4.500z" fill="currentColor"/><path d="M12 8V3.500M15.800 10.800l4.500-1.300M14.300 15.300l2.700 3.700M9.700 15.300L7 19M8.200 10.800L3.700 9.500" stroke-width="2"/>'),
  pitch: svg('<path d="M4 19V6h16v13" stroke-width="3"/><path d="M2.500 19.500h19M8 6v7M12 6v7M16 6v7M4 10h16" stroke-width="1.700"/>'),
  medal: svg('<path d="M8 3l4 6 4-6"/><circle cx="12" cy="15" r="6" fill="currentColor"/>'),
  glove: svg('<path d="M6.500 21v-5L4 11.500a1.700 1.700 0 012.900-1.600L8 11.500V5a1.600 1.600 0 013.200 0v4-5.500a1.600 1.600 0 013.200 0V9 5a1.600 1.600 0 013.200 0v9.500L16.500 21z" fill="currentColor"/>'),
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
