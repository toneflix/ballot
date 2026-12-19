//! Verifiable results: ballot leaves, receipts, Merkle commitments and recounts.
//!
//! Ballots and receipts are committed as two separate sorted sets. Only the final commitment carries
//! the receipt root, so a receipt proves a ballot was counted without pointing at which ballot it is.

mod ballot;
mod commitment;
mod hex;
mod merkle;
mod receipt;
mod tally;

pub use ballot::{Ballot, Choice};
pub use commitment::{Commitment, CommitmentError, ElectionKey};
pub use merkle::{InclusionProof, MerkleTree};
pub use receipt::{ReceiptCode, ReceiptError};
pub use tally::{Tally, TallyRow};
