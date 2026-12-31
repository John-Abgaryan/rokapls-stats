// The animated background: React Bits PixelSnow. Built into vendor/ with `npm run build`.
import { createRoot } from 'react-dom/client';
import PixelSnow from './PixelSnow.jsx';

export function mountBackground(element) {
  createRoot(element).render(
    <PixelSnow
      color="#ffffff"
      variant="snowflake"
      density={0.5}
      speed={1}
      wind={0.25}
      flakeSize={1}
      pixelSize={3}
      glow={0.8}
      mouseInteraction={false}
      // Kept cheap for phones: one canvas pixel per snow pixel (CSS scales it up) and 30 frames a second.
      dpr={1 / 3}
      fps={30}
    />,
  );
}
