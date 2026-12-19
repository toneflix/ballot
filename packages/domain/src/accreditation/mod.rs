//! How a listed voter proves who they are before voting or nominating.

mod policy;

pub use policy::{
    AccreditationPolicy, Channel, CodeRules, HeldContacts, Method, PolicyError, Route,
};
