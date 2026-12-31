// Checklist card, help drawer, role focus picker, Guide Hub and first-run dialog.

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type {
  GuideChecklistItemView,
  GuideEventKind,
  GuideRoleOption,
  GuideTourSummary,
} from '../core';
import { useGuideContext, useGuideModal, useGuideView } from './context';
import {
  Badge,
  Button,
  Icon,
  IconButton,
  Overlay,
  SectionLabel,
  ShortcutRow,
  cx,
  trapTab,
  useFocusReturn,
  type IconName,
} from './ui';

function useSend() {
  const { controller, windowId } = useGuideContext();
  return (kind: GuideEventKind, arg = '') => controller.handleWindowEvent(windowId, kind, arg);
}

function ChecklistRow({
  item,
  onOpen,
  compact,
}: {
  item: GuideChecklistItemView;
  onOpen(): void;
  compact?: boolean;
}) {
  const { strings } = useGuideContext();
  const send = useSend();
  return (
    <li className={cx('ob-item', item.completed && 'ob-item--done', compact && 'ob-item--compact')}>
      <button type="button" className="ob-item__main" onClick={onOpen}>
        <span className="ob-item__mark">
          <Icon name={item.completed ? 'circle-check' : 'check'} />
        </span>
        <span className="ob-item__text">
          <span className="ob-item__title">
            {item.title}
            {item.completed && <span className="ob-sr-only"> ({strings.completedItem})</span>}
          </span>
          {item.summary !== '' && <span className="ob-item__summary">{item.summary}</span>}
        </span>
      </button>
      {item.manual && !item.completed && (
        <Button variant={compact ? 'ghost' : 'outline'} onClick={() => send('complete-checklist', item.id)}>
          {strings.markDone}
        </Button>
      )}
    </li>
  );
}

/** Floating starter checklist. Items complete from what the person really does. */
export function GuideChecklistCard() {
  const view = useGuideView();
  const { strings } = useGuideContext();
  const send = useSend();
  const [collapsed, setCollapsed] = useState(false);
  const listId = useId();
  if (!view.checklistOpen) return null;
  const { checklistDone: done, checklistTotal: total } = view;
  const complete = total > 0 && done >= total;

  return (
    <Overlay className="ob-layer ob-checklist-layer">
      <section className="ob-card ob-checklist" aria-label={strings.checklistLabel}>
        <div className="ob-row">
          <strong className="ob-grow ob-ellipsis">{strings.gettingStarted}</strong>
          {view.activeRoleId !== '' && <Badge tone="accent">{view.activeRoleLabel}</Badge>}
          <Badge tone={complete ? 'success' : 'neutral'} mono>
            {strings.progress(done, total)}
          </Badge>
          <IconButton
            label={collapsed ? strings.expandChecklist : strings.collapseChecklist}
            icon={<Icon name={collapsed ? 'chevron-up' : 'chevron-down'} size={13} />}
            aria-expanded={!collapsed}
            aria-controls={listId}
            onClick={() => setCollapsed(!collapsed)}
          />
          <IconButton
            label={strings.closeChecklist}
            icon={<Icon name="close" size={13} />}
            onClick={() => send('close-checklist')}
          />
        </div>
        <div
          className={cx('ob-progress', complete && 'ob-progress--done')}
          role="progressbar"
          aria-label={strings.gettingStarted}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
        >
          <span style={{ width: `${total > 0 ? Math.min(100, (done / total) * 100) : 0}%` }} />
        </div>
        {!collapsed && (
          <ul id={listId} className="ob-list ob-checklist__items">
            {view.checklist.map((item) => (
              <ChecklistRow
                key={item.id}
                item={item}
                compact
                onOpen={() => send('open-checklist-item', item.id)}
              />
            ))}
          </ul>
        )}
      </section>
    </Overlay>
  );
}

function TourCountBadge({ tour }: { tour: GuideTourSummary }) {
  const { strings } = useGuideContext();
  return (
    <Badge tone={tour.completed ? 'success' : 'neutral'}>
      {tour.completed ? strings.done : strings.steps(tour.stepCount)}
    </Badge>
  );
}

/** The `?` drawer: what the panel in use is for, common tasks, shortcuts and related tours. */
export function GuideHelpDrawer() {
  const view = useGuideView();
  if (!view.helpOpen) return null;
  return <HelpDrawer />;
}

function HelpDrawer() {
  const view = useGuideView();
  const { strings } = useGuideContext();
  const send = useSend();
  const drawer = useRef<HTMLElement>(null);
  useFocusReturn(drawer, true);

  return (
    <Overlay className="ob-layer ob-help-layer">
      <aside
        ref={drawer}
        className="ob-card ob-help"
        aria-label={view.helpTitle !== '' ? strings.helpFor(view.helpTitle) : strings.contextualHelp}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          event.stopPropagation();
          send('close-help');
        }}
      >
        <header className="ob-surface-header">
          <Icon name="book" size={15} />
          <h2 className="ob-grow ob-ellipsis">{view.helpTitle !== '' ? view.helpTitle : strings.help}</h2>
          <IconButton
            label={strings.closeHelp}
            icon={<Icon name="close" size={15} />}
            onClick={() => send('close-help')}
          />
        </header>

        <div className="ob-help__body">
          {view.helpPurpose !== '' && <p className="ob-text ob-text--muted">{view.helpPurpose}</p>}

          {view.helpTasks.length > 0 && (
            <section>
              <SectionLabel>{strings.commonTasks}</SectionLabel>
              <ul className="ob-list">
                {view.helpTasks.map((task, index) => (
                  <li key={index} className="ob-item ob-item--static">
                    <span className="ob-grow">{task.label}</span>
                    {task.anchorId !== '' && (
                      <Button variant="ghost" onClick={() => send('show-me', task.anchorId)}>
                        {strings.showMe}
                      </Button>
                    )}
                    {(task.tourId !== '' || task.actionId !== '') && (
                      <Button
                        onClick={() =>
                          task.tourId !== ''
                            ? send('start-tour', task.tourId)
                            : send('run-action', task.actionId)
                        }
                      >
                        {task.tourId !== '' ? strings.guide : strings.run}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {view.panelShortcuts.length > 0 && (
            <section>
              <SectionLabel>{strings.panelShortcuts}</SectionLabel>
              <ul className="ob-list ob-list--plain">
                {view.panelShortcuts.map((s, i) => (
                  <ShortcutRow key={i} keys={s.keys} description={s.description} />
                ))}
              </ul>
            </section>
          )}

          {view.globalShortcuts.length > 0 && (
            <section>
              <SectionLabel>{strings.globalShortcuts}</SectionLabel>
              <ul className="ob-list ob-list--plain">
                {view.globalShortcuts.map((s, i) => (
                  <ShortcutRow key={i} keys={s.keys} description={s.description} />
                ))}
              </ul>
            </section>
          )}

          {view.helpTours.length > 0 && (
            <section>
              <SectionLabel>{strings.relatedTours}</SectionLabel>
              <ul className="ob-list">
                {view.helpTours.map((tour) => (
                  <li key={tour.id} className="ob-item">
                    <button
                      type="button"
                      className="ob-item__main"
                      onClick={() => send('start-tour', tour.id)}
                    >
                      <span className="ob-item__text">
                        <span className="ob-item__title">{tour.title}</span>
                        {tour.description !== '' && (
                          <span className="ob-item__summary">{tour.description}</span>
                        )}
                      </span>
                      <TourCountBadge tour={tour} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <footer className="ob-surface-footer">
          <Button
            variant="primary"
            size="sm"
            fullWidth
            onClick={() => {
              send('close-help');
              send('open-hub');
            }}
          >
            {strings.openHub}
          </Button>
          {view.checklistTotal > 0 && (
            <Button
              size="sm"
              onClick={() => {
                send('close-help');
                send('open-checklist');
              }}
            >
              {strings.checklist}
            </Button>
          )}
        </footer>
      </aside>
    </Overlay>
  );
}

export interface RoleFocusPickerProps {
  roles: GuideRoleOption[];
  selectedId: string;
  showEverything: boolean;
  onSelect(roleId: string): void;
  onShowEverything(): void;
}

/** Role focus cards, used in the first-run dialog and the Guide Hub. */
export function RoleFocusPicker({
  roles,
  selectedId,
  showEverything,
  onSelect,
  onShowEverything,
}: RoleFocusPickerProps) {
  const { strings } = useGuideContext();
  return (
    <div className="ob-roles">
      <div className="ob-roles__list" role="radiogroup" aria-label={strings.chooseFocus}>
        {roles.map((role) => {
          const selected = !showEverything && selectedId === role.id;
          return (
            <button
              key={role.id}
              type="button"
              role="radio"
              aria-checked={selected}
              className={cx('ob-role', selected && 'ob-role--selected')}
              onClick={() => onSelect(role.id)}
            >
              <span className="ob-item__text">
                <span className="ob-item__title">{role.label}</span>
                {role.description !== '' && <span className="ob-item__summary">{role.description}</span>}
              </span>
              {selected && <Badge tone="accent">{strings.selected}</Badge>}
            </button>
          );
        })}
      </div>
      <Button
        variant={showEverything ? 'secondary' : 'ghost'}
        aria-pressed={showEverything}
        onClick={onShowEverything}
      >
        {showEverything ? strings.showingEverything : strings.showEverything}
      </Button>
    </div>
  );
}

function EmptyNote({ icon, title, body }: { icon: IconName; title: string; body: string }) {
  return (
    <div className="ob-note">
      <Icon name={icon} size={20} />
      <strong>{title}</strong>
      <span>{body}</span>
    </div>
  );
}

type HubTab = 'tours' | 'topics' | 'tasks' | 'shortcuts';
const HUB_TABS: readonly HubTab[] = ['tours', 'topics', 'tasks', 'shortcuts'];

/** The Guide Hub: offline search over tours, topics, starter tasks and shortcuts. */
export function GuideHub() {
  const view = useGuideView();
  if (!view.hubOpen) return null;
  return <HubDialog />;
}

function HubDialog() {
  const view = useGuideView();
  const { strings } = useGuideContext();
  const send = useSend();
  const dialog = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<HubTab>('tours');
  const baseId = useId();
  useGuideModal(true);
  useFocusReturn(dialog, true);

  const tabLabel: Record<HubTab, string> = {
    tours: strings.tabTours,
    topics: strings.tabTopics,
    tasks: strings.tabTasks,
    shortcuts: strings.tabShortcuts,
  };
  const onTabKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = HUB_TABS[(HUB_TABS.indexOf(tab) + step + HUB_TABS.length) % HUB_TABS.length]!;
    setTab(next);
    dialog.current?.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus();
  };
  // Leaving the hub for a tour or a pointer: close it, then act.
  const leave = (kind: GuideEventKind, arg: string) => {
    send('close-hub');
    send(kind, arg);
  };

  return (
    <Overlay className="ob-layer ob-modal-layer">
      <div className="ob-backdrop" onClick={() => send('close-hub')} />
      <div
        ref={dialog}
        className="ob-card ob-hub"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${baseId}-title`}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            send('close-hub');
          } else {
            trapTab(event, dialog.current);
          }
        }}
      >
        <header className="ob-surface-header">
          <Icon name="book" size={16} />
          <h2 id={`${baseId}-title`} className="ob-grow">
            {strings.hubTitle}
          </h2>
          {view.activeRoleId !== '' && !view.showEverything && (
            <Badge tone="accent">{view.activeRoleLabel}</Badge>
          )}
          <Button variant="ghost" onClick={() => send('reset-guide')}>
            {strings.resetGuide}
          </Button>
          <IconButton
            label={strings.closeHub}
            icon={<Icon name="close" size={16} />}
            onClick={() => send('close-hub')}
          />
        </header>

        <div className="ob-hub__tools">
          <div className="ob-search">
            <Icon name="search" size={15} />
            <input
              type="search"
              data-autofocus
              aria-label={strings.searchLabel}
              placeholder={strings.searchPlaceholder}
              value={view.searchQuery}
              onChange={(event) => send('search-changed', event.target.value)}
            />
            {view.searchQuery !== '' && (
              <IconButton
                label={strings.clearSearch}
                icon={<Icon name="close" size={13} />}
                onClick={() => send('search-changed', '')}
              />
            )}
          </div>
          <div className="ob-row">
            <div className="ob-tabs" role="tablist" aria-label={strings.sections} onKeyDown={onTabKey}>
              {HUB_TABS.map((id) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  id={`${baseId}-tab-${id}`}
                  data-tab={id}
                  aria-selected={tab === id}
                  aria-controls={`${baseId}-panel`}
                  tabIndex={tab === id ? 0 : -1}
                  className={cx('ob-tab', tab === id && 'ob-tab--selected')}
                  onClick={() => setTab(id)}
                >
                  {tabLabel[id]}
                </button>
              ))}
            </div>
            <span className="ob-spacer" />
            {view.roles.length > 0 && (
              <Button
                variant={view.showEverything ? 'secondary' : 'outline'}
                aria-pressed={view.showEverything}
                onClick={() => send('show-everything', view.showEverything ? 'false' : 'true')}
              >
                {view.showEverything ? strings.showingEverything : strings.showEverything}
              </Button>
            )}
          </div>
        </div>

        <div
          className="ob-hub__content"
          role="tabpanel"
          id={`${baseId}-panel`}
          aria-labelledby={`${baseId}-tab-${tab}`}
        >
          {tab === 'tours' &&
            (view.tours.length === 0 ? (
              <EmptyNote icon="book" title={strings.noToursTitle} body={strings.noToursBody} />
            ) : (
              <ul className="ob-list">
                {view.tours.map((tour) => (
                  <li key={tour.id} className="ob-item ob-item--static ob-item--roomy">
                    <span className="ob-item__text">
                      <span className="ob-item__title ob-row ob-row--wrap">
                        {tour.title}
                        {tour.practice && <Badge tone="warning">{strings.practice}</Badge>}
                        {tour.completed && <Badge tone="success">{strings.completed}</Badge>}
                        <Badge mono>{strings.steps(tour.stepCount)}</Badge>
                      </span>
                      {tour.description !== '' && (
                        <span className="ob-item__summary ob-item__summary--wrap">{tour.description}</span>
                      )}
                    </span>
                    <Button
                      size="sm"
                      variant={tour.completed ? 'outline' : 'primary'}
                      aria-label={`${tour.completed ? strings.replay : strings.start}: ${tour.title}`}
                      onClick={() => leave('start-tour', tour.id)}
                    >
                      {tour.completed ? strings.replay : strings.start}
                    </Button>
                  </li>
                ))}
              </ul>
            ))}

          {tab === 'topics' &&
            (view.topics.length === 0 ? (
              <EmptyNote icon="search" title={strings.noTopicsTitle} body={strings.noTopicsBody} />
            ) : (
              <ul className="ob-list">
                {view.topics.map((topic) => (
                  <li key={topic.id} className="ob-item ob-item--static ob-item--roomy ob-item--stack">
                    <span className="ob-item__title">{topic.question}</span>
                    {topic.answer !== '' && <p className="ob-text ob-text--muted">{topic.answer}</p>}
                    <span className="ob-row">
                      {topic.anchorId !== '' && (
                        <Button variant="primary" onClick={() => leave('show-me', topic.anchorId)}>
                          {strings.showMe}
                        </Button>
                      )}
                      {topic.tourId !== '' && (
                        <Button onClick={() => leave('start-tour', topic.tourId)}>{strings.startTour}</Button>
                      )}
                      {topic.actionId !== '' && (
                        <Button variant="ghost" onClick={() => leave('run-action', topic.actionId)}>
                          {strings.run}
                        </Button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            ))}

          {tab === 'tasks' && (
            <>
              {view.roles.length > 0 && (
                <section>
                  <SectionLabel>{strings.focus}</SectionLabel>
                  <RoleFocusPicker
                    roles={view.roles}
                    selectedId={view.activeRoleId}
                    showEverything={view.showEverything}
                    onSelect={(id) => send('select-role', id)}
                    onShowEverything={() => send('show-everything', 'true')}
                  />
                </section>
              )}
              <section>
                <div className="ob-row">
                  <SectionLabel>{strings.starterTasks}</SectionLabel>
                  <span className="ob-spacer" />
                  <Badge
                    tone={
                      view.checklistTotal > 0 && view.checklistDone >= view.checklistTotal
                        ? 'success'
                        : 'neutral'
                    }
                    mono
                  >
                    {strings.progress(view.checklistDone, view.checklistTotal)}
                  </Badge>
                </div>
                <ul className="ob-list">
                  {view.checklist.map((item) => (
                    <ChecklistRow
                      key={item.id}
                      item={item}
                      onOpen={() => {
                        if (item.tourId !== '' || item.actionId !== '' || item.panelId !== '') {
                          leave('open-checklist-item', item.id);
                        }
                      }}
                    />
                  ))}
                </ul>
              </section>
            </>
          )}

          {tab === 'shortcuts' &&
            (view.panelShortcuts.length === 0 && view.globalShortcuts.length === 0 ? (
              <EmptyNote icon="key" title={strings.noShortcutsTitle} body={strings.noShortcutsBody} />
            ) : (
              <>
                {view.panelShortcuts.length > 0 && (
                  <section>
                    <SectionLabel>{strings.activePanel}</SectionLabel>
                    <ul className="ob-list ob-list--plain">
                      {view.panelShortcuts.map((s, i) => (
                        <ShortcutRow key={i} keys={s.keys} description={s.description} />
                      ))}
                    </ul>
                  </section>
                )}
                {view.globalShortcuts.length > 0 && (
                  <section>
                    <SectionLabel>{strings.global}</SectionLabel>
                    <ul className="ob-list ob-list--plain">
                      {view.globalShortcuts.map((s, i) => (
                        <ShortcutRow key={i} keys={s.keys} description={s.description} />
                      ))}
                    </ul>
                  </section>
                )}
              </>
            ))}
        </div>
      </div>
    </Overlay>
  );
}

export interface FirstRunDialogProps {
  /** Shown under the manifest's welcome text, above the role picker. */
  children?: ReactNode;
}

/** The first-run welcome: skippable, with a role focus to choose. */
export function FirstRunDialog({ children }: FirstRunDialogProps) {
  const view = useGuideView();
  if (!view.firstRunOpen) return null;
  return <FirstRun>{children}</FirstRun>;
}

function FirstRun({ children }: FirstRunDialogProps) {
  const view = useGuideView();
  const { strings } = useGuideContext();
  const send = useSend();
  const dialog = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useGuideModal(true);
  useFocusReturn(dialog, true);

  return (
    <Overlay className="ob-layer ob-modal-layer ob-modal-layer--top">
      <div className="ob-backdrop" onClick={() => send('dismiss-first-run')} />
      <div
        ref={dialog}
        className="ob-card ob-first-run"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            send('dismiss-first-run');
          } else {
            trapTab(event, dialog.current);
          }
        }}
      >
        <header className="ob-surface-header">
          <h2 id={titleId} className="ob-grow">
            {view.welcomeTitle !== '' ? view.welcomeTitle : strings.welcome}
          </h2>
          <IconButton
            label={strings.close}
            icon={<Icon name="close" size={16} />}
            onClick={() => send('dismiss-first-run')}
          />
        </header>
        <div className="ob-first-run__body">
          {view.welcomeBody !== '' && <p className="ob-text ob-text--muted">{view.welcomeBody}</p>}
          {children}
          {view.roles.length > 0 && (
            <RoleFocusPicker
              roles={view.roles}
              selectedId={view.activeRoleId}
              showEverything={view.showEverything}
              onSelect={(id) => send('select-role', id)}
              onShowEverything={() => send('show-everything', 'true')}
            />
          )}
        </div>
        <footer className="ob-surface-footer ob-surface-footer--end">
          <Button size="sm" onClick={() => send('dismiss-first-run')}>
            {strings.skip}
          </Button>
          <Button
            size="sm"
            variant="primary"
            data-autofocus
            onClick={() => send('first-run-start', view.activeRoleId)}
          >
            {strings.startTour}
          </Button>
        </footer>
      </div>
    </Overlay>
  );
}
