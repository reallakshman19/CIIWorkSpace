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
