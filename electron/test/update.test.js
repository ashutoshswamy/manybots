const test = require("node:test");
const assert = require("node:assert");
const { newer } = require("../update");

test("versions compare as numbers", () => {
  assert.ok(newer("v0.10.0", "0.9.0") && newer("1.0.0", "0.9.9") && newer("0.1.1", "0.1"));
  assert.ok(!newer("0.1.0", "0.1.0") && !newer("0.1.0", "v0.2.0") && !newer("", "0.1.0"));
});

test("updates install only when the release key signed this version and file", () => {
  const { generateKeyPairSync, sign } = require("crypto");
  const { signedBy } = require("../updater");
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const raw = publicKey.export({ type: "spki", format: "der" }).subarray(-32).toString("hex");
  const sig = sign(null, Buffer.from("0.1.2\nabc"), privateKey).toString("hex");
  assert.equal(signedBy("0.1.2", "abc", sig, raw), true);
  assert.equal(signedBy("0.1.3", "abc", sig, raw), false); // another version
  assert.equal(signedBy("0.1.2", "abd", sig, raw), false); // another file
  assert.equal(signedBy("0.1.2", "abc", sig), false);      // not the release key
  assert.equal(signedBy("0.1.2", "abc", "zz", raw), false);
});
