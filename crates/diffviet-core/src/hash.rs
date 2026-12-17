//! Content hashing for change detection.
//!
//! We deliberately use a hand-written FNV-1a 64-bit hash instead of pulling
//! in `sha2`: this hash only answers "did the content change between two
//! scans?", it is never used for security, integrity proofs, or
//! deduplication across untrusted inputs. FNV-1a is fast, streaming, and
//! has no dependency cost. Collision risk for change detection is
//! negligible (2^-64 per pair) and tree comparison also compares file
//! sizes. Do NOT reuse this where an attacker can craft collisions.

use std::fs::File;
use std::io::{self, Read};
use std::path::Path;

const FNV_OFFSET: u64 = 0xcbf2_9ce4_8422_2325;
const FNV_PRIME: u64 = 0x0000_0100_0000_01b3;

/// Streaming FNV-1a 64-bit hasher.
#[derive(Debug, Clone)]
pub struct Fnv1a64 {
    state: u64,
}

impl Default for Fnv1a64 {
    fn default() -> Self {
        Self::new()
    }
}

impl Fnv1a64 {
    pub fn new() -> Self {
        Fnv1a64 { state: FNV_OFFSET }
    }

    pub fn update(&mut self, bytes: &[u8]) {
        for &b in bytes {
            self.state ^= u64::from(b);
            self.state = self.state.wrapping_mul(FNV_PRIME);
        }
    }

    pub fn finish(&self) -> u64 {
        self.state
    }
}

/// Hash a byte slice in one shot.
pub fn hash_bytes(bytes: &[u8]) -> u64 {
    let mut h = Fnv1a64::new();
    h.update(bytes);
    h.finish()
}

/// Hash one text line (without its line terminator; callers strip `\n`/`\r\n`).
pub fn hash_line(line: &str) -> u64 {
    hash_bytes(line.as_bytes())
}

/// Stream-hash a whole file in 64 KiB chunks; never loads it into memory.
/// Returns `(hash, size_in_bytes)`.
pub fn hash_file(path: &Path) -> io::Result<(u64, u64)> {
    let mut file = File::open(path)?;
    let mut hasher = Fnv1a64::new();
    let mut buf = [0u8; 64 * 1024];
    let mut size: u64 = 0;
    loop {
        let n = file.read(&mut buf)?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
        size += n as u64;
    }
    Ok((hasher.finish(), size))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn known_vectors() {
        // Published FNV-1a 64 test vectors.
        assert_eq!(hash_bytes(b""), 0xcbf2_9ce4_8422_2325);
        assert_eq!(hash_bytes(b"a"), 0xaf63_dc4c_8601_ec8c);
        assert_eq!(hash_bytes(b"foobar"), 0x8594_4171_f739_67e8);
    }

    #[test]
    fn streaming_matches_one_shot() {
        let data: Vec<u8> = (0..100_000u32).map(|i| (i % 251) as u8).collect();
        let mut h = Fnv1a64::new();
        for chunk in data.chunks(7) {
            h.update(chunk);
        }
        assert_eq!(h.finish(), hash_bytes(&data));
    }
}
