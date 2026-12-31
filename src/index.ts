// @jethac/onboarding: the Forge Guide Kit for React.

export * from './core';
export {
  GuideProvider,
  PanelRegistry,
  useGuide,
  useGuideAction,
  useGuideContext,
  useGuideController,
  useGuideModal,
  useGuideRoleLayout,
  useGuideView,
  useOptionalGuideContext,
  type GuideApi,
  type GuideContextValue,
  type GuideProviderProps,
  type GuideTheme,
} from './react/context';
export {
  GuideAnchor,
  GuidePanel,
  useGuideAnchor,
  type GuideAnchorOptions,
  type GuideAnchorProps,
  type GuidePanelProps,
} from './react/anchor';
export {
  GuideBeaconsLayer,
  GuidePracticeBanner,
  GuideSpotlightOverlay,
  type GuidePracticeBannerProps,
} from './react/spotlight';
export {
  FirstRunDialog,
  GuideChecklistCard,
  GuideHelpDrawer,
  GuideHub,
  RoleFocusPicker,
  type FirstRunDialogProps,
  type RoleFocusPickerProps,
} from './react/surfaces';
export { HonestEmptyState, type HonestEmptyStateProps } from './react/empty-state';
export {
  GuideHelpButton,
  GuideLayer,
  useGuideHelpHotkey,
  type GuideHelpButtonProps,
  type GuideLayerProps,
} from './react/layer';
export { DEFAULT_STRINGS, type GuideStrings } from './react/strings';
