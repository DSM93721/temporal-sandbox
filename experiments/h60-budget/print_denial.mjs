// Print the exact budget-gate denial string for the current live session.
// Run with SOP_ALLOW_SESSIONS=1; never prints the session id.
import { apply } from '../../../dsh-superop/lib/index.js';

let guard = null;
const ctx = {
  tools: { register: () => () => {}, guard: (fn) => { guard = fn; return () => {}; } },
  effect: () => {},
};
apply(ctx, { budgetGuard: { tokens: 1, recent: 100, includeParent: true } });
if (!guard) throw new Error('guard not registered');
const msg = guard({ name: 'subagent', agent: { id: process.env.DSH_SESSION_ID } });
console.log(msg ?? 'ALLOWED (no denial)');
