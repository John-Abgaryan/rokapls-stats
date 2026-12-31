// The glass bars: React Bits GlassSurface + GlassLens. Built into vendor/ with `npm run build`.

import { createRoot } from 'react-dom/client';
import GlassSurface, { GlassLens } from './GlassSurface.jsx';

// Same bundle, so React ships once.
export { mountBackground } from '../background/mount.jsx';

const ICONS = {
  home: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z',
  history: 'M3.5 12a8.5 8.5 0 1 0 2.6-6.1M3.5 3.5v4.2h4.2M12 7.5V12l3.2 2',
  calendar: 'M4 5.5h16V20H4zM4 10h16M8.5 3v5M15.5 3v5',
  stats: 'M5 20v-8M12 20V4M19 20v-5',
  gallery: 'M4 5h16v14H4zM4 16.5 9 11.5l4 4 3-3 4 4M15.5 9.2h.01',
  crew: 'M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c.4-3.6 3-5.5 6.5-5.5s6.100 1.900 6.500 5.500M16 5a3.3 3.3 0 0 1 0 6.300M18 14.800c2.100.700 3.300 2.400 3.500 5.200',
};

const Face = ({ tab, size }) => (
  <>
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[tab.id]} />
    </svg>
    <span>{tab.label}</span>
  </>
);

// `compact` is the admin bar: smaller, tinted pink, icon beside the label.
function Bar({ tabs, active, lens, compact, backdrop, onSelect }) {
  const size = compact ? 18 : 22;
  const style = compact ? 'tabbar compact' : 'tabbar';
  return (
    <GlassSurface
      width="100%"
      height={compact ? 52 : 66}
      borderRadius={compact ? 26 : 33}
      className={active < 0 ? 'idle' : ''}
      backdrop={backdrop}
      adaptive={false}
      tint={compact ? '#e9bcc2' : 'auto'}
      tintOpacity={compact ? 0.24 : 0.55}
      frost={9}
      refraction={1.25}
      depth={24}
      saturation={1.5}
      shadow={0.6}
      intro={false}
    >
      <div className={style}>
        {tabs.map((tab, i) => (
          <button key={tab.id} type="button" data-tab={tab.id} aria-current={active === i ? 'page' : undefined} onClick={() => onSelect(i)}>
            <Face tab={tab} size={size} />
          </button>
        ))}
      </div>
      {/* The selected look: only visible inside the lens. Hidden while the page is on the other bar. */}
      <GlassLens value={lens} onChange={onSelect}>
        <div className={`${style} selected`}>
          {tabs.map((tab) => (
            <div key={tab.id}>
              <Face tab={tab} size={size} />
            </div>
          ))}
        </div>
      </GlassLens>
    </GlassSurface>
  );
}

export function mountTabBar(element, { tabs, backdrop, compact, onSelect }) {
  const root = createRoot(element);
  const ref = { current: backdrop };
  let lens = 0; // stays where it was while hidden, so it slides from there next time
  return {
    /** -1 means none of these tabs is the current page. */
    setActive(active) {
      if (active >= 0) lens = active;
      root.render(<Bar tabs={tabs} active={active} lens={lens} compact={compact} backdrop={ref} onSelect={onSelect} />);
    },
  };
}
