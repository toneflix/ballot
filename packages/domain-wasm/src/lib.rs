//! JSON-in, JSON-out bindings so JavaScript hosts call the domain core without sharing Rust types.

use ballot_domain::audit::AuditChain;
use ballot_domain::ledger::{
    Ballot, Commitment, ElectionKey, InclusionProof, MerkleTree, ReceiptCode, Tally,
};
use ballot_domain::rbac::{
    Authorizer, GrantRequest, Permission, RoleAssignment, Scope, UmpireQuorum,
};
use serde::Deserialize;
use wasm_bindgen::prelude::*;

#[derive(Deserialize)]
struct DecideInput {
    assignments: Vec<RoleAssignment>,
    permission: Permission,
    target: Scope,
}

#[derive(Deserialize)]
struct DecideAcrossInput {
    assignments: Vec<RoleAssignment>,
    permission: Permission,
    within: Scope,
}

#[derive(Deserialize)]
struct PermissionsAtInput {
    assignments: Vec<RoleAssignment>,
    target: Scope,
}

#[derive(Deserialize)]
struct DecideGrantInput {
    actor: Vec<RoleAssignment>,
    request: GrantRequest,
}

fn parse<'a, T: Deserialize<'a>>(json: &'a str) -> Result<T, JsError> {
    serde_json::from_str(json).map_err(|error| JsError::new(&error.to_string()))
}

fn to_json<T: serde::Serialize>(value: &T) -> Result<String, JsError> {
    serde_json::to_string(value).map_err(|error| JsError::new(&error.to_string()))
}

#[wasm_bindgen]
pub fn decide(input: &str) -> Result<String, JsError> {
    let input: DecideInput = parse(input)?;

    to_json(&Authorizer.decide(&input.assignments, input.permission, &input.target))
}

#[wasm_bindgen(js_name = decideAcross)]
pub fn decide_across(input: &str) -> Result<String, JsError> {
    let input: DecideAcrossInput = parse(input)?;

    to_json(&Authorizer.decide_across(&input.assignments, input.permission, &input.within))
}

#[wasm_bindgen(js_name = permissionsAt)]
pub fn permissions_at(input: &str) -> Result<String, JsError> {
    let input: PermissionsAtInput = parse(input)?;

    to_json(&Authorizer.permissions_at(&input.assignments, &input.target))
}

#[wasm_bindgen(js_name = decideGrant)]
pub fn decide_grant(input: &str) -> Result<String, JsError> {
    let input: DecideGrantInput = parse(input)?;

    to_json(&Authorizer.decide_grant(&input.actor, &input.request))
}

#[wasm_bindgen(js_name = auditLink)]
pub fn audit_link(prev_hash: &str, event: &str) -> Result<String, JsError> {
    let event: serde_json::Value = parse(event)?;

    Ok(AuditChain::link(prev_hash, &event))
}

/// Index of the first broken link in a JSON array of `[event, hash]` pairs, or -1 when all follow.
#[wasm_bindgen(js_name = auditFirstBreak)]
pub fn audit_first_break(prev_hash: &str, links: &str) -> Result<i32, JsError> {
    let links: Vec<(serde_json::Value, String)> = parse(links)?;

    Ok(AuditChain::first_break(prev_hash, &links).map_or(-1, |index| index as i32))
}

#[wasm_bindgen(js_name = auditGenesis)]
pub fn audit_genesis() -> String {
    AuditChain::GENESIS.to_string()
}

#[wasm_bindgen(js_name = minUmpires)]
pub fn min_umpires() -> u32 {
    UmpireQuorum::MIN_UMPIRES
}

#[wasm_bindgen(js_name = ballotLeafHash)]
pub fn ballot_leaf_hash(ballot: &str) -> Result<String, JsError> {
    let ballot: Ballot = parse(ballot)?;

    Ok(ballot.leaf_hash())
}

/// Turns 8 random bytes from the host into a receipt code such as `7KQ2-M9XD-4TRB`.
#[wasm_bindgen(js_name = receiptCode)]
pub fn receipt_code(random: &[u8]) -> Result<String, JsError> {
    let bytes: [u8; 8] = random
        .try_into()
        .map_err(|_| JsError::new("receiptCode needs exactly 8 random bytes"))?;

    Ok(ReceiptCode::from_random(bytes).display())
}

#[wasm_bindgen(js_name = receiptHash)]
pub fn receipt_hash(code: &str) -> Result<String, JsError> {
    ReceiptCode::parse(code)
        .map(|code| code.hash())
        .map_err(|_| JsError::new("receipt code is malformed"))
}

fn tree(leaves: &str) -> Result<MerkleTree, JsError> {
    let leaves: Vec<String> = parse(leaves)?;

    MerkleTree::new(&leaves)
        .ok_or_else(|| JsError::new("every leaf must be a 64-character hex hash"))
}

#[wasm_bindgen(js_name = merkleRoot)]
pub fn merkle_root(leaves: &str) -> Result<String, JsError> {
    Ok(tree(leaves)?.root())
}

/// The inclusion proof for `leaf` as JSON, or `null` when the leaf is not in the set.
#[wasm_bindgen(js_name = merkleProof)]
pub fn merkle_proof(leaves: &str, leaf: &str) -> Result<String, JsError> {
    to_json(&tree(leaves)?.prove(leaf))
}

#[wasm_bindgen(js_name = verifyInclusion)]
pub fn verify_inclusion(proof: &str, leaf: &str, root: &str) -> Result<bool, JsError> {
    let proof: InclusionProof = parse(proof)?;

    Ok(proof.verify(leaf, root))
}

#[wasm_bindgen]
pub fn recount(ballots: &str) -> Result<String, JsError> {
    let ballots: Vec<Ballot> = parse(ballots)?;
    let mut tally = Tally::new();

    for ballot in &ballots {
        if !tally.add(ballot) {
            return Err(JsError::new(&format!(
                "ballot {} names an office twice",
                ballot.id
            )));
        }
    }

    to_json(&tally.rows())
}

fn election_key(master_secret: &str, election_id: &str) -> Result<ElectionKey, JsError> {
    ElectionKey::derive(master_secret.as_bytes(), election_id)
        .map_err(|_| JsError::new("the signing secret must be at least 32 bytes"))
}

#[wasm_bindgen(js_name = electionPublicKey)]
pub fn election_public_key(master_secret: &str, election_id: &str) -> Result<String, JsError> {
    Ok(election_key(master_secret, election_id)?.public_key())
}

#[wasm_bindgen(js_name = signCommitment)]
pub fn sign_commitment(master_secret: &str, commitment: &str) -> Result<String, JsError> {
    let commitment: Commitment = parse(commitment)?;
    let key = election_key(master_secret, &commitment.election_id)?;

    commitment
        .sign(&key)
        .map_err(|_| JsError::new("only the final commitment carries the ballot and receipt roots"))
}

#[wasm_bindgen(js_name = verifyCommitment)]
pub fn verify_commitment(
    commitment: &str,
    public_key: &str,
    signature: &str,
) -> Result<bool, JsError> {
    let commitment: Commitment = parse(commitment)?;

    Ok(commitment.verify(public_key, signature).is_ok())
}
