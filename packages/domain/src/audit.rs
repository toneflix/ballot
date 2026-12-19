use serde_json::Value;
use sha2::{Digest, Sha256};

use crate::canonical::canonical_json;

/// Hash chain over audit events: each hash covers the previous hash and the canonical event.
pub struct AuditChain;

impl AuditChain {
    /// Previous hash used for the first event of a chain.
    pub const GENESIS: &'static str =
        "0000000000000000000000000000000000000000000000000000000000000000";

    pub fn link(prev_hash: &str, event: &Value) -> String {
        let mut hasher = Sha256::new();
        hasher.update(prev_hash.as_bytes());
        hasher.update(b"\n");
        hasher.update(canonical_json(event).as_bytes());

        to_hex(&hasher.finalize())
    }

    /// Checks that every hash in `links` follows from the one before it.
    pub fn verify(links: &[(Value, String)]) -> bool {
        Self::first_break(Self::GENESIS, links).is_none()
    }

    /// Index of the first link whose hash does not follow from `prev_hash` and the links before it, so a
    /// long chain can be checked in slices.
    pub fn first_break(prev_hash: &str, links: &[(Value, String)]) -> Option<usize> {
        let mut prev = prev_hash.to_string();

        for (index, (event, hash)) in links.iter().enumerate() {
            let expected = Self::link(&prev, event);
            if &expected != hash {
                return Some(index);
            }
            prev = expected;
        }

        None
    }
}

fn to_hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn link_ignores_key_order() {
        let a = AuditChain::link(AuditChain::GENESIS, &json!({ "a": 1, "b": 2 }));
        let b = AuditChain::link(AuditChain::GENESIS, &json!({ "b": 2, "a": 1 }));

        assert_eq!(a, b);
        assert_eq!(a.len(), 64);
    }

    #[test]
    fn verify_detects_a_changed_event() {
        let first = json!({ "action": "session.started" });
        let second = json!({ "action": "session.ended" });
        let first_hash = AuditChain::link(AuditChain::GENESIS, &first);
        let second_hash = AuditChain::link(&first_hash, &second);

        assert!(AuditChain::verify(&[
            (first.clone(), first_hash.clone()),
            (second, second_hash.clone()),
        ]));
        assert!(!AuditChain::verify(&[
            (first, first_hash),
            (json!({ "action": "tampered" }), second_hash),
        ]));
    }

    #[test]
    fn first_break_checks_a_slice_from_its_previous_hash() {
        let first = json!({ "action": "a" });
        let second = json!({ "action": "b" });
        let first_hash = AuditChain::link(AuditChain::GENESIS, &first);
        let second_hash = AuditChain::link(&first_hash, &second);

        assert_eq!(
            AuditChain::first_break(&first_hash, &[(second.clone(), second_hash.clone())]),
            None
        );
        assert_eq!(
            AuditChain::first_break(AuditChain::GENESIS, &[(second, second_hash)]),
            Some(0)
        );
    }
}
