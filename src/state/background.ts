// No reading in the background in the browser; the phone has background.native.ts with the same exports.
export const backgroundAvailable = false;
export const backgroundWanted = async () => false;
export const setBackgroundWanted = async (_on: boolean, _hasBand: boolean) => {};
export const applyBackground = async (_hasBand: boolean) => {};
