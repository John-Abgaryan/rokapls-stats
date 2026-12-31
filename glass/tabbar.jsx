// The bottom bar: React Bits GlassSurface + GlassLens. Built into vendor/ with `npm run build`.

import { createRoot } from 'react-dom/client';
import GlassSurface, { GlassLens } from './GlassSurface.jsx';

const ICONS = {
  home: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z',
  history: 'M4 5.5h16V20H4zM4 10h16M8.5 3v5M15.5 3v5',
  stats: 'M5 20v-8M12 20V4M19 20v-5',
  gallery: 'M4 5h16v14H4zM4 16.5 9 11.5l4 4 3-3 4 4M15.5 9.2h.01',
  crew: 'M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c.4-3.6 3-5.5 6.5-5.5s6.100 1.900 6.500 5.500M16 5a3.3 3.3 0 0 1 0 6.300M18 14.800c2.100.700 3.300 2.400 3.500 5.200',
};

const Face = ({ tab }) => (
  <>
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[tab.id]} />
    </svg>
    <span>{tab.label}</span>
  </>
);

function TabBar({ tabs, active, backdrop, onSelect }) {
  return (
    <GlassSurface
      width="100%"
      height={66}
      borderRadius={33}
      backdrop={backdrop}
      adaptive={false}
      tintOpacity={0.55}
      frost={9}
      refraction={1.25}
      depth={24}
      saturation={1.5}
      shadow={0.6}
      intro={false}
    >
      <div className="tabbar">
        {tabs.map((tab, i) => (
          <button key={tab.id} type="button" data-tab={tab.id} aria-current={active === i ? 'page' : undefined} onClick={() => onSelect(i)}>
            <Face tab={tab} />
          </button>
        ))}
      </div>
      {/* The selected look: only visible inside the lens. */}
      <GlassLens value={active} onChange={onSelect}>
        <div className="tabbar selected">
          {tabs.map((tab) => (
            <div key={tab.id}>
              <Face tab={tab} />
            </div>
          ))}
        </div>
      </GlassLens>
    </GlassSurface>
  );
}

export function mountTabBar(element, { tabs, backdrop, onSelect }) {
  const root = createRoot(element);
  const ref = { current: backdrop };
  return {
    setActive(active) {
      root.render(<TabBar tabs={tabs} active={active} backdrop={ref} onSelect={onSelect} />);
    },
  };
}
