import { createViewer, viewerProfile, type ViewerOptions, type ViewerProfile,
  type ViewerProfileName, type ViewerProfileHints } from 'hqrender-js/viewer';

function mount(canvas: HTMLCanvasElement, name: ViewerProfileName, hints?: ViewerProfileHints) {
  const profile: ViewerProfile = viewerProfile(name, hints);
  const options: ViewerOptions = {
    ...profile, samples: 0,
    interactionQuality: { ...profile.interactionQuality, settleMs: 200 }
  };
  return createViewer(canvas, options);
}

viewerProfile('auto', {deviceMemory: 4, hardwareConcurrency: 8, coarsePointer: true});
// @ts-expect-error The profile accepts only the supported names.
viewerProfile('ultra');
// @ts-expect-error Memory is measured in GiB as a number.
viewerProfile('auto', {deviceMemory: '4 GiB'});
