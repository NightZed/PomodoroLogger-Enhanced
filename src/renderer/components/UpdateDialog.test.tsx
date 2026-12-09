import * as React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { ALL_RELEASES_URL } from '../../shared/links';
import { UpdateDialog } from './UpdateDialog';
import type { UpdateInfoPayload } from '../../main/ipc/type';

const onDownload = jest.fn();
const onDismiss = jest.fn();
const openExternal = jest.fn();

const originalApi = (window as any).api;

beforeEach(() => {
    onDownload.mockReset();
    onDismiss.mockReset();
    openExternal.mockReset();
    (window as any).api = { openExternal };
});

afterEach(() => {
    (window as any).api = originalApi;
});

/**
 * The notes semantic-release writes: the version appears again as the first
 * heading, inside a link to the compare view.
 */
const releaseNotes = [
    '## [1.2.3](https://github.com/NightZed/PomodoroLogger-Enhanced/compare/v1.2.2...v1.2.3) (2026-11-30)',
    '',
    '### Bug Fixes',
    '',
    '* **timer:** 应用时长与会话总时长保持一致 ([abc1234](https://github.com/x/commit/abc1234))',
].join('\n');

const renderDialog = (info: UpdateInfoPayload, showDownload?: boolean) =>
    render(
        <UpdateDialog
            info={info}
            showDownload={showDownload}
            onDownload={onDownload}
            onDismiss={onDismiss}
        />
    );

describe('UpdateDialog', () => {
    it('names the new version once, next to the installed one', () => {
        renderDialog({ version: '1.2.3' });

        expect(screen.getByText('Version v1.2.3 is available')).toBeTruthy();
        expect(screen.getByText(/^Current version v/)).toBeTruthy();
    });

    // Regression: the version was stated twice -- once in the title, once as
    // the compare-link heading semantic-release puts at the top of the notes.
    it('drops the heading that repeats the version', () => {
        renderDialog({ version: '1.2.3', releaseNotes });

        expect(screen.queryByRole('link', { name: '1.2.3' })).toBeNull();
    });

    it('keeps a first heading that says something else', () => {
        renderDialog({ version: '1.2.3', releaseNotes: '# 更新内容\n\n* 修复导出失败' });

        expect(screen.getByText('更新内容')).toBeTruthy();
    });

    it('renders the notes as a scrollable region', () => {
        renderDialog({ version: '1.2.3', releaseNotes });

        expect(screen.getByRole('region', { name: 'Release notes' })).toBeTruthy();
        expect(screen.getByText('Bug Fixes')).toBeTruthy();
        expect(screen.getByText(/应用时长与会话总时长保持一致/)).toBeTruthy();
    });

    it('opens the releases page for a manual download', () => {
        renderDialog({ version: '1.2.3', releaseNotes });

        fireEvent.click(screen.getByRole('button', { name: 'Download from GitHub' }));

        expect(openExternal).toHaveBeenCalledWith(ALL_RELEASES_URL);
    });

    it('asks to download', () => {
        renderDialog({ version: '1.2.3', releaseNotes });

        fireEvent.click(screen.getByRole('button', { name: 'Download' }));

        expect(onDownload).toHaveBeenCalledTimes(1);
    });

    // Automatic download starts from the controller, so a Download button here
    // would be a button that does nothing. The notes stay; the actions are
    // "Later" and the release page.
    it('offers no download button while auto-download runs the download', () => {
        renderDialog({ version: '1.2.3', releaseNotes }, false);

        expect(screen.queryByRole('button', { name: 'Download' })).toBeNull();
        expect(screen.getByRole('button', { name: 'Later' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Download from GitHub' })).toBeTruthy();
    });

    it('asks to dismiss', () => {
        renderDialog({ version: '1.2.3', releaseNotes });

        fireEvent.click(screen.getByRole('button', { name: 'Later' }));

        expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    it('says so when the release has no notes', () => {
        renderDialog({ version: '1.2.3' });

        expect(screen.getByText('This version does not come with release notes.')).toBeTruthy();
    });
});
