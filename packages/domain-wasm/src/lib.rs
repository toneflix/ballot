//! JSON-in, JSON-out bindings so JavaScript hosts call the domain core without sharing Rust types.

use ballot_domain::audit::AuditChain;
use ballot_domain::election::ElectionStatus;
use ballot_domain::rbac::{
    Authorizer, GrantRequest, Permission, RoleAssignment, Scope, UmpireQuorum,
};
use ballot_domain::registry::{MemberInput, MemberRecord, PhoneRegion};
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

#[derive(Deserialize)]
struct NormalizeMembersInput {
    region: String,
    members: Vec<MemberInput>,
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
