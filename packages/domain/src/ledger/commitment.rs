use ed25519_dalek::{Signature, Signer, SigningKey, VerifyingKey};
use hmac::{Hmac, Mac};
use serde::{Deserialize, Serialize};
use sha2::Sha256;

use super::hex;
use super::tally::{Tally, TallyRow};
use crate::canonical::canonical_json;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CommitmentError {
    BadKey,
    BadSignature,
    /// Roots on an interim commitment, or missing from the final one.
    RootsMismatch,
}

/// A signed snapshot of the ballot box. Interim ones carry the ballot count and, for elections that show
/// live results, the tallies. Only the final one carries the ballot and receipt roots, so no earlier
/// snapshot can be matched against the published log to tell when a ballot was cast.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Commitment {
    pub election_id: String,
    pub sequence: u64,
    pub ballot_count: u64,
    pub ballot_root: Option<String>,
    pub receipt_root: Option<String>,
    pub tallies: Vec<TallyRow>,
    pub is_final: bool,
    pub published_at: String,
}

impl Commitment {
    const DOMAIN: &'static str = "ballot-commitment\n";

    /// The exact bytes that are signed.
    pub fn message(&self) -> String {
        let mut normalized = self.clone();
        normalized.tallies = Tally::normalize(normalized.tallies);
        let value = serde_json::to_value(&normalized).expect("commitment serializes");

        format!("{}{}", Self::DOMAIN, canonical_json(&value))
    }

    pub fn sign(&self, key: &ElectionKey) -> Result<String, CommitmentError> {
        self.check_roots()?;

        Ok(hex::encode(
            &key.0.sign(self.message().as_bytes()).to_bytes(),
        ))
    }

    pub fn verify(&self, public_key: &str, signature: &str) -> Result<(), CommitmentError> {
        self.check_roots()?;

        let key = hex::decode::<32>(public_key)
            .and_then(|bytes| VerifyingKey::from_bytes(&bytes).ok())
            .ok_or(CommitmentError::BadKey)?;
        let signature = hex::decode::<64>(signature)
            .map(|bytes| Signature::from_bytes(&bytes))
            .ok_or(CommitmentError::BadSignature)?;

        key.verify_strict(self.message().as_bytes(), &signature)
            .map_err(|_| CommitmentError::BadSignature)
    }

    fn check_roots(&self) -> Result<(), CommitmentError> {
        if self.is_final == self.ballot_root.is_some()
            && self.is_final == self.receipt_root.is_some()
        {
            Ok(())
        } else {
            Err(CommitmentError::RootsMismatch)
        }
    }
}

/// An election's Ed25519 signing key, derived from the deployment's master secret and the election id,
/// so no private key is ever stored.
pub struct ElectionKey(SigningKey);

impl ElectionKey {
    const DOMAIN: &'static [u8] = b"ballot-election-key\n";
    const MIN_SECRET_BYTES: usize = 32;

    pub fn derive(master_secret: &[u8], election_id: &str) -> Result<Self, CommitmentError> {
        if master_secret.len() < Self::MIN_SECRET_BYTES {
            return Err(CommitmentError::BadKey);
        }

        let mut mac =
            Hmac::<Sha256>::new_from_slice(master_secret).map_err(|_| CommitmentError::BadKey)?;
        mac.update(Self::DOMAIN);
        mac.update(election_id.as_bytes());
        let seed: [u8; 32] = mac.finalize().into_bytes().into();

        Ok(Self(SigningKey::from_bytes(&seed)))
    }

    pub fn public_key(&self) -> String {
        hex::encode(self.0.verifying_key().as_bytes())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SECRET: &[u8] = b"a master secret of at least thirty-two bytes";

    fn commitment() -> Commitment {
        Commitment {
            election_id: "e1".into(),
            sequence: 3,
            ballot_count: 2,
            ballot_root: None,
            receipt_root: None,
            tallies: vec![TallyRow {
                office_id: "o1".into(),
                candidate_id: Some("c1".into()),
                count: 2,
            }],
            is_final: false,
            published_at: "2026-12-18T10:00:00Z".into(),
        }
    }

    #[test]
    fn signature_verifies_with_the_election_public_key() {
        let key = ElectionKey::derive(SECRET, "e1").unwrap();
        let signature = commitment().sign(&key).unwrap();

        assert_eq!(commitment().verify(&key.public_key(), &signature), Ok(()));
    }

    #[test]
    fn any_change_breaks_the_signature() {
        let key = ElectionKey::derive(SECRET, "e1").unwrap();
        let signature = commitment().sign(&key).unwrap();
        let mut changed = commitment();
        changed.tallies[0].count = 3;

        assert_eq!(
            changed.verify(&key.public_key(), &signature),
            Err(CommitmentError::BadSignature)
        );
    }

    #[test]
    fn each_election_gets_its_own_key() {
        let a = ElectionKey::derive(SECRET, "e1").unwrap();
        let b = ElectionKey::derive(SECRET, "e2").unwrap();

        assert_ne!(a.public_key(), b.public_key());
        assert_eq!(
            a.public_key(),
            ElectionKey::derive(SECRET, "e1").unwrap().public_key()
        );
    }

    #[test]
    fn only_the_final_commitment_carries_roots() {
        let key = ElectionKey::derive(SECRET, "e1").unwrap();
        let mut interim = commitment();
        interim.ballot_root = Some("00".repeat(32));
        let mut last = commitment();
        last.is_final = true;
        last.receipt_root = Some("11".repeat(32));

        assert_eq!(interim.sign(&key), Err(CommitmentError::RootsMismatch));
        assert_eq!(last.sign(&key), Err(CommitmentError::RootsMismatch));

        last.ballot_root = Some("00".repeat(32));
        assert!(last.sign(&key).is_ok());
    }

    #[test]
    fn short_secrets_are_refused() {
        assert!(ElectionKey::derive(b"short", "e1").is_err());
    }

    #[test]
    fn zero_tally_rows_do_not_change_the_message() {
        let mut padded = commitment();
        padded.tallies.push(TallyRow {
            office_id: "o1".into(),
            candidate_id: None,
            count: 0,
        });

        assert_eq!(padded.message(), commitment().message());
    }
}
