const test = require("node:test");
const assert = require("node:assert");
const { newer } = require("../update");

test("versions compare as numbers", () => {
  assert.ok(newer("v0.10.0", "0.9.0") && newer("1.0.0", "0.9.9") && newer("0.1.1", "0.1"));
  assert.ok(!newer("0.1.0", "0.1.0") && !newer("0.1.0", "v0.2.0") && !newer("", "0.1.0"));
});
