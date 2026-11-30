import * as React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { UpdateController } from './UpdateController';
import type { UpdateInfoPayload } from '../../main/ipc/type';

const downloadUpdate = jest.fn();
const openExternal = jest.fn();
let reportAvailable: (info: UpdateInfoPayload) => void = () => {};

const originalApi = (window as any).api;

beforeEach(() => {
    downloadUpdate.mockReset();
    openExternal.mockReset();
    reportAvailable = () => {};
    (window as any).api = {
        onUpdateAvailable: (handler: (info: UpdateInfoPayload) => void) => {
            reportAvailable = handler;
            return () => {};
        },
        onUpdateDownloaded: () => () => {},
        onUpdateProgress: () => () => {},
        onUpdateError: () => () => {},
        downloadUpdate,
        installUpdate: jest.fn(),
        openExternal,
    };
});

afterEach(() => {
    (window as any).api = originalApi;
});

const announce = (info: UpdateInfoPayload) => act(() => reportAvailable(info));

describe('UpdateController', () => {
    it('opens the dialog when the main process reports an update', () => {
        render(<UpdateController />);
        expect(screen.queryByText(/is available/)).toBeNull();

        announce({ version: '1.2.3', releaseNotes: '### Bug Fixes\n\n* 修复导出失败' });

        expect(screen.getByText('Version v1.2.3 is available')).toBeTruthy();
    });

    it('starts the download from the dialog', () => {
        render(<UpdateController />);
        announce({ version: '1.2.3' });

        fireEvent.click(screen.getByRole('button', { name: 'Download' }));

        expect(downloadUpdate).toHaveBeenCalledTimes(1);
    });
});
