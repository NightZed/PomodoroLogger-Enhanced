import * as React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import pkg from '../../../package.json';
import type { UpdateInfoPayload } from '../../main/ipc/type';
import { UpdateNotesDialog } from './UpdateNotes';
import { CACHE_KEY } from './updateNotesCache';

const onClose = jest.fn();
const openExternal = jest.fn();
let reportNotAvailableEvent: (info: UpdateInfoPayload) => void = () => {};

const originalApi = (window as any).api;

beforeEach(() => {
    onClose.mockReset();
    openExternal.mockReset();
    window.localStorage.clear();
    (window as any).api = {
        openExternal,
        onUpdateAvailable: () => () => {},
        onUpdateNotAvailable: (handler: (info: UpdateInfoPayload) => void) => {
            reportNotAvailableEvent = handler;
            return () => {};
        },
    };
});

afterEach(() => {
    (window as any).api = originalApi;
});

const seed = (value: { version: string; releaseNotes?: string }) =>
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(value));

const renderDialog = (open = true) => render(<UpdateNotesDialog open={open} onClose={onClose} />);

describe('UpdateNotesDialog', () => {
    it('shows the cached version and its notes', () => {
        seed({
            version: '1.2.3',
            releaseNotes:
                '## [1.2.3](https://github.com/x/compare) (2026-12-01)\n\n### Features\n\n* 新增更新内容页',
        });

        renderDialog();

        expect(screen.getByText('v1.2.3')).toBeTruthy();
        expect(screen.getByText('新增更新内容页')).toBeTruthy();
        // The version heading would repeat the title, so it is dropped.
        expect(screen.queryByText(/compare/)).toBeNull();
    });

    it('marks the cached version when it is the one that is running', () => {
        seed({ version: pkg.version, releaseNotes: 'notes' });

        renderDialog();

        expect(screen.getByText('Current version')).toBeTruthy();
    });

    it('does not mark a version that is not the running one', () => {
        seed({ version: '99.0.0', releaseNotes: 'notes' });

        renderDialog();

        expect(screen.queryByText('Current version')).toBeNull();
    });

    it('says so when the cached version has no notes', () => {
        seed({ version: '1.2.3' });

        renderDialog();

        expect(screen.getByText('v1.2.3')).toBeTruthy();
        expect(screen.getByText('This version does not come with release notes.')).toBeTruthy();
    });

    it('shows the empty state and the release page when nothing is cached', () => {
        renderDialog();

        expect(screen.getByText('No update details yet')).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: 'View full release notes' }));

        expect(openExternal).toHaveBeenCalledWith(
            'https://github.com/NightZed/PomodoroLogger-Enhanced/releases'
        );
    });

    it('fills in when the check finishes after the dialog opened', () => {
        renderDialog();
        expect(screen.getByText('No update details yet')).toBeTruthy();

        act(() => reportNotAvailableEvent({ version: '1.2.3', releaseNotes: 'just arrived' }));

        expect(screen.getByText('just arrived')).toBeTruthy();
    });

    it('has no Done button and closes from the dialog close button', () => {
        seed({ version: '1.2.3', releaseNotes: 'notes' });
        renderDialog();

        expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: 'Close' }));

        expect(onClose).toHaveBeenCalledTimes(1);
    });
});
