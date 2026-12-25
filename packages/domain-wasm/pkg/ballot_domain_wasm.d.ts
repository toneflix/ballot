/* tslint:disable */
/* eslint-disable */

export function accessCatalog(): string;

export function accreditationRoute(input: string): string;

/**
 * Index of the first broken link in a JSON array of `[event, hash]` pairs, or -1 when all follow.
 */
export function auditFirstBreak(prev_hash: string, links: string): number;

export function auditGenesis(): string;

export function auditLink(prev_hash: string, event: string): string;

export function ballotLeafHash(ballot: string): string;

export function codeRules(): string;

export function decide(input: string): string;

export function decideAcross(input: string): string;

export function decideDefinition(input: string): string;

export function decideGrant(input: string): string;

export function electionPublicKey(master_secret: string, election_id: string): string;

export function electionRules(status: string): string;

/**
 * The inclusion proof for `leaf` as JSON, or `null` when the leaf is not in the set.
 */
export function merkleProof(leaves: string, leaf: string): string;

export function merkleRoot(leaves: string): string;

export function minUmpires(): number;

export function nominationCheckDecision(input: string): string;

export function nominationCheckNew(input: string): string;

export function nominationCheckSecond(input: string): string;

export function nominationStage(input: string): string;

/**
 * Cleans and checks a batch of members, reading national phone numbers in `region`.
 */
export function normalizeMembers(input: string): string;

export function permissionsAt(input: string): string;

/**
 * Region codes whose national phone numbers the domain core can read.
 */
export function phoneRegions(): string;

/**
 * Turns 8 random bytes from the host into a receipt code such as `7KQ2-M9XD-4TRB`.
 */
export function receiptCode(random: Uint8Array | number[]): string;

export function receiptHash(code: string): string;

export function recount(ballots: string): string;

export function signCommitment(master_secret: string, commitment: string): string;

export function validateBallot(input: string): string;

export function validateNominationRules(input: string): string;

export function verifyCommitment(commitment: string, public_key: string, signature: string): boolean;

export function verifyInclusion(proof: string, leaf: string, root: string): boolean;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly accessCatalog: (a: number) => void;
    readonly accreditationRoute: (a: number, b: number, c: number) => void;
    readonly auditFirstBreak: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly auditGenesis: (a: number) => void;
    readonly auditLink: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly ballotLeafHash: (a: number, b: number, c: number) => void;
    readonly codeRules: (a: number) => void;
    readonly decide: (a: number, b: number, c: number) => void;
    readonly decideAcross: (a: number, b: number, c: number) => void;
    readonly decideDefinition: (a: number, b: number, c: number) => void;
    readonly decideGrant: (a: number, b: number, c: number) => void;
    readonly electionPublicKey: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly electionRules: (a: number, b: number, c: number) => void;
    readonly merkleProof: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly merkleRoot: (a: number, b: number, c: number) => void;
    readonly minUmpires: () => number;
    readonly nominationCheckDecision: (a: number, b: number, c: number) => void;
    readonly nominationCheckNew: (a: number, b: number, c: number) => void;
    readonly nominationCheckSecond: (a: number, b: number, c: number) => void;
    readonly nominationStage: (a: number, b: number, c: number) => void;
    readonly normalizeMembers: (a: number, b: number, c: number) => void;
    readonly permissionsAt: (a: number, b: number, c: number) => void;
    readonly phoneRegions: (a: number) => void;
    readonly receiptCode: (a: number, b: number, c: number) => void;
    readonly receiptHash: (a: number, b: number, c: number) => void;
    readonly recount: (a: number, b: number, c: number) => void;
    readonly signCommitment: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly validateBallot: (a: number, b: number, c: number) => void;
    readonly validateNominationRules: (a: number, b: number, c: number) => void;
    readonly verifyCommitment: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => void;
    readonly verifyInclusion: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => void;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_add_to_stack_pointer: (a: number) => number;
    readonly __wbindgen_export: (a: number) => void;
    readonly __wbindgen_export2: (a: number, b: number, c: number) => void;
    readonly __wbindgen_export3: (a: number, b: number) => number;
    readonly __wbindgen_export4: (a: number, b: number, c: number, d: number) => number;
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
