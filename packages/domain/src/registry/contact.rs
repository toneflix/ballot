/// A lowercased email address that passed a structural check.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Email(String);

impl Email {
    const MAX_LENGTH: usize = 254;
    const MAX_LOCAL_LENGTH: usize = 64;

    pub fn parse(raw: &str) -> Option<Email> {
        let email = raw.trim().to_lowercase();
        if email.len() > Self::MAX_LENGTH || email.chars().any(char::is_whitespace) {
            return None;
        }

        let (local, domain) = email.split_once('@')?;
        let valid_local = !local.is_empty()
            && local.len() <= Self::MAX_LOCAL_LENGTH
            && !local.starts_with('.')
            && !local.ends_with('.')
            && !local.contains("..")
            && local
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || "!#$%&'*+/=?^_`{|}~.-".contains(c));
        let labels: Vec<&str> = domain.split('.').collect();
        let valid_domain = labels.len() >= 2
            && labels.iter().all(|label| {
                !label.is_empty()
                    && label.len() <= 63
                    && !label.starts_with('-')
                    && !label.ends_with('-')
                    && label.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
            })
            && labels.last().is_some_and(|tld| tld.len() >= 2);

        (valid_local && valid_domain).then_some(Email(email))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// How numbers are written in one country: its calling code, trunk prefix and national number lengths.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PhoneRegion {
    pub code: &'static str,
    pub calling_code: &'static str,
    pub trunk_prefix: Option<&'static str>,
    pub national_lengths: &'static [usize],
}

impl PhoneRegion {
    pub const ALL: [PhoneRegion; 24] = [
        Self::new("NG", "234", Some("0"), &[10]),
        Self::new("GH", "233", Some("0"), &[9]),
        Self::new("KE", "254", Some("0"), &[9]),
        Self::new("ZA", "27", Some("0"), &[9]),
        Self::new("UG", "256", Some("0"), &[9]),
        Self::new("TZ", "255", Some("0"), &[9]),
        Self::new("RW", "250", Some("0"), &[9]),
        Self::new("ZM", "260", Some("0"), &[9]),
        Self::new("ZW", "263", Some("0"), &[9]),
        Self::new("EG", "20", Some("0"), &[10]),
        Self::new("CM", "237", None, &[9]),
        Self::new("SN", "221", None, &[9]),
        Self::new("CI", "225", None, &[10]),
        Self::new("GB", "44", Some("0"), &[10]),
        Self::new("IE", "353", Some("0"), &[9]),
        Self::new("DE", "49", Some("0"), &[10, 11]),
        Self::new("FR", "33", Some("0"), &[9]),
        Self::new("NL", "31", Some("0"), &[9]),
        Self::new("US", "1", Some("1"), &[10]),
        Self::new("CA", "1", Some("1"), &[10]),
        Self::new("IN", "91", Some("0"), &[10]),
        Self::new("AE", "971", Some("0"), &[9]),
        Self::new("SA", "966", Some("0"), &[9]),
        Self::new("AU", "61", Some("0"), &[9]),
    ];

    const fn new(
        code: &'static str,
        calling_code: &'static str,
        trunk_prefix: Option<&'static str>,
        national_lengths: &'static [usize],
    ) -> Self {
        Self {
            code,
            calling_code,
            trunk_prefix,
            national_lengths,
        }
    }

    pub fn find(code: &str) -> Option<PhoneRegion> {
        Self::ALL
            .into_iter()
            .find(|region| region.code.eq_ignore_ascii_case(code))
    }

    fn by_calling_code(digits: &str) -> Option<PhoneRegion> {
        Self::ALL
            .into_iter()
            .find(|region| digits.starts_with(region.calling_code))
    }

    fn fits(&self, national: &str) -> bool {
        self.national_lengths.contains(&national.len()) && !national.starts_with('0')
    }
}

/// A phone number in E.164 form, such as +2348030000001.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Phone(String);

impl Phone {
    const MIN_DIGITS: usize = 8;
    const MAX_DIGITS: usize = 15;

    /// Reads a number written internationally (+ or 00) or nationally in `region`.
    pub fn parse(raw: &str, region: Option<PhoneRegion>) -> Option<Phone> {
        let trimmed = raw.trim();
        if trimmed
            .chars()
            .any(|c| !(c.is_ascii_digit() || " +-.()/".contains(c)))
        {
            return None;
        }

        let digits: String = trimmed.chars().filter(char::is_ascii_digit).collect();
        if let Some(international) = trimmed
            .strip_prefix('+')
            .map(|_| digits.as_str())
            .or_else(|| digits.strip_prefix("00"))
        {
            return Self::international(international);
        }

        let region = region?;
        if let Some(national) = region
            .trunk_prefix
            .and_then(|prefix| digits.strip_prefix(prefix))
            .filter(|national| region.fits(national))
        {
            return Some(Phone(format!("+{}{national}", region.calling_code)));
        }
        if region.fits(&digits) {
            return Some(Phone(format!("+{}{digits}", region.calling_code)));
        }
        if digits.starts_with(region.calling_code) {
            return Self::international(&digits);
        }

        None
    }

    fn international(digits: &str) -> Option<Phone> {
        if !(Self::MIN_DIGITS..=Self::MAX_DIGITS).contains(&digits.len()) || digits.starts_with('0')
        {
            return None;
        }

        let known = PhoneRegion::by_calling_code(digits);
        let fits = known.is_none_or(|region| region.fits(&digits[region.calling_code.len()..]));

        fits.then(|| Phone(format!("+{digits}")))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ng(raw: &str) -> Option<String> {
        Phone::parse(raw, PhoneRegion::find("NG")).map(|phone| phone.0)
    }

    #[test]
    fn emails_are_lowercased_and_checked() {
        assert_eq!(
            Email::parse(" Member1@Example.COM ").unwrap().as_str(),
            "member1@example.com"
        );

        for bad in [
            "member2@example",
            "no-at.example.com",
            "a b@example.com",
            "a@@example.com",
            "@example.com",
            "a@-example.com",
            "a..b@example.com",
        ] {
            assert!(Email::parse(bad).is_none(), "{bad}");
        }
    }

    #[test]
    fn nigerian_numbers_become_e164() {
        assert_eq!(ng("0803 000 0003").as_deref(), Some("+2348030000003"));
        assert_eq!(ng("803-000-0003").as_deref(), Some("+2348030000003"));
        assert_eq!(ng("2348030000003").as_deref(), Some("+2348030000003"));
        assert_eq!(ng("+234 803 000 0003").as_deref(), Some("+2348030000003"));
        assert_eq!(ng("00234 803 000 0003").as_deref(), Some("+2348030000003"));
    }

    #[test]
    fn foreign_numbers_keep_their_own_code() {
        assert_eq!(ng("+44 20 7946 0958").as_deref(), Some("+442079460958"));
        assert_eq!(ng("+1 (415) 555-0100").as_deref(), Some("+14155550100"));
    }

    #[test]
    fn wrong_lengths_and_letters_are_rejected() {
        for bad in [
            "0803 000 003",
            "+234 803 000 00031",
            "0803-CALL-ME",
            "12",
            "",
        ] {
            assert!(ng(bad).is_none(), "{bad}");
        }
    }

    #[test]
    fn national_numbers_need_a_region() {
        assert!(Phone::parse("08030000003", None).is_none());
        assert!(Phone::parse("+2348030000003", None).is_some());
    }
}
