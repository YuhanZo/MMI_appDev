import { useEffect, useId, useRef } from 'react'
import './album.css'

/** A one-time note for the 10th, 25th or 50th completed practice interview, styled like an album card. */
export default function MilestoneDialog({ milestone, onClose }: { milestone: number; onClose: () => void }) {
  const titleId = useId()
  const ringId = `milestone-ring-${titleId.replace(/[^a-zA-Z0-9_-]/g, '')}`
  const close = useRef<HTMLButtonElement>(null)
  useEffect(() => close.current?.focus(), [])
  return (
    <div className="modal-backdrop" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="modal album-skin milestone-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <span className="album-card-frame" aria-hidden="true" />
        <div className="milestone-medal" aria-hidden="true">
          <svg viewBox="0 0 128 128">
            <defs>
              <path id={ringId} d="M64 64 m-54 0 a54 54 0 1 1 108 0 a54 54 0 1 1 -108 0" />
            </defs>
            <circle cx="64" cy="64" r="44" className="album-ring-dots" />
            <text>
              <textPath href={`#${ringId}`}>
                {`MILESTONE · ${milestone} INTERVIEWS · MILESTONE · ${milestone} INTERVIEWS ·`}
              </textPath>
            </text>
          </svg>
          <span className="milestone-number album-foil">{milestone}</span>
        </div>
        <h2 id={titleId}>{milestone} interviews completed</h2>
        <p>You've finished {milestone} practice interviews. Every one is a card in your Interview Album. Keep going!</p>
        <div className="modal-actions">
          <button type="button" className="btn-filled" ref={close} onClick={onClose}>
            Thanks
          </button>
        </div>
      </div>
    </div>
  )
}
