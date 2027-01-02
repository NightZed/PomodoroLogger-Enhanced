import { rm } from 'fs/promises';
import { screenshotDir } from './config';

/**
 * Removes the folder left behind by the retired periodic screenshot feature.
 *
 * Older versions wrote screenshots into `screenshotDir`; the feature is gone,
 * so the folder is no longer created or written to. Deleting all user data is
 * the only path that clears the legacy folder.
 */
export async function clearUserFiles(): Promise<void> {
    await rm(screenshotDir, { recursive: true, force: true });
}
