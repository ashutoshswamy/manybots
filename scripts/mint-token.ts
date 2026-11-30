// Prints a user token for testing the relay without Clerk: node --env-file=.env.local scripts/mint-token.ts <uid> <name>
// It is signed with MANYBOTS_SECRET, so it only works against a relay that has the same secret.
import { mintUser } from "../lib/auth.ts";

const [uid, name] = process.argv.slice(2);
if (!uid || !name) { console.error("usage: mint-token.ts <uid> <name>"); process.exit(1); }
console.log(mintUser({ uid, name, email: `${uid}@test.local` }));
