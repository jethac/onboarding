// Every word the components show that does not come from the manifest.

import type { EmptyStateKind } from '../core';

export interface GuideStrings {
  // Spotlight.
  closeTour: string;
  practice: string;
  tryIt: string;
  quickCheck: string;
  skip: string;
  back: string;
  next: string;
  done: string;
  checkedContinue: string;
  stepOf(step: number, count: number): string;
  // Beacons.
  tip(title: string): string;
  closeTip: string;
  dismiss: string;
  // Practice banner.
  practiceActive: string;
  practiceFallback: string;
  exitPractice: string;
  // Checklist.
  gettingStarted: string;
  checklistLabel: string;
  expandChecklist: string;
  collapseChecklist: string;
  closeChecklist: string;
  markDone: string;
  completedItem: string;
  // Help drawer.
  help: string;
  helpFor(title: string): string;
  contextualHelp: string;
  closeHelp: string;
  commonTasks: string;
  showMe: string;
  guide: string;
  run: string;
  panelShortcuts: string;
  globalShortcuts: string;
  relatedTours: string;
  openHub: string;
  checklist: string;
  steps(count: number): string;
  // Role focus.
  chooseFocus: string;
  selected: string;
  showEverything: string;
  showingEverything: string;
  // Guide Hub.
  hubTitle: string;
  resetGuide: string;
  closeHub: string;
  searchLabel: string;
  searchPlaceholder: string;
  clearSearch: string;
  sections: string;
  tabTours: string;
  tabTopics: string;
  tabTasks: string;
  tabShortcuts: string;
  noToursTitle: string;
  noToursBody: string;
  noTopicsTitle: string;
  noTopicsBody: string;
  noShortcutsTitle: string;
  noShortcutsBody: string;
  completed: string;
  start: string;
  replay: string;
  startTour: string;
  focus: string;
  starterTasks: string;
  activePanel: string;
  global: string;
  progress(done: number, total: number): string;
  // First run.
  welcome: string;
  close: string;
  // Empty states.
  emptyTitle: Record<EmptyStateKind, string>;
  emptyBadge: Record<EmptyStateKind, string>;
}

export const DEFAULT_STRINGS: GuideStrings = {
  closeTour: 'Close tour',
  practice: 'Practice',
  tryIt: 'Try it',
  quickCheck: 'Quick check',
  skip: 'Skip',
  back: 'Back',
  next: 'Next',
  done: 'Done',
  checkedContinue: 'Checked & continue',
  stepOf: (step, count) => `${step} / ${count}`,
  tip: (title) => `Tip: ${title}`,
  closeTip: 'Close tip',
  dismiss: 'Dismiss',
  practiceActive: 'Practice mode active',
  practiceFallback: 'Changes are isolated until you exit practice mode.',
  exitPractice: 'Exit practice & restore',
  gettingStarted: 'Getting started',
  checklistLabel: 'Getting started checklist',
  expandChecklist: 'Expand checklist',
  collapseChecklist: 'Collapse checklist',
  closeChecklist: 'Close checklist',
  markDone: 'Mark done',
  completedItem: 'Completed',
  help: 'Help',
  helpFor: (title) => `Help: ${title}`,
  contextualHelp: 'Contextual help',
  closeHelp: 'Close help',
  commonTasks: 'Common tasks',
  showMe: 'Show me',
  guide: 'Guide',
  run: 'Run',
  panelShortcuts: 'Panel shortcuts',
  globalShortcuts: 'Global shortcuts',
  relatedTours: 'Related tours',
  openHub: 'Open Guide Hub',
  checklist: 'Checklist',
  steps: (count) => (count === 1 ? '1 step' : `${count} steps`),
  chooseFocus: 'Choose your focus',
  selected: 'Selected',
  showEverything: 'Show everything',
  showingEverything: 'Showing everything',
  hubTitle: 'Guide Hub',
  resetGuide: 'Reset guide',
  closeHub: 'Close Guide Hub',
  searchLabel: 'Search guide',
  searchPlaceholder: 'Search by your words...',
  clearSearch: 'Clear search',
  sections: 'Guide sections',
  tabTours: 'Tours',
  tabTopics: 'Topics',
  tabTasks: 'Tasks',
  tabShortcuts: 'Shortcuts',
  noToursTitle: 'No tours found',
  noToursBody: 'Try a different search phrase or clear your filter.',
  noTopicsTitle: 'No matching topics',
  noTopicsBody: 'Try describing what you want to do in plain words.',
  noShortcutsTitle: 'No shortcuts listed',
  noShortcutsBody: 'Keyboard shortcuts will appear here when registered.',
  completed: 'Completed',
  start: 'Start',
  replay: 'Replay',
  startTour: 'Start tour',
  focus: 'Focus',
  starterTasks: 'Starter tasks',
  activePanel: 'Active panel',
  global: 'Global',
  progress: (done, total) => `${done} / ${total}`,
  welcome: 'Welcome',
  close: 'Close',
  emptyTitle: {
    not_configured: 'Not set up yet',
    no_data_yet: 'Nothing here yet',
    filtered_empty: 'No matches for this filter',
    permission_limited: 'Access limited',
  },
  emptyBadge: {
    not_configured: 'Setup required',
    no_data_yet: 'Empty',
    filtered_empty: 'Filtered',
    permission_limited: 'Restricted',
  },
};
