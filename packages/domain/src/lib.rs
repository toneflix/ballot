//! Ballot domain core. Pure rules with no I/O, compiled natively and to WebAssembly.

pub mod audit;
pub mod canonical;
pub mod election;
pub mod rbac;
pub mod registry;
