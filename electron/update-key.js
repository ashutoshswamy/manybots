// The release signing key (ed25519, raw public half, hex): the same key the Rust app trusts (desktop/src/updater.rs).
// The private half lives in the MANYBOTS_SIGNING_KEY repository secret and on the maintainer's machine, never in the repo.
const { createPublicKey } = require("crypto");

const PUBLIC_KEY = "397f2456668a8a72b704673404807817be64df68b01a512c9e220b39503f8a38";
const SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex"); // wraps a raw ed25519 key as SPKI DER
const publicKeyObject = (hex) => createPublicKey({ key: Buffer.concat([SPKI_PREFIX, Buffer.from(hex, "hex")]), format: "der", type: "spki" });

module.exports = { PUBLIC_KEY, publicKeyObject };
