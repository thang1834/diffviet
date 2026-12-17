//! Domain modules of the modular monolith. Each module owns its HTTP
//! handlers and domain rules; persistence goes through `crate::store::Store`.

pub mod ai;
pub mod billing;
pub mod history;
pub mod identity;
pub mod oidc;
pub mod phase4;
pub mod platform;
pub mod share;
