/**
 * The updater commands that leave the renderer.
 *
 * They go through one seam so the development preview (`updatePreview.ts`) can
 * take them over: an unpackaged build has no feed, so a real `downloadUpdate`
 * would fail in the main process and replace the previewed state with a real
 * error notice. Production never registers an interceptor, so the check is one
 * undefined test.
 */
export interface UpdateCommandInterceptor {
    /** Returns true when the preview ran a simulated download instead. */
    download(): boolean;
    /** Returns true when the preview kept the install in the renderer. */
    install(): boolean;
}

let interceptor: UpdateCommandInterceptor | undefined;

export function setUpdateCommandInterceptor(next: UpdateCommandInterceptor | undefined): void {
    interceptor = next;
}

export function requestUpdateDownload(): void {
    if (interceptor?.download()) {
        return;
    }

    window.api.downloadUpdate();
}

export function requestUpdateInstall(): void {
    if (interceptor?.install()) {
        return;
    }

    window.api.installUpdate();
}
