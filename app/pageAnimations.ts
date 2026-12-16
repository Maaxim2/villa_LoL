// The full-screen map covers the page without unmounting its canvases.
// Check this flag in their loops without forcing a layout on every frame.
let covers = 0;

export function pausePageAnimations() {
  covers++;
  return () => { covers--; };
}

export function pageAnimationsPaused() {
  return covers > 0 || document.hidden;
}
