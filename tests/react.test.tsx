// The components, driven the way a person would, in jsdom with mocked geometry.

import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GuideAnchor,
  GuideController,
  GuideHelpButton,
  GuideLayer,
  GuidePanel,
  GuideProvider,
  HonestEmptyState,
  MemoryGuideStore,
  checkCoverage,
  coverageEnvFromLive,
  rectsIntersect,
  useGuide,
  useGuideAction,
  useGuideAnchor,
  useGuideRoleLayout,
  type PracticeHook,
} from '../src';
import { sampleManifest } from './fixtures';

// jsdom lays nothing out: elements say where they are with data-rect="x,y,w,h".
beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const [x = 0, y = 0, w = 0, h = 0] = (this.getAttribute('data-rect') ?? '').split(',').map(Number);
    return { x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, toJSON: () => ({}) };
  });
});

interface Log {
  added: number;
  exported: number;
  deleted: number;
  layouts: string[];
}

function Workbench({ log, showOptions }: { log: Log; showOptions: boolean }) {
  const guide = useGuide();
  const [pieces, setPieces] = useState(0);
  const add = useGuideAction('piece.add', () => {
    log.added += 1;
    setPieces((count) => count + 1);
    guide.recordEvent('event.piece_added');
  });
  const exportPiece = useGuideAction('piece.export', () => {
    log.exported += 1;
    guide.recordEvent('event.exported');
  });
  const remove = useGuideAction('project.delete', () => {
    log.deleted += 1;
  });
  useGuideAction('settings.choose_output', () => undefined);
  useGuideAction('filter.clear', () => undefined);
  useGuideAction('workspace.request_access', () => undefined);
  useGuideRoleLayout('layout-design', () => log.layouts.push('layout-design'));
  useGuideRoleLayout('layout-review', () => log.layouts.push('layout-review'));
  const exportRef = useGuideAnchor('btn-export');

  return (
    <div>
      <header>
        <GuideHelpButton />
      </header>
      <GuidePanel id="panel-canvas" data-rect="0,48,512,720" data-testid="canvas">
        <GuideAnchor id="btn-add">
          <button data-rect="40,60,96,32" onClick={add}>
            Add piece
          </button>
        </GuideAnchor>
        <GuideAnchor id="dock-layouts" label="Layouts">
          <button data-rect="400,60,92,28">Layouts</button>
        </GuideAnchor>
        <button onClick={remove}>Delete project</button>
        {pieces === 0 ? (
          <HonestEmptyState kind="no_data_yet" panelId="panel-canvas" />
        ) : (
          <p>{pieces} piece(s)</p>
        )}
      </GuidePanel>
      <GuidePanel id="panel-inspector" data-rect="512,48,512,720" data-testid="inspector">
        <button ref={exportRef} data-rect="880,700,110,36" onClick={exportPiece}>
          Export
        </button>
        {showOptions && (
          <GuideAnchor id="opt-hidden-widget" label="Options">
            <button data-rect="600,300,120,40">Options</button>
          </GuideAnchor>
        )}
      </GuidePanel>
    </div>
  );
}

function setup(options: { store?: MemoryGuideStore; practiceHook?: Partial<PracticeHook>; showOptions?: boolean } = {}) {
  const controller = new GuideController(sampleManifest(), {
    store: options.store,
    anchorRefreshMs: 0,
  });
  const log: Log = { added: 0, exported: 0, deleted: 0, layouts: [] };
  const user = userEvent.setup();
  const utils = render(
    <StrictMode>
      <GuideProvider controller={controller} practiceHook={options.practiceHook} theme="light">
        <Workbench log={log} showOptions={options.showOptions ?? false} />
        <GuideLayer />
      </GuideProvider>
    </StrictMode>,
  );
  return { controller, log, user, ...utils };
}

const card = () => document.querySelector<HTMLElement>('.ob-spotlight__card');
const cardStep = () => card()?.getAttribute('data-step');

describe('first run and a learn-by-doing tour', () => {
  it('welcomes, runs the lesson in practice, follows what the person does and restores after', async () => {
    const entered: string[] = [];
    const exited: string[] = [];
    const practiceHook: PracticeHook = {
      enterSandbox: (id) => void entered.push(id),
      exitSandboxDiscard: (id) => void exited.push(id),
      isActionBlocked: (id) => id === 'project.delete',
    };
    const { controller, log, user } = setup({ practiceHook });

    const welcome = screen.getByRole('dialog', { name: 'Welcome to Forge' });
    expect(within(welcome).getByText('Pick a focus to tailor your layout and tasks.')).toBeVisible();
    await user.click(within(welcome).getByRole('radio', { name: /Designer/ }));
    expect(within(welcome).getByRole('radio', { name: /Designer/ })).toBeChecked();
    expect(log.layouts).toEqual(['layout-design']);

    await user.click(within(welcome).getByRole('button', { name: 'Start tour' }));
    expect(screen.queryByRole('dialog', { name: 'Welcome to Forge' })).toBeNull();

    // The lesson allows practice, so it runs there whatever started it.
    expect(entered).toEqual(['tour-first-piece']);
    expect(screen.getByRole('status', { name: 'Practice mode active' })).toHaveTextContent(
      'changes made during this lesson are discarded',
    );
    const tour = screen.getByRole('dialog', { name: 'Start here' });
    expect(tour).toHaveAttribute('aria-modal', 'false');
    expect(within(tour).getByText('1 / 5')).toBeVisible();
    expect(within(tour).getByRole('button', { name: 'Back' })).toBeDisabled();

    await user.click(within(tour).getByRole('button', { name: 'Next' }));
    expect(cardStep()).toBe('step-add');
    expect(within(card()!).getByText('Click Add')).toBeVisible();

    // A blocked action does nothing, and the banner says why.
    await user.click(screen.getByRole('button', { name: 'Delete project' }));
    expect(log.deleted).toBe(0);
    expect(screen.getByRole('status', { name: 'Practice mode active' })).toHaveTextContent(
      'That action is off during practice',
    );

    // Doing the thing advances the tour; the step without a control is skipped.
    await user.click(screen.getAllByRole('button', { name: 'Add piece' })[0]!);
    expect(log.added).toBe(1);
    expect(cardStep()).toBe('step-check');
    expect(within(card()!).queryByRole('button', { name: 'Next' })).toBeNull();
    await user.click(within(card()!).getByRole('button', { name: 'Checked & continue' }));
    expect(cardStep()).toBe('step-export');

    await user.click(screen.getByRole('button', { name: 'Export' }));
    expect(log.exported).toBe(1);
    expect(card()).toBeNull();
    expect(controller.isTourCompleted('tour-first-piece')).toBe(true);
    expect(exited).toEqual(['tour-first-piece']);
    expect(screen.queryByRole('status', { name: 'Practice mode active' })).toBeNull();

    // The checklist comes back after the lesson: the piece was added and the
    // inspector visited (Export lives there).
    const checklist = screen.getByRole('region', { name: 'Getting started checklist' });
    expect(within(checklist).getByText('2 / 3')).toBeVisible();
    expect(within(checklist).getByRole('button', { name: /Add your first piece.*Completed/ })).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Delete project' }));
    expect(log.deleted).toBe(1);
  });

  it('keeps the card clear of its target and steps with the keyboard', async () => {
    const { controller, user } = setup();
    act(() => void controller.handleEvent('dismiss-first-run'));
    act(() => void controller.handleEvent('start-tour', 'tour-first-piece'));

    for (const [step, target] of [
      ['step-intro', { x: 40, y: 60, w: 96, h: 32 }],
      ['step-add', { x: 40, y: 60, w: 96, h: 32 }],
    ] as const) {
      expect(cardStep()).toBe(step);
      const style = card()!.style;
      const placed = {
        x: parseFloat(style.left),
        y: parseFloat(style.top),
        w: parseFloat(style.width),
        h: parseFloat(style.height),
      };
      expect(rectsIntersect(placed, target)).toBe(false);
      expect(document.querySelector('.ob-spotlight__ring')).toHaveStyle({ left: '38px', top: '58px' });
      card()!.focus();
      await user.keyboard('{ArrowRight}');
    }
    expect(cardStep()).toBe('step-check'); // ArrowRight stepped past the action step
    await user.keyboard('{ArrowLeft}');
    expect(cardStep()).toBe('step-add');
    await user.keyboard('{Escape}');
    expect(card()).toBeNull();
    expect(controller.isPracticeActive()).toBe(false);
  });

  it('shows a step whose control is mounted, in order', async () => {
    const { controller } = setup({ showOptions: true });
    act(() => void controller.handleEvent('dismiss-first-run'));
    act(() => void controller.handleEvent('start-tour', 'tour-first-piece'));
    act(() => void controller.handleEvent('tour-next'));
    act(() => controller.recordAction('piece.add'));
    expect(cardStep()).toBe('step-optional');
    expect(screen.getByRole('dialog', { name: 'Optional widget' })).toBeVisible();
  });
});

describe('help, hub, beacons and empty states', () => {
  it('opens contextual help with ? and points at a control with "Show me"', async () => {
    const { controller, user } = setup();
    act(() => void controller.handleEvent('dismiss-first-run'));

    await user.click(screen.getByTestId('inspector'));
    expect(controller.isChecklistCompleted('chk-visit-inspector')).toBe(true);
    await user.keyboard('?');
    expect(screen.getByRole('complementary', { name: 'Help: Inspector' })).toBeVisible();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('complementary')).toBeNull();

    await user.click(screen.getByTestId('canvas'));
    await user.click(screen.getByRole('button', { name: 'Help' }));
    const help = screen.getByRole('complementary', { name: 'Help: Canvas' });
    expect(within(help).getByText('Arrange and inspect your work.')).toBeVisible();
    expect(within(help).getByText('Ctrl+N')).toBeVisible();
    expect(within(help).getByText('Toggle contextual help')).toBeVisible();
    expect(within(help).getByRole('button', { name: /First piece walkthrough/ })).toBeVisible();

    await user.click(within(help).getByRole('button', { name: 'Show me' }));
    expect(screen.queryByRole('complementary')).toBeNull();
    const pointer = screen.getByRole('dialog', { name: 'Add piece' });
    expect(within(pointer).getByText('Show me')).toBeVisible();
    await user.click(within(pointer).getByRole('button', { name: 'Done' }));
    expect(card()).toBeNull();
  });

  it('searches the hub in plain words and switches role focus', async () => {
    const { controller, user } = setup();
    act(() => void controller.handleEvent('dismiss-first-run'));
    act(() => void controller.handleEvent('open-hub'));

    const hub = screen.getByRole('dialog', { name: 'Guide Hub' });
    expect(hub).toHaveAttribute('aria-modal', 'true');
    const search = within(hub).getByRole('searchbox', { name: 'Search guide' });
    expect(search).toHaveFocus();
    expect(within(hub).getByText('First piece walkthrough')).toBeVisible();

    await user.click(within(hub).getByRole('tab', { name: 'Topics' }));
    expect(within(hub).getAllByRole('listitem')).toHaveLength(2);
    await user.type(search, 'lost sidebar');
    expect(within(hub).getAllByRole('listitem')).toHaveLength(1);
    expect(within(hub).getByText('Where did this panel go?')).toBeVisible();
    await user.click(within(hub).getByRole('button', { name: 'Clear search' }));

    await user.click(within(hub).getByRole('tab', { name: 'Tasks' }));
    await user.click(within(hub).getByRole('radio', { name: /Reviewer/ }));
    expect(within(hub).getByText('0 / 2')).toBeVisible();
    await user.click(within(hub).getByRole('button', { name: 'Mark done' }));
    expect(within(hub).getByText('1 / 2')).toBeVisible();
    await user.click(within(hub).getByRole('tab', { name: 'Tours' }));
    expect(within(hub).getByText('No tours found')).toBeVisible();
    await user.click(within(hub).getByRole('button', { name: 'Show everything' }));
    await user.click(within(hub).getByRole('button', { name: 'Start: First piece walkthrough' }));
    expect(screen.queryByRole('dialog', { name: 'Guide Hub' })).toBeNull();
    expect(cardStep()).toBe('step-intro');

    // The tour waits behind the hub when it is opened again.
    act(() => void controller.handleEvent('open-hub'));
    expect(card()).toBeNull();
    await user.keyboard('{Escape}');
    expect(cardStep()).toBe('step-intro');
  });

  it('shows a beacon until it is dismissed, and remembers', async () => {
    const store = new MemoryGuideStore();
    const first = setup({ store });
    act(() => void first.controller.handleEvent('dismiss-first-run'));
    const dot = screen.getByRole('button', { name: 'Tip: Arrange panels' });
    await first.user.click(dot);
    const tip = screen.getByRole('dialog', { name: 'Arrange panels' });
    expect(within(tip).getByText('Drag tabs or switch saved layouts here.')).toBeVisible();
    await first.user.click(within(tip).getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('button', { name: 'Tip: Arrange panels' })).toBeNull();
    first.unmount();

    setup({ store });
    expect(screen.queryByRole('dialog', { name: 'Welcome to Forge' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Tip: Arrange panels' })).toBeNull();
  });

  it('tells the truth in empty states and runs their action through the guide', async () => {
    const { controller, log, user } = setup();
    act(() => void controller.handleEvent('dismiss-first-run'));
    const empty = screen.getByRole('group', { name: 'Canvas is empty' });
    expect(within(empty).getByText('Drop a template or click Add.')).toBeVisible();
    expect(within(empty).getByText('Empty')).toBeVisible();
    await user.click(within(empty).getByRole('button', { name: 'Add piece' }));
    expect(log.added).toBe(1);
    expect(screen.queryByRole('group', { name: 'Canvas is empty' })).toBeNull();
    expect(screen.getByText('1 piece(s)')).toBeVisible();
  });

  it('passes the coverage check against the mounted app, and fails when a control is renamed', () => {
    const { controller } = setup();
    const env = coverageEnvFromLive(controller, {
      eventIds: ['event.piece_added', 'event.exported', 'event.layout_changed'],
      anchorIds: ['opt-hidden-widget'],
    });
    expect([...env.panelIds].sort()).toEqual(['panel-canvas', 'panel-inspector']);
    expect(env.freshLaunchAnchors.find((a) => a.anchorId === 'btn-add')).toMatchObject({
      label: 'Add piece',
      named: true,
      x: 40,
    });
    expect(checkCoverage(controller.manifest, env).errors).toEqual([]);

    env.anchorIds.delete('btn-export');
    expect(checkCoverage(controller.manifest, env).errors.map((e) => e.kind)).toContain('missing_anchor');
  });

  it('forgets anchors when their control unmounts', () => {
    const { controller, unmount } = setup({ showOptions: true });
    expect(controller.anchors().anchorIds().has('opt-hidden-widget')).toBe(true);
    unmount();
    expect(controller.anchors().size).toBe(0);
    expect(controller.panelIds().size).toBe(0);
  });
});
