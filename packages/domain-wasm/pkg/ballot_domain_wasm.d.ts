/* tslint:disable */
/* eslint-disable */

export function auditGenesis(): string;

export function auditLink(prev_hash: string, event: string): string;

export function decide(input: string): string;

export function decideAcross(input: string): string;

export function decideGrant(input: string): string;

export function electionRules(status: string): string;

export function minUmpires(): number;

/**
 * Cleans and checks a batch of members, reading national phone numbers in `region`.
 */
export function normalizeMembers(input: string): string;

export function permissionsAt(input: string): string;

/**
 * Region codes whose national phone numbers the domain core can read.
 */
export function phoneRegions(): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly auditGenesis: (a: number) => void;
    readonly auditLink: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly decide: (a: number, b: number, c: number) => void;
    readonly decideAcross: (a: number, b: number, c: number) => void;
    readonly decideGrant: (a: number, b: number, c: number) => void;
    readonly electionRules: (a: number, b: number, c: number) => void;
    readonly minUmpires: () => number;
    readonly normalizeMembers: (a: number, b: number, c: number) => void;
    readonly permissionsAt: (a: number, b: number, c: number) => void;
    readonly phoneRegions: (a: number) => void;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_add_to_stack_pointer: (a: number) => number;
    readonly __wbindgen_export: (a: number, b: number, c: number) => void;
    readonly __wbindgen_export2: (a: number, b: number) => number;
    readonly __wbindgen_export3: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_export4: (a: number) => void;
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
export default function __wbg_init (module_or_path: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
