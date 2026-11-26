import type { BadgeLayout } from '../../../../../../shared/event-badges';
import { BadgeArtwork, sampleBadge } from './badge-print';

export default function BadgeDesignPreview({ layout }: { layout: BadgeLayout }) {
  return <div className="badge-design-preview" role="group" aria-label="Saved design preview">
    {(['front', ...(layout.flip ? ['back'] : [])] as Array<'front' | 'back'>).map(side => (
      <figure key={side}>
        <figcaption>{side === 'front' ? 'Front' : 'Back'}</figcaption>
        <div className="badge-design-preview__stage">
          <svg role="img" aria-label={side === 'front' ? 'Front badge preview' : 'Back badge preview'}
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            style={{ width: `min(100%, ${280 * layout.width / layout.height}px)` }}
            fontFamily="Arial, sans-serif">
            <BadgeArtwork layout={layout} badge={sampleBadge} side={side} />
          </svg>
        </div>
      </figure>
    ))}
  </div>;
}
