/* tslint:disable */
/* eslint-disable */

export function apply_cii_action(text: string, options_json: string | null | undefined, action_id: string, preview_sha256: string, confirmed: boolean): any;

export function diagnose_cii_topology(text: string, options_json?: string | null): any;

export function preview_cii_action(text: string, options_json: string | null | undefined, action_id: string): any;

/**
 * Compatibility entry point deliberately cannot mutate. Even dry_run=false returns the original.
 */
export function repair_cii_topology(text: string, options_json?: string | null): any;

export function undo_cii_action(original: string, current: string, source_sha256: string, post_sha256: string): any;

export function validate_cii_file(text: string): any;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly apply_cii_action: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => [number, number, number];
    readonly diagnose_cii_topology: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly preview_cii_action: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly repair_cii_topology: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly undo_cii_action: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => [number, number, number];
    readonly validate_cii_file: (a: number, b: number) => [number, number, number];
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
