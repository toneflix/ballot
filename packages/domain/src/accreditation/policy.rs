use serde::{Deserialize, Serialize};

/// A way of verifying a voter, as organizers rank them on the election.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Method {
    EmailCode,
    SmsCode,
    IdReview,
}

impl Method {
    pub fn channel(self) -> Option<Channel> {
        match self {
            Method::EmailCode => Some(Channel::Email),
            Method::SmsCode => Some(Channel::Sms),
            Method::IdReview => None,
        }
    }
}

/// Where a one-time code is sent.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Channel {
    Email,
    Sms,
}

impl Channel {
    pub const ALL: [Channel; 2] = [Channel::Email, Channel::Sms];
}

/// The contacts the registry holds for a voter.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct HeldContacts {
    pub email: bool,
    pub phone: bool,
}

impl HeldContacts {
    pub fn has(self, channel: Channel) -> bool {
        match channel {
            Channel::Email => self.email,
            Channel::Sms => self.phone,
        }
    }
}

/// Where a voter is sent: a code to the first channel, with the others offered as alternatives, or an umpire.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Route {
    Code {
        channel: Channel,
        alternatives: Vec<Channel>,
    },
    IdReview,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PolicyError {
    NoMethods,
    DuplicateMethod,
    /// With fallback on, an umpire is the last resort, so ID review can only be ranked last.
    IdReviewNotLast,
}

/// The organizers' verification order for one election.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AccreditationPolicy {
    pub methods: Vec<Method>,
    pub fallback: bool,
}

impl Default for AccreditationPolicy {
    fn default() -> Self {
        Self {
            methods: vec![Method::EmailCode, Method::SmsCode, Method::IdReview],
            fallback: true,
        }
    }
}

impl AccreditationPolicy {
    pub fn validate(&self) -> Result<(), PolicyError> {
        if self.methods.is_empty() {
            return Err(PolicyError::NoMethods);
        }

        for (index, method) in self.methods.iter().enumerate() {
            if self.methods[..index].contains(method) {
                return Err(PolicyError::DuplicateMethod);
            }
        }

        let id_review_last = self.methods.last() == Some(&Method::IdReview);
        if self.fallback && self.methods.contains(&Method::IdReview) && !id_review_last {
            return Err(PolicyError::IdReviewNotLast);
        }

        Ok(())
    }

    /// Picks where to send the voter. Without fallback only the first method counts; with it, the
    /// other ranked methods and then any other contact held are tried. An umpire is always the last resort.
    pub fn route(&self, held: HeldContacts) -> Route {
        let mut channels: Vec<Channel> = Vec::new();

        if self.fallback {
            let ranked = self.methods.iter().filter_map(|method| method.channel());
            for channel in ranked.chain(Channel::ALL) {
                if held.has(channel) && !channels.contains(&channel) {
                    channels.push(channel);
                }
            }
        } else if let Some(channel) = self.methods.first().and_then(|method| method.channel()) {
            if held.has(channel) {
                channels.push(channel);
            }
        }

        match channels.split_first() {
            Some((channel, rest)) => Route::Code {
                channel: *channel,
                alternatives: rest.to_vec(),
            },
            None => Route::IdReview,
        }
    }
}

/// Limits on one-time codes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct CodeRules {
    pub digits: u32,
    pub ttl_minutes: u32,
    pub max_attempts: u32,
    pub max_sends_per_hour: u32,
}

impl CodeRules {
    pub const STANDARD: CodeRules = CodeRules {
        digits: 6,
        ttl_minutes: 10,
        max_attempts: 5,
        max_sends_per_hour: 3,
    };
}

#[cfg(test)]
mod tests {
    use super::*;

    const BOTH: HeldContacts = HeldContacts {
        email: true,
        phone: true,
    };
    const PHONE_ONLY: HeldContacts = HeldContacts {
        email: false,
        phone: true,
    };
    const NOTHING: HeldContacts = HeldContacts {
        email: false,
        phone: false,
    };

    fn policy(methods: &[Method], fallback: bool) -> AccreditationPolicy {
        AccreditationPolicy {
            methods: methods.to_vec(),
            fallback,
        }
    }

    #[test]
    fn sends_to_the_first_ranked_channel_and_offers_the_rest() {
        let route = AccreditationPolicy::default().route(BOTH);

        assert_eq!(
            route,
            Route::Code {
                channel: Channel::Email,
                alternatives: vec![Channel::Sms]
            }
        );
    }

    #[test]
    fn falls_back_to_a_held_contact_the_organizers_did_not_rank() {
        let route = policy(&[Method::EmailCode], true).route(PHONE_ONLY);

        assert_eq!(
            route,
            Route::Code {
                channel: Channel::Sms,
                alternatives: vec![]
            }
        );
    }

    #[test]
    fn without_fallback_a_missing_first_method_goes_to_an_umpire() {
        assert_eq!(
            policy(&[Method::EmailCode, Method::SmsCode], false).route(PHONE_ONLY),
            Route::IdReview
        );
        assert_eq!(
            policy(&[Method::SmsCode], false).route(PHONE_ONLY),
            Route::Code {
                channel: Channel::Sms,
                alternatives: vec![]
            }
        );
    }

    #[test]
    fn a_voter_with_no_contact_goes_to_an_umpire() {
        assert_eq!(
            AccreditationPolicy::default().route(NOTHING),
            Route::IdReview
        );
    }

    #[test]
    fn id_review_first_sends_everyone_to_an_umpire_without_fallback() {
        assert_eq!(
            policy(&[Method::IdReview, Method::EmailCode], false).route(BOTH),
            Route::IdReview
        );
    }

    #[test]
    fn rejects_empty_and_repeated_methods() {
        assert_eq!(policy(&[], true).validate(), Err(PolicyError::NoMethods));
        assert_eq!(
            policy(&[Method::SmsCode, Method::SmsCode], true).validate(),
            Err(PolicyError::DuplicateMethod)
        );
        assert_eq!(
            policy(&[Method::IdReview, Method::EmailCode], true).validate(),
            Err(PolicyError::IdReviewNotLast)
        );
        assert_eq!(AccreditationPolicy::default().validate(), Ok(()));
    }
}
