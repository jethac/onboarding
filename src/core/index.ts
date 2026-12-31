// Headless guide engine. Nothing here imports React or touches the DOM.

import { GuideController, type GuideControllerOptions } from './controller';
import { parseManifest, type GuideManifest, type GuideManifestInput } from './manifest';

export * from './anchors';
export * from './controller';
export * from './manifest';
export * from './persistence';
export * from './placement';
export * from './runner';
export * from './search';

/**
 * Loads `manifest` (strictly, as {@link parseManifest} does) and creates the
 * controller for it.
 */
export function createGuide(
  manifest: GuideManifestInput | GuideManifest | string,
  options?: GuideControllerOptions,
): GuideController {
  return new GuideController(parseManifest(manifest), options);
}
