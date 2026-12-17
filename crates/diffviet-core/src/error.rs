use std::fmt;
use std::io;
use std::path::PathBuf;

/// Errors returned by diffviet-core operations.
#[derive(Debug)]
pub enum CoreError {
    /// Filesystem error, with the path that caused it when known.
    Io {
        path: Option<PathBuf>,
        source: io::Error,
    },
    /// A path that must stay inside a sync/scan root escapes it
    /// (absolute path, `..` component, or symlink target outside the root).
    PathEscapesRoot { path: PathBuf, root: PathBuf },
    /// Input is not valid UTF-8 text where text was required.
    NotUtf8 { path: PathBuf },
    /// Caller passed something structurally invalid (e.g. file vs folder).
    InvalidInput(String),
    /// The caller cancelled a long-running operation (feature 67 large
    /// file streaming checks a shared flag between chunks).
    Cancelled,
}

impl CoreError {
    pub fn io(path: impl Into<PathBuf>, source: io::Error) -> Self {
        CoreError::Io {
            path: Some(path.into()),
            source,
        }
    }
}

impl fmt::Display for CoreError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            CoreError::Io {
                path: Some(p),
                source,
            } => {
                write!(f, "{}: {source}", p.display())
            }
            CoreError::Io { path: None, source } => write!(f, "{source}"),
            CoreError::PathEscapesRoot { path, root } => {
                write!(f, "path {} escapes root {}", path.display(), root.display())
            }
            CoreError::NotUtf8 { path } => {
                write!(f, "{} is not valid UTF-8 text", path.display())
            }
            CoreError::InvalidInput(msg) => write!(f, "{msg}"),
            CoreError::Cancelled => write!(f, "operation cancelled by user"),
        }
    }
}

impl std::error::Error for CoreError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            CoreError::Io { source, .. } => Some(source),
            _ => None,
        }
    }
}

impl From<io::Error> for CoreError {
    fn from(source: io::Error) -> Self {
        CoreError::Io { path: None, source }
    }
}

pub type Result<T> = std::result::Result<T, CoreError>;
