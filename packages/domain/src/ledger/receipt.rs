use sha2::{Digest, Sha256};

use super::hex;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReceiptError {
    Malformed,
}

/// The code a voter keeps after casting, such as `7KQ2-M9XD-4TRB`: 60 random bits in Crockford base32.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ReceiptCode(String);

impl ReceiptCode {
    const ALPHABET: &'static [u8; 32] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";
    const LENGTH: usize = 12;
    const DOMAIN: &'static [u8] = b"ballot-receipt\n";

    /// Builds a code from random bytes; the caller supplies the randomness.
    pub fn from_random(bytes: [u8; 8]) -> Self {
        let mut value = u64::from_be_bytes(bytes);
        let mut code = String::with_capacity(Self::LENGTH);

        for _ in 0..Self::LENGTH {
            code.push(Self::ALPHABET[(value & 31) as usize] as char);
            value >>= 5;
        }

        Self(code)
    }

    /// Accepts what a voter types: any case, dashes or spaces, and the usual look-alikes (O, I, L).
    pub fn parse(input: &str) -> Result<Self, ReceiptError> {
        let mut code = String::with_capacity(Self::LENGTH);

        for ch in input.chars().filter(|ch| *ch != '-' && !ch.is_whitespace()) {
            let ch = match ch.to_ascii_uppercase() {
                'O' => '0',
                'I' | 'L' => '1',
                other => other,
            };
            if !ch.is_ascii() || !Self::ALPHABET.contains(&(ch as u8)) || code.len() == Self::LENGTH
            {
                return Err(ReceiptError::Malformed);
            }
            code.push(ch);
        }

        if code.len() != Self::LENGTH {
            return Err(ReceiptError::Malformed);
        }

        Ok(Self(code))
    }

    /// Grouped for display: `XXXX-XXXX-XXXX`.
    pub fn display(&self) -> String {
        format!("{}-{}-{}", &self.0[0..4], &self.0[4..8], &self.0[8..12])
    }

    /// What the ballot box stores and publishes; the code itself is never kept.
    pub fn hash(&self) -> String {
        let mut hasher = Sha256::new();
        hasher.update(Self::DOMAIN);
        hasher.update(self.0.as_bytes());

        hex::encode(&hasher.finalize())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_through_display_and_parse() {
        let code = ReceiptCode::from_random([1, 2, 3, 4, 5, 6, 7, 8]);
        let typed = code.display().to_lowercase().replace('-', " ");

        assert_eq!(ReceiptCode::parse(&typed).unwrap(), code);
        assert_eq!(code.display().len(), 14);
    }

    #[test]
    fn reads_look_alike_letters() {
        assert_eq!(
            ReceiptCode::parse("OOOO-IIII-LLLL").unwrap(),
            ReceiptCode::parse("0000-1111-1111").unwrap()
        );
    }

    #[test]
    fn rejects_wrong_length_and_letters() {
        assert_eq!(ReceiptCode::parse("ABC"), Err(ReceiptError::Malformed));
        assert_eq!(
            ReceiptCode::parse("UUUU-UUUU-UUUU"),
            Err(ReceiptError::Malformed)
        );
    }

    #[test]
    fn hash_is_stable_for_the_same_code() {
        let a = ReceiptCode::parse("7KQ2-M9XD-4TRB").unwrap();
        let b = ReceiptCode::parse("7kq2m9xd4trb").unwrap();

        assert_eq!(a.hash(), b.hash());
    }
}
