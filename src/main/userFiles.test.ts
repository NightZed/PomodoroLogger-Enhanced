import { existsSync, mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { screenshotDir } from './config';
import { clearUserFiles } from './userFiles';

describe('main-process user files', () => {
    it('clears the legacy screenshots folder when deleting all user data', async () => {
        mkdirSync(screenshotDir, { recursive: true });
        const filePath = join(screenshotDir, 'legacy.jpg');
        writeFileSync(filePath, 'pixels');
        expect(existsSync(filePath)).toBe(true);

        await clearUserFiles();

        expect(existsSync(filePath)).toBe(false);
        expect(existsSync(screenshotDir)).toBe(false);
    });

    it('does not fail when the legacy screenshots folder is already gone', async () => {
        await expect(clearUserFiles()).resolves.toBeUndefined();
    });
});
