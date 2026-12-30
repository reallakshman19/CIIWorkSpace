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
