use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use super::hex;

type Node = [u8; 32];

/// RFC 6962 Merkle tree over 32-byte hex leaves, kept in ascending order so the root never depends on
/// insertion order.
pub struct MerkleTree {
    leaves: Vec<Node>,
}

/// The sibling hashes that tie one leaf to a root.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct InclusionProof {
    pub leaf: String,
    pub index: usize,
    pub tree_size: usize,
    pub path: Vec<String>,
}

impl MerkleTree {
    /// Returns `None` when a leaf is not a 64-character lowercase hex hash.
    pub fn new(leaves: &[String]) -> Option<Self> {
        let mut nodes = leaves
            .iter()
            .map(|leaf| hex::decode::<32>(leaf))
            .collect::<Option<Vec<Node>>>()?;
        nodes.sort_unstable();

        Some(Self { leaves: nodes })
    }

    pub fn root(&self) -> String {
        hex::encode(&Self::subtree_root(&self.leaves))
    }

    pub fn prove(&self, leaf: &str) -> Option<InclusionProof> {
        let node = hex::decode::<32>(leaf)?;
        let index = self.leaves.binary_search(&node).ok()?;

        Some(InclusionProof {
            leaf: leaf.to_string(),
            index,
            tree_size: self.leaves.len(),
            path: Self::audit_path(index, &self.leaves)
                .iter()
                .map(|node| hex::encode(node))
                .collect(),
        })
    }

    fn leaf_node(leaf: &Node) -> Node {
        let mut hasher = Sha256::new();
        hasher.update([0u8]);
        hasher.update(leaf);

        hasher.finalize().into()
    }

    fn inner_node(left: &Node, right: &Node) -> Node {
        let mut hasher = Sha256::new();
        hasher.update([1u8]);
        hasher.update(left);
        hasher.update(right);

        hasher.finalize().into()
    }

    /// Largest power of two strictly below `n` (n > 1).
    fn split(n: usize) -> usize {
        let mut k = 1;
        while k << 1 < n {
            k <<= 1;
        }

        k
    }

    fn subtree_root(leaves: &[Node]) -> Node {
        match leaves.len() {
            0 => Sha256::digest([]).into(),
            1 => Self::leaf_node(&leaves[0]),
            n => {
                let k = Self::split(n);

                Self::inner_node(
                    &Self::subtree_root(&leaves[..k]),
                    &Self::subtree_root(&leaves[k..]),
                )
            }
        }
    }

    fn audit_path(index: usize, leaves: &[Node]) -> Vec<Node> {
        if leaves.len() <= 1 {
            return Vec::new();
        }

        let k = Self::split(leaves.len());
        let (mut path, sibling) = if index < k {
            (
                Self::audit_path(index, &leaves[..k]),
                Self::subtree_root(&leaves[k..]),
            )
        } else {
            (
                Self::audit_path(index - k, &leaves[k..]),
                Self::subtree_root(&leaves[..k]),
            )
        };
        path.push(sibling);

        path
    }
}

impl InclusionProof {
    /// RFC 9162 section 2.1.3.2: true when this proof ties `leaf` to `root`.
    pub fn verify(&self, leaf: &str, root: &str) -> bool {
        if leaf != self.leaf || self.index >= self.tree_size {
            return false;
        }
        let (Some(leaf), Some(root)) = (hex::decode::<32>(leaf), hex::decode::<32>(root)) else {
            return false;
        };

        let mut position = self.index;
        let mut last = self.tree_size - 1;
        let mut hash = MerkleTree::leaf_node(&leaf);

        for sibling in &self.path {
            let Some(sibling) = hex::decode::<32>(sibling) else {
                return false;
            };
            if last == 0 {
                return false;
            }

            if position & 1 == 1 || position == last {
                hash = MerkleTree::inner_node(&sibling, &hash);
                if position & 1 == 0 {
                    while position & 1 == 0 && position != 0 {
                        position >>= 1;
                        last >>= 1;
                    }
                }
            } else {
                hash = MerkleTree::inner_node(&hash, &sibling);
            }
            position >>= 1;
            last >>= 1;
        }

        last == 0 && hash == root
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn leaves(n: usize) -> Vec<String> {
        (0..n)
            .map(|i| hex::encode(&Sha256::digest(i.to_string().as_bytes())))
            .collect()
    }

    #[test]
    fn empty_tree_root_is_hash_of_nothing() {
        let tree = MerkleTree::new(&[]).unwrap();

        assert_eq!(
            tree.root(),
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
    }

    #[test]
    fn root_ignores_leaf_order() {
        let mut shuffled = leaves(7);
        shuffled.reverse();

        assert_eq!(
            MerkleTree::new(&leaves(7)).unwrap().root(),
            MerkleTree::new(&shuffled).unwrap().root()
        );
    }

    #[test]
    fn every_leaf_proves_against_the_root_for_many_sizes() {
        for size in 1..=33 {
            let all = leaves(size);
            let tree = MerkleTree::new(&all).unwrap();
            let root = tree.root();

            for leaf in &all {
                let proof = tree.prove(leaf).unwrap();
                assert!(proof.verify(leaf, &root), "size {size}, leaf {leaf}");
            }
        }
    }

    #[test]
    fn proof_fails_against_another_root_or_a_changed_path() {
        let tree = MerkleTree::new(&leaves(9)).unwrap();
        let other = MerkleTree::new(&leaves(10)).unwrap();
        let leaf = &leaves(9)[4];
        let mut proof = tree.prove(leaf).unwrap();

        assert!(!proof.verify(leaf, &other.root()));
        assert!(!proof.verify(&leaves(9)[5], &tree.root()));

        proof.path[0] = leaves(1)[0].clone();
        assert!(!proof.verify(leaf, &tree.root()));
    }

    #[test]
    fn rejects_malformed_leaves() {
        assert!(MerkleTree::new(&["xyz".to_string()]).is_none());
        assert!(MerkleTree::new(&leaves(3))
            .unwrap()
            .prove(&leaves(4)[3])
            .is_none());
    }
}
