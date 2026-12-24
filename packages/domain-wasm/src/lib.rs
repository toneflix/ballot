//! JSON-in, JSON-out bindings so JavaScript hosts call the domain core without sharing Rust types.

use ballot_domain::accreditation::{AccreditationPolicy, CodeRules, HeldContacts};
use ballot_domain::audit::AuditChain;
use ballot_domain::election::ElectionStatus;
use ballot_domain::ledger::{
    Ballot, Commitment, ElectionKey, InclusionProof, MerkleTree, ReceiptCode, Tally,
};
use ballot_domain::nomination::{NominationFacts, NominationRules, SecondAttempt};
use ballot_domain::rbac::{
    AccessCatalog, Authorizer, GrantRequest, Permission, RoleAssignment, RoleDefinition, Scope,
    UmpireQuorum,
};
use ballot_domain::registry::{MemberInput, MemberRecord, PhoneRegion};
use ballot_domain::voting::{BallotDefinition, Choice};
use serde::{Deserialize, Serialize};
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

#[derive(Deserialize)]
struct DecideDefinitionInput {
    actor: Vec<RoleAssignment>,
    definition: RoleDefinition,
}

#[derive(Deserialize)]
struct NormalizeMembersInput {
    region: String,
    members: Vec<MemberInput>,
}

#[derive(Deserialize)]
struct RouteInput {
    policy: AccreditationPolicy,
    held: HeldContacts,
}

#[derive(Deserialize)]
struct NewNominationInput {
    rules: NominationRules,
    nominator_is_nominee: bool,
    made_for_office: u32,
}

#[derive(Deserialize)]
struct SecondInput {
    rules: NominationRules,
    facts: NominationFacts,
    attempt: SecondAttempt,
}

#[derive(Deserialize)]
struct StageInput {
    rules: NominationRules,
    facts: NominationFacts,
}

#[derive(Deserialize)]
struct DecisionInput {
    rules: NominationRules,
    facts: NominationFacts,
    approve: bool,
}

#[derive(Deserialize)]
struct BallotInput {
    definition: BallotDefinition,
    choices: Vec<Choice>,
}

/// A rule check's answer as `{"ok": value}` or `{"error": reason}`.
#[derive(Serialize)]
#[serde(rename_all = "snake_case")]
enum Checked<T, E> {
    Ok(T),
    Error(E),
}

impl<T, E> From<Result<T, E>> for Checked<T, E> {
    fn from(result: Result<T, E>) -> Self {
        match result {
            Ok(value) => Checked::Ok(value),
            Err(error) => Checked::Error(error),
        }
    }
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

#[wasm_bindgen(js_name = decideDefinition)]
pub fn decide_definition(input: &str) -> Result<String, JsError> {
    let input: DecideDefinitionInput = parse(input)?;

    to_json(&Authorizer.decide_definition(&input.actor, &input.definition))
}

#[wasm_bindgen(js_name = accessCatalog)]
pub fn access_catalog() -> Result<String, JsError> {
    to_json(&AccessCatalog::new())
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

#[wasm_bindgen(js_name = electionRules)]
pub fn election_rules(status: &str) -> Result<String, JsError> {
    let status: ElectionStatus = parse(&format!("\"{status}\""))?;

    to_json(&status.rules())
}

/// Cleans and checks a batch of members, reading national phone numbers in `region`.
#[wasm_bindgen(js_name = normalizeMembers)]
pub fn normalize_members(input: &str) -> Result<String, JsError> {
    let input: NormalizeMembersInput = parse(input)?;
    let region = PhoneRegion::find(&input.region);
    let records: Vec<MemberRecord> = input
        .members
        .iter()
        .map(|member| MemberRecord::normalize(member, region))
        .collect();

    to_json(&records)
}

/// Region codes whose national phone numbers the domain core can read.
#[wasm_bindgen(js_name = phoneRegions)]
pub fn phone_regions() -> Result<String, JsError> {
    let codes: Vec<&str> = PhoneRegion::ALL.iter().map(|region| region.code).collect();

    to_json(&codes)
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

#[wasm_bindgen(js_name = accreditationRoute)]
pub fn accreditation_route(input: &str) -> Result<String, JsError> {
    let input: RouteInput = parse(input)?;
    let route = input
        .policy
        .validate()
        .map(|()| input.policy.route(input.held));

    to_json(&Checked::from(route))
}

#[wasm_bindgen(js_name = codeRules)]
pub fn code_rules() -> Result<String, JsError> {
    to_json(&CodeRules::STANDARD)
}

#[wasm_bindgen(js_name = nominationCheckNew)]
pub fn nomination_check_new(input: &str) -> Result<String, JsError> {
    let input: NewNominationInput = parse(input)?;

    let checked = input.rules.validate().and_then(|()| {
        input
            .rules
            .check_new(input.nominator_is_nominee, input.made_for_office)
    });

    to_json(&Checked::from(checked))
}

#[wasm_bindgen(js_name = nominationCheckSecond)]
pub fn nomination_check_second(input: &str) -> Result<String, JsError> {
    let input: SecondInput = parse(input)?;

    let checked = input
        .rules
        .validate()
        .and_then(|()| input.rules.check_second(input.facts, input.attempt));

    to_json(&Checked::from(checked))
}

#[wasm_bindgen(js_name = nominationCheckDecision)]
pub fn nomination_check_decision(input: &str) -> Result<String, JsError> {
    let input: DecisionInput = parse(input)?;

    let checked = input
        .rules
        .validate()
        .and_then(|()| input.rules.check_decision(input.facts, input.approve));

    to_json(&Checked::from(checked))
}

#[wasm_bindgen(js_name = nominationStage)]
pub fn nomination_stage(input: &str) -> Result<String, JsError> {
    let input: StageInput = parse(input)?;

    to_json(&input.rules.stage(input.facts))
}

#[wasm_bindgen(js_name = validateNominationRules)]
pub fn validate_nomination_rules(input: &str) -> Result<String, JsError> {
    let rules: NominationRules = parse(input)?;

    to_json(&Checked::from(rules.validate()))
}

#[wasm_bindgen(js_name = validateBallot)]
pub fn validate_ballot(input: &str) -> Result<String, JsError> {
    let input: BallotInput = parse(input)?;

    to_json(&Checked::from(input.definition.validate(&input.choices)))
}
