declare module 'process/browser' {
  // hrtime, emitWarning, platform and arch are added by the polyfill.
  type Noop = (...args: unknown[]) => void;
  const process: {
    title: string;
    browser: boolean;
    env: Record<string, string | undefined>;
    argv: string[];
    version: string;
    versions: Record<string, string>;
    on: Noop;
    addListener: Noop;
    once: Noop;
    off: Noop;
    removeListener: Noop;
    removeAllListeners: Noop;
    emit: Noop;
    prependListener: Noop;
    prependOnceListener: Noop;
    listeners: (name: string) => unknown[];
    binding: (name: string) => never;
    cwd: () => string;
    chdir: (dir: string) => never;
    umask: () => number;
    nextTick: (fn: (...args: unknown[]) => void, ...args: unknown[]) => void;
    hrtime?: (time?: [number, number]) => [number, number];
    emitWarning?: (...args: unknown[]) => void;
    platform?: string;
    arch?: string;
  };
  export default process;
}
