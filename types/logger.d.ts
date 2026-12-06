export function createLogger({ verbose, silent }?: {
    verbose?: boolean;
    silent?: boolean;
}): {
    verbose: boolean;
    banner: (...args: any[]) => void;
    info: (...args: any[]) => void;
    success: (...args: any[]) => void;
    highlight: (...args: any[]) => void;
    notice: (...args: any[]) => void;
    warn: (...args: any[]) => void;
    error: (...args: any[]) => void;
    debug: (...args: any[]) => void;
    plain: (...args: any[]) => void;
};
/**
 * Ends the process with `code` once everything already printed has been
 * handed to the OS. `process.exit()` drops what is still queued for a piped
 * stdout: on Linux, 300,001 bytes printed then `process.exit(0)` delivered
 * exactly 65,536 (measured 2026-12-06), so `kiss-ssg css --json | jq` was cut
 * short. A write's callback runs after every earlier write to its stream, so
 * an empty write on each stream is the point both have drained. It never
 * resolves: the process ends.
 *
 * @param {number} code
 * @returns {Promise<never>}
 */
export function exitWhenWritten(code: number): Promise<never>;
export namespace silentLogger {
    export { verbose };
    export function banner(...args: any[]): void;
    export function info(...args: any[]): void;
    export function success(...args: any[]): void;
    export function highlight(...args: any[]): void;
    export function notice(...args: any[]): void;
    export function warn(...args: any[]): void;
    export function error(...args: any[]): void;
    export function debug(...args: any[]): void;
    export function plain(...args: any[]): void;
}
declare namespace _default { }
export default _default;
