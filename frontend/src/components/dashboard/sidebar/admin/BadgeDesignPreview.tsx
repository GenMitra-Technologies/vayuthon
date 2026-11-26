import type { BadgeLayout, BadgeSide } from '../../../../../../shared/event-badges';
import { BadgeArtwork, sampleBadge } from './badge-print';

export default function BadgeDesignPreview({ layout }: { layout: BadgeLayout }) {
  const sides: BadgeSide[] = layout.flip ? ['front', 'back'] : ['front'];
  const cardWidth = Math.min(300, 255 * layout.width / layout.height);
  return <div className="badge-design-preview" role="group" aria-label="Saved design preview"
    style={{ gridTemplateColumns: `repeat(${sides.length}, minmax(0, ${cardWidth}px))` }}>
    {sides.map(side => (
      <figure key={side}>
        <figcaption>{side === 'front' ? 'Front' : 'Back'}</figcaption>
        <svg role="img" aria-label={side === 'front' ? 'Front badge preview' : 'Back badge preview'}
          viewBox={`0 0 ${layout.width} ${layout.height}`} fontFamily="Arial, sans-serif">
          <BadgeArtwork layout={layout} badge={sampleBadge} side={side} />
        </svg>
      </figure>
    ))}
  </div>;
}
