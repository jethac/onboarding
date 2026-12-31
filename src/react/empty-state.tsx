// Honest empty states: say why an area is empty and what to do next.

import type { ReactNode } from 'react';
import type { EmptyStateKind } from '../core';
import { useGuideContext, useGuideView } from './context';
import { Badge, Button, Icon, cx, type BadgeTone, type IconName } from './ui';

const KIND_ICON: Record<EmptyStateKind, IconName> = {
  not_configured: 'settings',
  no_data_yet: 'sparkles',
  filtered_empty: 'filter',
  permission_limited: 'lock',
};

const KIND_TONE: Record<EmptyStateKind, BadgeTone> = {
  not_configured: 'accent',
  no_data_yet: 'neutral',
  filtered_empty: 'warning',
  permission_limited: 'danger',
};

export interface HonestEmptyStateProps {
  /** Why the area is empty. Never show "no data" when the cause is setup or access. */
  kind?: EmptyStateKind;
  /** Whose empty state to take from the manifest. Left out, the general one is used. */
  panelId?: string;
  /** Replaces the manifest's title. */
  title?: string;
  /** Replaces the manifest's description. */
  description?: string;
  /** Replaces the manifest's primary button; then only `onPrimary` runs. */
  primaryAction?: string;
  secondaryAction?: string;
  onPrimary?: () => void;
  onSecondary?: () => void;
  /** Label of the help link. Defaults to "Show me" when there is something to show. */
  helpLabel?: string;
  /** Topic the help link opens. Defaults to the manifest's `guide_topic_id`. */
  topicId?: string;
  /** Control the help link points at, instead of opening a topic. */
  anchorId?: string;
  onHelp?: () => void;
  /** For short panels: no icon and less padding, so the buttons stay in view. */
  compact?: boolean;
  className?: string;
  children?: ReactNode;
}

/**
 * An empty state that tells the truth. Its text and buttons come from the
 * manifest (`empty_states`, or the panel's own); the manifest's actions run
 * through the guide, so practice mode can stop them.
 */
export function HonestEmptyState({
  kind = 'no_data_yet',
  panelId,
  title,
  description,
  primaryAction,
  secondaryAction,
  onPrimary,
  onSecondary,
  helpLabel,
  topicId,
  anchorId,
  onHelp,
  compact,
  className,
  children,
}: HonestEmptyStateProps) {
  const { controller, windowId, strings, theme } = useGuideContext();
  // Re-resolve when the locale changes.
  const { locale } = useGuideView();
  const spec = controller.emptyState(kind, panelId);
  void locale;

  const resolvedTitle = title || spec.title || strings.emptyTitle[kind];
  const resolvedDescription = description || spec.description;
  const primary = primaryAction || spec.primaryLabel;
  const secondary = secondaryAction || spec.secondaryLabel;
  const topic = topicId || (anchorId ? '' : spec.guideTopicId);
  const help = helpLabel || (topic || anchorId ? strings.showMe : '');

  return (
    <div
      className={cx('ob-root', 'ob-empty', `ob-empty--${kind}`, compact && 'ob-empty--compact', className)}
      data-ob-theme={theme}
      role="group"
      aria-label={resolvedTitle}
    >
      {!compact && (
        <span className="ob-empty__icon">
          <Icon name={KIND_ICON[kind]} size={22} />
        </span>
      )}
      <strong className="ob-empty__title">{resolvedTitle}</strong>
      {resolvedDescription !== '' && <p className="ob-text ob-text--muted">{resolvedDescription}</p>}
      {children}
      {(primary !== '' || secondary !== '') && (
        <div className="ob-row ob-row--center">
          {primary !== '' && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                onPrimary?.();
                if (!primaryAction && spec.primaryActionId !== '') {
                  controller.handleWindowEvent(windowId, 'run-action', spec.primaryActionId);
                }
              }}
            >
              {primary}
            </Button>
          )}
          {secondary !== '' && (
            <Button
              size="sm"
              onClick={() => {
                onSecondary?.();
                if (!secondaryAction && spec.secondaryActionId !== '') {
                  controller.handleWindowEvent(windowId, 'run-action', spec.secondaryActionId);
                }
              }}
            >
              {secondary}
            </Button>
          )}
        </div>
      )}
      <div className="ob-row ob-row--center">
        <Badge tone={KIND_TONE[kind]}>{strings.emptyBadge[kind]}</Badge>
        {help !== '' && (
          <Button
            variant="ghost"
            onClick={() => {
              onHelp?.();
              if (anchorId) controller.handleWindowEvent(windowId, 'show-me', anchorId);
              else if (topic) controller.handleWindowEvent(windowId, 'open-topic', topic);
            }}
          >
            {help}
          </Button>
        )}
      </div>
    </div>
  );
}
