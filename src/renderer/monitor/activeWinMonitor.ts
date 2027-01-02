import type { BaseResult } from 'get-windows';

export type ActiveWinListener = (result?: BaseResult) => void;

export class Monitor {
    timer?: any;
    intervalTimeout: number;
    listener: ActiveWinListener;

    constructor(listener: ActiveWinListener, interval: number = 5000) {
        this.timer = undefined;
        this.intervalTimeout = interval;
        this.listener = listener;
    }

    get isRunning() {
        return !!this.timer;
    }

    start = () => {
        if (this.timer) {
            return;
        }

        this.timer = setInterval(this.watch, this.intervalTimeout);
        this.watch();
    };

    watch = async () => {
        const data = await window.api.activeWin();
        if (data) {
            this.listener(data);
        }
    };

    stop = () => {
        clearInterval(this.timer);
        this.timer = undefined;
    };
}
