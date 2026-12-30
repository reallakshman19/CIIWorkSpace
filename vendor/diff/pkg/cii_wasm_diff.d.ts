/* tslint:disable */
/* eslint-disable */

export function build_cii_transfer_plan(cii_a: string, cii_b: string, options_json?: string | null): any;

export function build_node_mapping(cii_a: string, cii_b: string, mapping_options_json?: string | null): any;

export function compare_cii_files(cii_a: string, cii_b: string, options_json?: string | null): any;

/**
 * Single immutable read-only comparison/observation receipt; both views use
 * the exact same parsed inputs and mapping.
 */
export function compare_cii_receipt(cii_a: string, cii_b: string, options_json?: string | null): any;

export function parse_cii_summary(cii_text: string): any;

export function validate_cii14(cii_text: string): any;

export function validate_cii_auto(cii_text: string): any;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly build_cii_transfer_plan: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly build_node_mapping: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly compare_cii_files: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly compare_cii_receipt: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly parse_cii_summary: (a: number, b: number) => [number, number, number];
    readonly validate_cii14: (a: number, b: number) => [number, number, number];
    readonly validate_cii_auto: (a: number, b: number) => [number, number, number];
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
