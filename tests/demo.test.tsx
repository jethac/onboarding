// "Tours are tests": the demo's manifest is checked against the demo app itself.

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../demo/App';
import { DEMO_EVENTS, demoManifest } from '../demo/manifest';
import { checkCoverage, coverageEnvFromLive, createGuide, formatCoverageError } from '../src';

// jsdom lays nothing out, so give every element a place on screen.
beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => ({
    x: 20,
    y: 60,
    left: 20,
    top: 60,
    width: 120,
    height: 32,
    right: 140,
    bottom: 92,
    toJSON: () => ({}),
  }));
});

describe('the demo app', () => {
  it('covers everything its manifest names', () => {
    const controller = createGuide(demoManifest);
    render(<App controller={controller} />);
    const env = coverageEnvFromLive(controller, {
      eventIds: DEMO_EVENTS,
      // Share only exists once a recipe is open.
      anchorIds: ['btn-share'],
    });
    expect(checkCoverage(controller.manifest, env).errors.map(formatCoverageError)).toEqual([]);
  });

  it('runs its lesson end to end and discards what the lesson made', async () => {
    const user = userEvent.setup();
    const controller = createGuide(demoManifest, { anchorRefreshMs: 0 });
    render(<App controller={controller} />);

    const welcome = screen.getByRole('dialog', { name: 'Welcome to Recipe Box' });
    await user.click(within(welcome).getByRole('button', { name: 'Start tour' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Start here' })).getByRole('button', { name: 'Next' }));
    await user.click(screen.getByRole('button', { name: 'Add recipe' }));
    expect(screen.getByRole('heading', { name: 'Tomato soup' })).toBeVisible();

    const check = screen.getByRole('dialog', { name: 'Check before sharing' });
    await user.click(within(check).getByRole('button', { name: 'Checked & continue' }));
    await user.click(screen.getByRole('button', { name: 'Share' }));

    expect(controller.isTourCompleted('tour-first-recipe')).toBe(true);
    expect(controller.isPracticeActive()).toBe(false);
    expect(screen.queryByRole('heading', { name: 'Tomato soup' })).toBeNull();
    expect(screen.getByRole('group', { name: 'Your box is empty' })).toBeVisible();
  });
});
