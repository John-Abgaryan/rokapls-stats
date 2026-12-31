// The animated background: React Bits Heatwave. Built into vendor/ with `npm run build`.
import { createRoot } from 'react-dom/client';
import Heatwave from './Heatwave.jsx';

export function mountBackground(element) {
  createRoot(element).render(
    <Heatwave
      colors={['#ae3973', '#b093a2']}
      source="bottom"
      spacing={1}
      spread={1.1}
      heat={1}
      speed={1}
      mouseInteraction={false}
      clickWave={false}
      intro={false}
      grain={0}
      // Kept cheap for phones: drawn tiny (the upscaling is the blur) and only 20 times a second.
      dpr={0.15}
      fps={20}
      tilt={1}
      fill={0.25}
    />,
  );
}
