import { Monitor as WindowMonitor } from './activeWinMonitor';
import { renameIllegalName } from './sessionManager';
import { PomodoroRecord } from './type';
import { Listener, UsageRecorder } from './UsageRecorder';

// This module may not be available in electron renderer
export class Monitor {
    recorder: UsageRecorder;
    monitorInterval: number;
    winMonitor: WindowMonitor;

    constructor(monitorListener: Listener, monitorInterval: number = 500) {
        this.monitorInterval = monitorInterval;
        this.recorder = new UsageRecorder(monitorListener);
        this.winMonitor = new WindowMonitor(this.recorder.listener, this.monitorInterval);
    }

    start = () => {
        if (this.winMonitor.isRunning) {
            return;
        }

        this.recorder.start();
        this.winMonitor.start();
    };

    resume = () => {
        if (this.winMonitor.isRunning) {
            return;
        }

        this.recorder.resume();
        this.winMonitor.start();
    };

    stop = () => {
        this.winMonitor.stop();
        this.recorder.stop();
    };

    /**
     * Clear the data of current session
     */
    clear = () => {
        this.winMonitor.stop();
        this.recorder.stop();
        this.recorder.clear();
    };

    /**
     * Throw the current session away completely: stop collecting and drop the
     * record.
     *
     * Use this whenever the session is discarded (Stop, mode switch,
     * unmount). `clear()` alone is the right call once the record has been
     * staged or saved.
     */
    discard = () => {
        this.winMonitor.stop();
        this.recorder.stop();
        this.recorder.clear();
    };

    get sessionData(): PomodoroRecord {
        const data = this.recorder.sessionData;
        renameIllegalName(data);
        return data;
    }
}
