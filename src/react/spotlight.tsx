// Spotlight tour overlay, beacons and the practice banner.

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { DEFAULT_CARD_WIDTH, type GuideBeaconView, type GuideEventKind } from '../core';
import { useGuideContext, useGuideView } from './context';
import { Badge, Button, Icon, IconButton, Overlay, cx, useFocusReturn } from './ui';

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/**
 * The tour overlay: a dimmed scrim with a cutout around the target, and the
 * step card beside it. It dims without blocking and never traps focus, so the
 * person can use the control (or anything else) and the tour catches up.
 */
export function GuideSpotlightOverlay() {
  const view = useGuideView();
  const { windowId, modalDepth } = useGuideContext();
  const spot = view.spotlight;
  // A dialog the step opened comes first, as do help and the hub: the tour waits behind them.
  const shown =
    spot.active && spot.windowId === windowId && modalDepth === 0 && !view.helpOpen && !view.hubOpen;
  if (!shown) return null;

  const hasCutout = spot.targetVisible && spot.targetW > 0 && spot.targetH > 0;
  const x = Math.max(0, spot.targetX);
  const y = Math.max(0, spot.targetY);
  const right = Math.max(x, spot.targetX + spot.targetW);
  const bottom = Math.max(y, spot.targetY + spot.targetH);

  return (
    <Overlay className="ob-layer ob-spotlight">
      {hasCutout ? (
        <>
          <div className="ob-scrim" style={{ top: 0, left: 0, right: 0, height: y }} />
          <div className="ob-scrim" style={{ top: bottom, left: 0, right: 0, bottom: 0 }} />
          <div className="ob-scrim" style={{ top: y, left: 0, width: x, height: bottom - y }} />
          <div className="ob-scrim" style={{ top: y, left: right, right: 0, height: bottom - y }} />
          <div
            className="ob-spotlight__ring"
            style={{ top: y - 2, left: x - 2, width: right - x + 4, height: bottom - y + 4 }}
          />
        </>
      ) : (
        <div className="ob-scrim" style={{ inset: 0 }} />
      )}
      <SpotlightCard />
    </Overlay>
  );
}

function SpotlightCard() {
  const { spotlight: spot } = useGuideView();
  const { controller, windowId, strings } = useGuideContext();
  const card = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useFocusReturn(card, false);

  // Tell the controller how tall the card wants to be, so that it places a
  // card that shows its whole text. Measured only at full width.
  useLayoutEffect(() => {
    const cardEl = card.current;
    const bodyEl = body.current;
    if (!cardEl || !bodyEl || cardEl.clientWidth < DEFAULT_CARD_WIDTH - 2) return;
    const natural = cardEl.offsetHeight - bodyEl.clientHeight + bodyEl.scrollHeight;
    if (natural > 0) controller.setCardSize(DEFAULT_CARD_WIDTH, Math.ceil(natural));
  }, [controller, spot.stepId, spot.title, spot.body, spot.prompt, spot.checkPrompt, spot.cardW]);

  const act = (kind: GuideEventKind) => controller.handleWindowEvent(windowId, kind);
  const isLast = spot.stepCount > 0 && spot.stepIndex + 1 >= spot.stepCount;
  const heading = spot.title !== '' ? spot.title : spot.tourTitle;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      act('tour-cancel');
    } else if (event.key === 'ArrowLeft' && spot.canBack) {
      act('tour-back');
    } else if (event.key === 'ArrowRight' && spot.canNext) {
      act(spot.kind === 'check' ? 'tour-check-confirm' : 'tour-next');
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div
      ref={card}
      className="ob-card ob-spotlight__card"
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      tabIndex={-1}
      data-side={spot.cardSide}
      data-step={spot.stepId}
      style={{ left: spot.cardX, top: spot.cardY, width: spot.cardW, height: spot.cardH }}
      onKeyDown={onKeyDown}
    >
      <div className="ob-spotlight__header">
        <span className="ob-spotlight__tour">{spot.tourTitle}</span>
        {spot.practiceActive && <Badge tone="warning">{strings.practice}</Badge>}
        {spot.stepCount > 0 && (
          <Badge tone="accent" mono>
            {strings.stepOf(spot.stepIndex + 1, spot.stepCount)}
          </Badge>
        )}
        <IconButton label={strings.closeTour} icon={<Icon name="close" />} onClick={() => act('tour-cancel')} />
      </div>

      <div ref={body} className="ob-spotlight__body" aria-live="polite">
        <h2 id={titleId} className="ob-spotlight__title">
          {heading}
        </h2>
        {spot.body !== '' && <p className="ob-text">{spot.body}</p>}
        {spot.kind === 'action' && spot.prompt !== '' && (
          <div className="ob-callout ob-callout--accent">
            <Icon name="sparkles" />
            <div>
              <strong>{strings.tryIt}</strong>
              <span>{spot.prompt}</span>
            </div>
          </div>
        )}
        {spot.kind === 'check' && spot.checkPrompt !== '' && (
          <div className="ob-callout ob-callout--warning">
            <Icon name="info" />
            <div>
              <strong>{strings.quickCheck}</strong>
              <span>{spot.checkPrompt}</span>
            </div>
          </div>
        )}
      </div>

      <div className="ob-spotlight__footer">
        <Button variant="ghost" onClick={() => act('tour-skip')}>
          {strings.skip}
        </Button>
        <span className="ob-spacer" />
        <Button disabled={!spot.canBack} onClick={() => act('tour-back')}>
          {strings.back}
        </Button>
        {spot.kind === 'check' ? (
          <Button variant="success" onClick={() => act('tour-check-confirm')}>
            {strings.checkedContinue}
          </Button>
        ) : (
          <Button variant="primary" disabled={!spot.canNext} onClick={() => act('tour-next')}>
            {isLast ? strings.done : strings.next}
          </Button>
        )}
      </div>
    </div>
  );
}

/** Pulsing markers on controls worth noticing. Each opens a tip and can be dismissed for good. */
export function GuideBeaconsLayer() {
  const view = useGuideView();
  const { windowId } = useGuideContext();
  const [openId, setOpenId] = useState('');
  const beacons = view.beacons.filter((beacon) => beacon.windowId === windowId);
  if (beacons.length === 0) return null;
  return (
    <Overlay className="ob-layer ob-beacons">
      {beacons.map((beacon) => (
        <Beacon
          key={beacon.id}
          beacon={beacon}
          open={openId === beacon.id}
          onOpenChange={(open) => setOpenId(open ? beacon.id : '')}
        />
      ))}
    </Overlay>
  );
}

function Beacon({
  beacon,
  open,
  onOpenChange,
}: {
  beacon: GuideBeaconView;
  open: boolean;
  onOpenChange(open: boolean): void;
}) {
  const { controller, windowId, strings, viewport } = useGuideContext();
  const [width, height] = viewport;
  const popover = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLButtonElement>(null);
  const [popHeight, setPopHeight] = useState(140);
  const titleId = useId();

  useLayoutEffect(() => {
    const measured = popover.current?.offsetHeight ?? 0;
    if (open && measured > 0) setPopHeight(measured);
  }, [open, beacon.title, beacon.body]);
  useEffect(() => {
    if (open) popover.current?.focus();
  }, [open]);

  const dotX = clamp(beacon.x + Math.max(0, beacon.w - 2), 12, Math.max(12, width - 20));
  const dotY = clamp(beacon.y - 4, 4, Math.max(4, height - 20));
  const popW = Math.min(290, Math.max(200, width - 24));
  const fitsRight = dotX + 24 + popW <= width - 12;
  const popX = clamp(fitsRight ? dotX + 20 : dotX - popW - 8, 12, Math.max(12, width - popW - 12));
  const popY = clamp(dotY - 6, 12, Math.max(12, height - popHeight - 12));

  const close = () => {
    onOpenChange(false);
    dot.current?.focus();
  };
  const send = (kind: GuideEventKind, arg: string) => controller.handleWindowEvent(windowId, kind, arg);

  return (
    <>
      <button
        ref={dot}
        type="button"
        className="ob-beacon"
        style={{ left: dotX, top: dotY }}
        aria-label={strings.tip(beacon.title)}
        aria-expanded={open}
        data-beacon={beacon.id}
        onClick={() => onOpenChange(!open)}
      />
      {open && (
        <div
          ref={popover}
          className="ob-card ob-beacon__popover"
          role="dialog"
          aria-modal="false"
          aria-labelledby={titleId}
          tabIndex={-1}
          style={{ left: popX, top: popY, width: popW }}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            close();
          }}
        >
          <div className="ob-row">
            <strong id={titleId} className="ob-grow ob-ellipsis">
              {beacon.title}
            </strong>
            <IconButton label={strings.closeTip} icon={<Icon name="close" size={13} />} onClick={close} />
          </div>
          {beacon.body !== '' && <p className="ob-text ob-text--muted">{beacon.body}</p>}
          <div className="ob-row">
            {beacon.actionLabel !== '' && (
              <Button
                variant="primary"
                onClick={() => {
                  onOpenChange(false);
                  if (beacon.tourId !== '') send('start-tour', beacon.tourId);
                  else send('beacon-action', beacon.id);
                }}
              >
                {beacon.actionLabel}
              </Button>
            )}
            <Button
              onClick={() => {
                onOpenChange(false);
                send('dismiss-beacon', beacon.id);
              }}
            >
              {strings.dismiss}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

export interface GuidePracticeBannerProps {
  /**
   * Render in place, as a strip in your own layout, instead of floating at
   * the top of the window.
   */
  inline?: boolean;
  className?: string;
}

/** Says that practice mode is on, why an action did nothing, and how to leave. */
export function GuidePracticeBanner({ inline, className }: GuidePracticeBannerProps) {
  const view = useGuideView();
  const { controller, windowId, strings, theme } = useGuideContext();
  if (!view.practiceActive) return null;
  const banner = (
    <div
      className={cx('ob-practice', inline && 'ob-practice--inline', inline && 'ob-root', className)}
      data-ob-theme={inline ? theme : undefined}
      role="status"
      aria-label={strings.practiceActive}
    >
      <Icon name="info" />
      <Badge tone="warning">{strings.practice}</Badge>
      <span className="ob-grow">
        {view.practiceBanner !== '' ? view.practiceBanner : strings.practiceFallback}
      </span>
      <Button onClick={() => controller.handleWindowEvent(windowId, 'exit-practice')}>
        {strings.exitPractice}
      </Button>
    </div>
  );
  return inline ? banner : <Overlay className="ob-layer ob-practice-layer">{banner}</Overlay>;
}
