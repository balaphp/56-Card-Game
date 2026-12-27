// Checks that every virtual player thinks alone and only from what it may know. Run: bun api/tests/honest.ts
// The clock and the dice are fixed, so the same knowledge must give exactly the same move.
process.env.PORT = "0"; process.env.TABLES_FILE = ""; process.env.GAMES_DIR = "";
const E: any = await import("../game.ts");
let clock = 0, dice = 1; const now = performance.now.bind(performance), random = Math.random;
const fixed = (f: () => any) => {
  clock = 0; dice = 1; performance.now = () => clock += 0.05; Math.random = () => (dice = dice * 48271 % 2147483647) / 2147483647;
  try { return JSON.stringify(f()); } finally { performance.now = now; Math.random = random; }
};
let moves = 0, bad = 0, swapped = 0;
for (let n = 0; n < 12; n++) {
  const g = E.newGame(n % 6);
  while (!g.result) {
    if (g.phase === "trick") { E.endTrick(g); continue; }
    const me = g.turn, mine = fixed(() => E.botMove(E.view(g, me), 20));
    // The other five hands are shuffled among themselves: this player cannot know, so the move must stay the same.
    const other = structuredClone(g), rest = [0, 1, 2, 3, 4, 5].filter(i => i !== me), cards = rest.flatMap(i => other.hands[i]).sort(() => Math.random() - 0.5);
    for (const i of rest) other.hands[i] = cards.splice(0, other.hands[i].length);
    if (JSON.stringify(other.hands) !== JSON.stringify(g.hands)) swapped++;
    if (fixed(() => E.botMove(E.view(other, me), 20)) !== mine) bad++;
    // Another player thinking in between must leave nothing behind.
    if (g.phase === "bid") E.botMove({ ...E.view(g, (me + 1) % 6), turn: (me + 1) % 6 }, 5);
    if (fixed(() => E.botMove(E.view(g, me), 20)) !== mine) bad++;
    moves++;
    const e = E.act(g, me, JSON.parse(mine)); if (e) throw e;
  }
}
console.log(bad ? "FAILED" : "ok", { moves, swapped, bad });
process.exit(bad ? 1 : 0);
