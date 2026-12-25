import * as React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { UpdateChip } from './UpdateChip';
import {
    beginDownload,
    getUpdateStatus,
    reportAvailable,
    reportDownloaded,
    reportDownloadError,
    reportInstallError,
    reportProgress,
    resetUpdateStatus,
} from './updateStatus';

const originalApi = (window as any).api;

beforeEach(() => {
    resetUpdateStatus();
});

afterEach(() => {
    (window as any).api = originalApi;
});

describe('UpdateChip', () => {
    it('renders nothing while there is no update', () => {
        const { container } = render(<UpdateChip compact={false} />);

        expect(container.firstChild).toBeNull();
    });

    it('offers the available update and opens the release notes dialog', () => {
        reportAvailable({ version: '1.2.3', size: 78_100_000 });
        render(<UpdateChip compact={false} />);

        const button = screen.getByRole('button', { name: /v1\.2\.3/ });
        expect(button.textContent).toContain('Update');

        fireEvent.click(button);

        expect(getUpdateStatus()).toMatchObject({ phase: 'available', dialogOpen: true });
    });

    it('shows the download percentage and speed without becoming a button', () => {
        reportAvailable({ version: '1.2.3' });
        beginDownload();
        reportProgress({
            percent: 42.4,
            bytesPerSecond: 2_100_000,
            transferred: 42_500_000,
            total: 100_000_000,
        });

        render(<UpdateChip compact={false} />);

        expect(screen.getByText('42% · 2.1 MB/s')).toBeTruthy();
        expect(screen.queryByRole('button')).toBeNull();
        expect(screen.getByRole('status').getAttribute('aria-live')).toBe('off');
    });

    it('announces the available update once the dialog is closed', () => {
        reportAvailable({ version: '1.2.3' });

        render(<UpdateChip compact={false} />);

        expect(screen.getByRole('status').textContent).toContain('v1.2.3');
    });

    it('turns a finished download into a restart button', () => {
        reportAvailable({ version: '1.2.3' });
        beginDownload();
        reportDownloaded({ version: '1.2.3' });

        render(<UpdateChip compact={false} />);

        const button = screen.getByRole('button', {
            name: /Update v1\.2\.3 downloaded/i,
        });
        expect(button.textContent).toContain('Restart to update');

        fireEvent.click(button);

        expect(getUpdateStatus()).toMatchObject({
            phase: 'downloaded',
            confirmOpen: true,
        });
    });

    it('retries a failed download from the chip', () => {
        const downloadUpdate = jest.fn();
        (window as any).api = { downloadUpdate };

        reportAvailable({ version: '1.2.3' });
        beginDownload();
        reportDownloadError('network is unreachable');

        render(<UpdateChip compact={false} />);

        const button = screen.getByRole('button', { name: /download failed/i });
        expect(button.textContent).toContain('Retry');

        fireEvent.click(button);

        expect(downloadUpdate).toHaveBeenCalledTimes(1);
        expect(getUpdateStatus().phase).toBe('downloading');
    });

    it('shows only the progress ring in a compact title bar, with the download named for assistive technology', () => {
        reportAvailable({ version: '1.2.3' });
        beginDownload();
        reportProgress({
            percent: 42.4,
            bytesPerSecond: 2_100_000,
            transferred: 42_500_000,
            total: 100_000_000,
        });

        render(<UpdateChip compact />);

        const status = screen.getByRole('status', {
            name: /Update v1\.2\.3 downloading: 42% · 2\.1 MB\/s/,
        });
        expect(status.textContent).toBe('');
        expect(screen.queryByText(/42%/)).toBeNull();
    });

    it('shows only the icon for an available update in a compact title bar', () => {
        reportAvailable({ version: '1.2.3' });
        render(<UpdateChip compact />);

        expect(screen.getByRole('button', { name: /v1\.2\.3/ }).textContent).toBe('');
    });

    it('shows only the icon for a downloaded update in a compact title bar', () => {
        reportAvailable({ version: '1.2.3' });
        beginDownload();
        reportDownloaded({ version: '1.2.3' });
        render(<UpdateChip compact />);

        expect(screen.getByRole('button', { name: /downloaded/i }).textContent).toBe('');
    });

    it('shows only the icon for a failed update in a compact title bar', () => {
        reportAvailable({ version: '1.2.3' });
        beginDownload();
        reportDownloaded({ version: '1.2.3' });
        reportInstallError('installer failed');
        render(<UpdateChip compact />);

        expect(screen.getByRole('button', { name: /install failed/i }).textContent).toBe('');
    });

    it('opens the available hint immediately in a compact title bar', () => {
        reportAvailable({ version: '1.2.3', size: 78_100_000 });
        render(<UpdateChip compact />);

        fireEvent.mouseEnter(screen.getByRole('button', { name: /v1\.2\.3/ }));

        expect(screen.getByText(/Version v1\.2\.3 · 78\.1 MB · View release notes/)).toBeTruthy();
    });

    it('opens the downloaded hint immediately in a compact title bar', () => {
        reportAvailable({ version: '1.2.3' });
        beginDownload();
        reportDownloaded({ version: '1.2.3' });
        render(<UpdateChip compact />);

        fireEvent.mouseEnter(screen.getByRole('button', { name: /downloaded/i }));

        expect(screen.getByText('Update downloaded. Click to restart and install.')).toBeTruthy();
    });

    it('opens the failed hint immediately in a compact title bar', () => {
        reportAvailable({ version: '1.2.3' });
        beginDownload();
        reportDownloaded({ version: '1.2.3' });
        reportInstallError('installer failed');
        render(<UpdateChip compact />);

        fireEvent.mouseEnter(screen.getByRole('button', { name: /install failed/i }));

        expect(screen.getByText(/Install failed: installer failed · Click to retry/)).toBeTruthy();
    });

    it('says the download is finishing before the downloaded event', () => {
        // Regression: the last progress event reports 100% before
        // `update-downloaded` arrives, and a bare "100%" made the chip look
        // stuck while electron-updater was still closing the file.
        reportAvailable({ version: '1.2.3' });
        beginDownload();
        reportProgress({
            percent: 100,
            bytesPerSecond: 0,
            transferred: 100_000_000,
            total: 100_000_000,
        });

        render(<UpdateChip compact={false} />);

        expect(screen.getByText('Finishing…')).toBeTruthy();
    });

    it('omits the percentage until the download reports a total', () => {
        // Regression: the first progress event can arrive before the total is
        // known; rendering "x/0 MB" and 0% made a working download look broken.
        reportAvailable({ version: '1.2.3' });
        beginDownload();
        reportProgress({
            percent: 0,
            bytesPerSecond: 2_100_000,
            transferred: 1_000_000,
            total: 0,
        });

        render(<UpdateChip compact={false} />);

        expect(screen.getByText('Downloading · 2.1 MB/s')).toBeTruthy();

        fireEvent.mouseEnter(screen.getByRole('status'));
        expect(screen.getByText(/1\.0 MB downloaded · 2\.1 MB\/s/)).toBeTruthy();
    });

    it('shows small downloads in KB', () => {
        reportAvailable({ version: '1.2.3' });
        beginDownload();
        reportProgress({
            percent: 50,
            bytesPerSecond: 0,
            transferred: 500_000,
            total: 1_000_000,
        });

        render(<UpdateChip compact={false} />);
        fireEvent.mouseEnter(screen.getByRole('status'));

        expect(screen.getByText(/500 KB\/1\.0 MB/)).toBeTruthy();
    });

    it('shows bytes and remaining time in the live hint', () => {
        reportAvailable({ version: '1.2.3' });
        beginDownload();
        reportProgress({
            percent: 42.5,
            bytesPerSecond: 2_100_000,
            transferred: 42_500_000,
            total: 100_000_000,
        });

        render(<UpdateChip compact={false} />);
        fireEvent.mouseEnter(screen.getByRole('status'));

        // No published installer size, so the package label is the honest
        // default rather than two numbers that may not be comparable.
        expect(screen.getByText(/This update package 42\.5 MB\/100\.0 MB/)).toBeTruthy();
        expect(screen.getByText(/About 27s left/)).toBeTruthy();
    });

    // Regression: a differential download only fetches the changed blocks, so
    // its `total` is far below the installer size `available` just quoted.
    // "2.1 MB/5.1 MB" next to "78.1 MB available" read as a broken download.
    it('names the smaller download as this update package', () => {
        reportAvailable({ version: '1.2.3', size: 78_100_000 });
        beginDownload();
        reportProgress({
            percent: 42,
            bytesPerSecond: 2_000_000,
            transferred: 1_700_000,
            total: 5_100_000,
        });

        render(<UpdateChip compact={false} />);
        fireEvent.mouseEnter(screen.getByRole('status'));

        expect(screen.getByText(/This update package 1\.7 MB\/5\.1 MB/)).toBeTruthy();
        // The bare "1.7 MB/5.1 MB" form must not be the one rendered: that is
        // the shape that reads as a short download next to the quoted installer.
        expect(screen.queryByText(/· 1\.7 MB\/5\.1 MB ·/)).toBeNull();
    });

    it('keeps the plain totals when the whole installer is downloaded', () => {
        reportAvailable({ version: '1.2.3', size: 100_000_000 });
        beginDownload();
        reportProgress({
            percent: 42,
            bytesPerSecond: 2_100_000,
            transferred: 42_000_000,
            total: 100_000_000,
        });

        render(<UpdateChip compact={false} />);
        fireEvent.mouseEnter(screen.getByRole('status'));

        expect(screen.getByText(/42\.0 MB\/100\.0 MB/)).toBeTruthy();
        expect(screen.queryByText(/update package/i)).toBeNull();
    });

    it('keeps the plain totals when a failed differential falls back to the full installer', () => {
        reportAvailable({ version: '1.2.3', size: 100_000_000 });
        beginDownload();
        // The fallback re-downloads the whole file; its total is the installer.
        reportProgress({
            percent: 21,
            bytesPerSecond: 2_100_000,
            transferred: 21_000_000,
            total: 100_000_000,
        });

        render(<UpdateChip compact={false} />);
        fireEvent.mouseEnter(screen.getByRole('status'));

        expect(screen.getByText(/21\.0 MB\/100\.0 MB/)).toBeTruthy();
        expect(screen.queryByText(/update package/i)).toBeNull();
    });

    it('announces a completed download to assistive technology', () => {
        reportAvailable({ version: '1.2.3' });
        beginDownload();
        reportDownloaded({ version: '1.2.3' });

        render(<UpdateChip compact={false} />);

        expect(screen.getByRole('status').textContent).toContain('Update v1.2.3 downloaded');
    });

    it('retries an install failure through the install flow', () => {
        reportAvailable({ version: '1.2.3' });
        beginDownload();
        reportDownloaded({ version: '1.2.3' });
        reportInstallError('installer failed');

        render(<UpdateChip compact={false} />);

        fireEvent.click(screen.getByRole('button', { name: /install failed/i }));

        expect(getUpdateStatus()).toMatchObject({
            phase: 'error',
            failedPhase: 'install',
            confirmOpen: true,
        });
    });
});
