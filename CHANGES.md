# Versions of the game library

The version is the `VERSION` line in `api/index.tsx`. It is saved with every hand.

## 1.0.24

- The screen of a phone no longer jumps up and down while the chat is open. The chat's text box was made anew with every change of the page, so the keyboard kept closing and opening. The box now stays, and it sits just above the keyboard.
- A call has a bar of its own under the top row, with the words **Mute** or **Unmute** and **Leave**, and the number of people in the call. The button that starts a call says **Call**, or **Join** when others are already talking.
- The microphone sign now means the call and nothing else. Bidding by voice left the top row: "Say your bid instead" stands in the bidding box, only when it is your turn and only outside a call. It listens for that one bid. The shared screen has "Listen for spoken bids".

## 1.0.23

- The opening page says why the button is off: how many more letters the table code needs, or that the game is not answering.
- The page asks for the recorded names of friends (`ui/voices/local.bin`) only where that file exists.
- People who only watch are no longer sent the players' chat.
- Visitors through the secure link are counted one by one for the limits.

## 1.0.22

Made ready for the public internet, after a security review.

- Virtual players think in separate workers, so many busy tables no longer hold up everybody else. When it is busy they think a little less.
- Only somebody shown in a call can receive its sound and pictures.
- There are limits on messages, connections and new tables, and viewers can no longer keep players out of their own table. Table codes have at least four letters or numbers. A table where nobody sits closes after ten minutes, one that never started after a day.
- The server keeps only a fingerprint of the key to a seat. It saves only what changed, and never deletes anything that is not its own table.
- New settings: `HOSTED` for a public server and `GAMES_KEEP_DAYS` for removing old games.
- The rules and the virtual players have their own file, `api/game.ts`. The two libraries are listed in `package.json`, and MongoDB's is updated to 7.10.1, because 6.12.0 has known flaws.

## 1.0.21

- Every player has a voice of their own, six men's and six women's voices in all, and no two at a table are the same. Players choose a male or female voice when they sit down, and can change it in the menu. Somebody already seated is asked once.
- Players say their own bids and cards, with their name first. Whoever wins a round worth five points or more says so.
- The table's voice is only for the table: whose bid is awaited, which team plays which bid, who won the hand, the match score and the end of the match. The rest of the commentary of 1.0.20 is gone.
- About 230 common names are recorded in every voice (`tools/names.txt`), so most players are called by name without recording anything. The browser's own voice says a name that is not in the list, a man's or a woman's to match.

## 1.0.20

- The voices announce every card and bid of every player, people included, with the name first. Before, cards were announced only for the virtual players, and a bid that a person had spoken aloud was not repeated. A player's own moves stay silent on their own phone or laptop.
- The shared screen comments on the whole game: who deals, every bid, double and pass, who plays which bid, every card, a trump on another suit, who takes each round and for how many points, how much the bidders still need when it gets close, the result and the match score.
- With a shared screen the game keeps pace with the commentary, so nothing is left out. On a player's own device the voices speak a little faster until they have caught up.
- After a reload the shared screen turns its voices on by itself where the browser allows it, and otherwise asks for one tap.

## 1.0.19

- A match is won with 12 points or more. Before, it was won with more than 6. A match being played keeps its score and goes on to 12.
- The virtual players weigh their bids by the chance of reaching 12 first. Near the middle of a match they bid as before.

## 1.0.18

- When it is a player's turn to bid or to play a card, the edge of their own screen glows gold until they have done it. The name of the browser tab starts with "Your turn!" too.

## 1.0.17

- The game says the player's name before each bid, pass, double and card, in that player's own voice, such as "Kathir, plus one diamonds". The names of the virtual players are recorded with their Tamil sounds. Names of people can be recorded too (`tools/make-voices.py`); other names are said by the browser's own voice.
- A player can choose a card before their turn by tapping it. It is marked "Next" and played by itself when the turn comes. Tapping it again takes it back, and tapping another card changes it. If the card may not be played, because the player must follow another suit, nothing is played and the player picks again.

## 1.0.16

- The table glows gold while the bid is doubled, through the play as well. A higher bid takes the glow away together with the double.
- During the bidding every player's picture shows all bids that player made, passes and doubles too: earlier ones small, the latest one large. They go away when the first card can be played.

## 1.0.15

- A hand ends at once when the bidding team has enough points for its bid, or when the other team has so many that the bid can no longer be made. Before, all eight rounds were played. The points for the match are the same.

## 1.0.14

- The virtual players have Tamil names: Ammu is now Valli, Biju is Murugan, Chacko is Perumal, Devi is Selvi, Eldho is Kathir and Faizal is Anbu. Faces, voices and play are the same. Tables that are already open change too; hands saved earlier keep the old names.

## 1.0.13

- Players can put their own cards in any order: drag a card along the hand, on anybody's turn. The order stays until the hand is over, also after reloading the page. Tapping a card, or dragging it onto the table, still plays it.
- A tap on a card right after a swipe is no longer missed on a phone.
- "Deal this hand again", pressed just as a round ends, no longer stops the page from showing the new cards.

## 1.0.12

- A double no longer ends the bidding. The next player gets a turn, as after any bid. A higher bid takes the double away, and it can be doubled in turn. When the other five players pass, the doubled bid stands and the play starts. A bid can't be doubled twice.
- The menu has "Deal this hand again": everyone gets new cards from the same dealer, the hand does not count, and the match score goes back to what it was before it.

## 1.0.11

- Players bid by the match score. A bid or a double is worth what it does to the chance of winning the match, so near the end a team that is far behind bids more boldly, and a team that can win the match with 40 goes for it. With both teams 3 points or less apart they bid as before.
- Against 1.0.10 it is about level: 50.2% of 303 full matches.

## 1.0.10

- New house scoring. A bid that is made wins 1 point for 28 to 39, 2 for 40 to 55 and 4 for 56. A bid that fails gives the other team 2, 3 or 5. A double adds 1 point either way. Points still cancel the other team's points first, and more than 6 still wins the match.
- A hand that was already dealt when the game was updated ends by the old points. Finished hands keep their points.
- Players weigh bids and doubles by the new points, so they bid more carefully. They still show a Jack while the bid would be 34 or less, and do that before they think of doubling.
- With the new points, the new players won 0.27 points more per pair of hands than the 1.0.9 players (error 0.11, 1,318 hands).

## 1.0.9

- Players read a jump to 40 or more as a sign of a strong hand in that suit. Before, they read it like any small bid, expected the bidders to get about 39 points and saw them get about 43.
- Players double as soon as they are 65% sure that the bid fails, at any level. Before, they waited until it looked hopeless.
- On the same cards the two together won 52.3% of 8,158 hands against 1.0.8. The better reading alone was level (49.8% of 4,054 hands).
- About half of all bids are doubled now, one in four before. About one hand in five ends at 31 or less, one in twenty before.

## 1.0.8

- Voice and video calls between the players, modelled on the 4-player chess app. The phone button starts or joins a call. Pictures show on each player's place at the table.
- Around a shared table screen, players join muted, because open microphones in one room echo.
- The menu on the computer that runs the game can turn on a free https link from Cloudflare, which phones need for the microphone and camera. A phone already at the table keeps its seat when it moves to the link.
- Virtual players, bidding and scoring are the same as in 1.0.7.

## 1.0.7

- The first bidder of a hand no longer opens at 40 or 56. They start at 28 or 29 (30 at most, with "plus 2"), so that partners can show their Jacks before the team goes high.
- 1.0.6 opened at 40 or more in about 2 of 100 hands. On 174 of those, starting low won 0.20 points more per hand (error 0.15). Over 1,566 full hands on the same cards it won 51.1% against 1.0.6, which is level within the noise.

## 1.0.6

- A Jack of a suit that only the other side has bid is not shown to join the bidding, and one that is alone in its suit is never bid there: it would tell them where the Jack is, so they could pull it.
- If that suit becomes trumps, a defender who holds the Jack alone leads it as soon as they have the lead, while the other Jack is still out.

## 1.0.5

- Players show a Jack instead of passing while the bid would be 34 or less: on their first turn, and later when the other side holds the bid. The Jack needs another card of its suit, or a suit that was already bid. They pass only when that looks far better on the hand they have.
- The first bidder opens in a suit where they hold the Jack, if they have one.
- "Plus 2" is two Jacks of the suit. Jack and 9 is "plus 1" until a partner has shown the other Jack, and "plus 2" after that. The button and the way players read bids follow this.
- Handover: whoever leads plays their own Jacks of the side suits first, then leads a card of a suit in which a partner has shown a Jack, so that the partner takes over. They keep one card of that suit for it.
- On the same cards against 1.0.4: the handover alone won 50.7% of 1,630 hands. With the new bidding as well, 49.1% of 2,576 hands: showing every Jack tells the other side too, and costs a little.

## 1.0.4

- House plan: the side that won the bid pulls the other side's trumps first. Whoever of them makes the first lead of the hand leads a trump, even without its Jack. After that they lead trumps while they hold one that nothing can beat, or a partner has shown a Jack that is still to come, until the other side has none left.
- On the same cards against 1.0.3 it won 49.2% of 1,524 hands, which is level within the noise.
- Every game has a six-digit number, shown on the screen with the hand. `http://localhost:5656/game/NUMBER` gives its cards, bids and rounds, on the computer that runs the game only.
- MongoDB keeps one document per game, in `games`, with every hand inside. Hands saved before are copied in, and the old `hands` collection stays as it was.
- The table code is shown in full.

## 1.0.3

- New house rule: the first bidder cannot pass. They open with 28 in the suit of their highest card (J, 9, A, 10, K, Q), or higher in any suit. It applies to people and virtual players, so a hand can no longer be passed out.
- Virtual players know that an opening 28 says nothing about strength, only where the highest card is.

## 1.0.2

- When a partner is winning the round, virtual players give a 9, Ace or 10 and keep their Jacks and high trumps for later rounds.
- They stop leading trumps when they hold only one or two.
- They play for more points as well as for the bid, and look further ahead along the likely lines of play.
- An open table now waits a week for its players instead of six hours.
- Against 1.0.1 on the same cards: about 52% of 4,094 hands won. A small gain, close to what luck could give.

## 1.0.1

- Virtual players trust a bid less when they hold only one to three cards of the suit, and trust No trump less.
- They never name a suit they have no card of.
- They are slower to jump to 40 before their partners have heard from them.
- The version is saved with every hand.
- Against 1.0.0 on the same cards: 53.0% of 2,272 hands won.

## 1.0.0

- First numbered version: strict "+1", "+1 only" and "+2" calls, showing the Jack or 9 of a partner's suit, and every virtual player thinking alone.
