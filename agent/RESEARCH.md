# Research notes

Findings the agent gathers before building. Each entry: date, question, what was found, sources, and what it means for the game.
The large earlier research on core loops, fair monetization, UI tricks and mistakes that kill games is summarised in `.claude/skills/game-design-playbook/SKILL.md`. Don't repeat it here; add new findings only.

---

## 2026-11-29: Bond moments (P-001): relationship-gated character scenes

**Question.** How do Persona, Fire Emblem, Hades, Stardew Valley, otome games and Choices-style apps gate, escalate, signal and reward character scenes at relationship tiers? How should this game do it for ally (A), rival (R) and mentor (M)?

**Method caveat.** I could only read web-search summaries (fan guides, wikis, one critical essay, forum posts), not full pages, and found no developer talks or postmortems. Findings are marked fan-guide or interpretation accordingly. Nothing about Choices-style apps was found; treat that part as an open gap.

**Findings**
1. Persona: ranks are capped at 10 (P4G allowed 11 for party members). Ranking up needs repeated hangouts, and a single meeting may not do it. Some Persona 5 confidants are gated by other stats. Higher ranks give gameplay perks (more XP for matching Personas, a special Persona at max). Romance is reserved for the last ranks. Persona 5 removed the older penalty where a link could break from neglect. Source: [MegaTen wiki](https://megatenwiki.com/wiki/Confidant), [Digital Trends](https://www.digitaltrends.com/gaming/persona-5-romance-confidants-guide-tips/), [SegmentNext](https://segmentnext.com/persona-5/mechanics/confidants). Rank-by-rank scene content was NOT in the summaries.
2. Persona 5 Royal rival-ish link (Akechi): the original auto-ranked it with the story; Royal made it a chosen hangout, with a deadline, a rank-8 choice ("I accept" or lose his ultimate Persona), and more backstory plus "discussions about the nature of justice". Fan-voted favourite confidant. Source: [Inverse](https://www.inverse.com/gaming/persona-5-royal-akechi-confidant-guide), [RPG Site](https://www.rpgsite.net/feature/9601-persona-5-royal-goro-akechi-justice-confidant-choices-unlock-guide), [GameSkinny](https://www.gameskinny.com/tips/persona-5-royal-confidant-guide-akechi/). Note the rival gets a values debate and a decision, not just gifts.
3. Fire Emblem: supports come in three levels C, B, A, with an optional S (romance) or A+ in some games. Fates caps non-romantic pairs at A. Engage reserves S for one pairing with the protagonist, so the final tier is scarce by design. Rank gating is by time spent paired up. Source: [Fire Emblem Wiki](https://fireemblemwiki.org/wiki/support), [Siliconera](https://www.siliconera.com/getting-invested-fire-emblem-fates-supports-relationships/), [GamerGuides](https://www.gamerguides.com/fire-emblem-awakening/intro-and-gameplay/gameplay/support-relationships). Rival-specific support design was not found.
4. Hades: a scarce gift (Nectar) found mid-run is the only way to advance a relationship. The first gift unlocks a Keepsake, a passive item that mechanically reflects the giver (for example Achilles' death-defying save). Hades 2 limits gifts to one per character per hub visit so it cannot be sped through. One critical essay argues the keepsake makes "the relationship and the reward the same thing" (interpretation, not an official Supergiant statement). Source: [Mechanics of Magic essay](https://mechanicsofmagic.com/2026/05/11/critical-play-hades-2/), [Prima Games](https://primagames.com/tips/hades-keepsake-list), [Destructoid](https://destructoid.com/?p=518452).
5. Stardew Valley: 10 hearts per villager, raised mainly by talking daily and giving gifts. Heart events are cutscenes that fire at heart thresholds, and each one has a world condition (a place and a time of day, for example entering a location while the character is there). Romance candidates stop at 8 hearts until a bouquet is given, a deliberate "commitment" gate. Friendship decays if neglected. Some events need two characters at once. Source: [Stardew Valley Wiki](https://stardewvalleywiki.com/Friendship), [GameRant](https://gamerant.com/stardew-valley-friendship-point-system-guide/), [CBR](https://www.cbr.com/stardew-valley-shane-heart-event/). Exact per-tier content was not in the summaries.
6. Otome / visual novels: affection gates routes and endings. Forum and review posts (anecdotal) complain about rushed romance pacing and underwhelming "big reveals" that rehash earlier plot. A Choice of Games forum post argues relationship level should change with what the player does, not with accumulated points. Source: [itch.io dev post](https://itch.io/post/387005), [Blerdy Otome review](https://blerdyotome.com/2025/09/15/illusion-of-itehari-otome-review), [Choice of Games forum](https://forum.choiceofgames.com/t/romantic-options-plotlines-and-dialogue-choices/108439).

**Patterns that hold across the sources (my synthesis, not a quote)**
- Tiers: 3 meaningful tiers is the common core (FE C/B/A; Persona and Stardew have 10 steps but scenes cluster at a few). Our 3/6/9 fits.
- Each tier unlocks something different in kind (a scene, then a perk or choice), not just a bigger number.
- Pacing is gated by player action plus time (Persona needs repeat visits, Hades caps gifts per visit), so it cannot be rushed; but Persona 5 removed punishment for neglect.
- Final tier is scarce or a real decision (Engage S rank, Royal rank-8 choice, Stardew bouquet).
- The reward is tied to the character (Hades keepsake), not a generic currency.
- Earned versus grindy: scenes fire on context (Stardew place and time), reveals add new information instead of repeating (otome complaint), and there is a visible link between what the player chose and the scene.

**What it means for this game (details in the Lead's brief)**
- Fits the data: bond is per cast member, clamped -5..10; engine currently gives A +1 on a bond choice, and R or M +1 only 50% of the time on power or resolve choices, so R and M reach tier 3, 6 and 9 far slower than A (roughly 2x and slower). Rival and mentor bond gain must be raised or tied to scenes featuring them, or their tiers will almost never fire.
- Build as an interlude that does not advance sceneInEp, so five-part chains (about two of three episodes) are not broken. This is an engineer decision to verify against `project()` and `commitScene()` (lesson L05: commit only after the scene arrives).
- Store a per-character `tierSeen` in the save and sanitise it (L06, L07).
- Claude mode: the engine decides the trigger and passes a directive plus the tier theme into the prompt; do not let Claude decide when a tier is crossed.


---

## 2026-11-30: Season endings and an endings shelf (P-003)

**Question.** How do story games handle several endings and collecting them (VN good/normal/bad, Undertale routes, NieR lettered endings, Mass Effect 3 criticism)? How many, how to make them feel earned, show why, whether to hint at locked ones, and how to make "bad" endings safe for teens?

**Method caveat.** 4 web searches, read as search summaries only (no full pages, no developer talks or postmortems). Mostly critics, wikis and forums; marked as such. No numbers below are measured data.

**Findings**
1. Mass Effect 3 (Wikipedia entry, Kotaku, PC Gamer, Escapist; critics): the most common complaint was that endings did not reflect earlier choices and players felt everyone got the same ending. The Extended Cut added epilogue slides and a fourth option but critics said it did not fix the cause. Developer views are secondhand.
2. NieR: Automata (Square Enix news, GamesRadar, Sportskeeda; critics): 5 real endings A to E, plus about 21 joke/fail endings. Later endings reframe the story and E needs C and D first. Yoko Taro is quoted saying the publisher asked for more content, so intent claims are interpretation.
3. Undertale (wiki, TV Tropes, a GDC 2022 poster; fan sources): 3 routes (Neutral, True Pacifist, Genocide) set by what the player did, with graded Neutral variants. Outcome is tied to the theme and the player's own actions.
4. Visual novels (Digitally Downloaded, Game Developer on Bad End Theater, TV Tropes; commentary, not rules): a bad end differs from a game over by giving narrative closure. Risk: players feel effort was wasted if a bad end has no payoff. One VN has 16 bad of 26 endings, a known imbalance complaint. Gallery slots that hint at the missed choice (or a hover hint on a locked slot) help players find missed content; a game with no gallery makes completion hard to track. Romance/slice-of-life VNs often avoid bad endings to keep a light mood.

**Synthesis (mine, not quoted)**
- Count: 5 to 6 fits our two-axis data; NieR's real endings are 5, Undertale 3 plus variants. Skip joke/fail endings.
- Earned: the ending must visibly use what the player did (ME3 lesson). Show the 2 or 3 facts that decided it, in words.
- Hints: yes. Locked slots show a vague hint about what to do, never the ending's name or text.
- Bad ends for teens: bittersweet, never a fail state; the story continues, the ending gets a payoff and a "next time" line, and it counts as a collected ending.

**What it means for this game.** Endings from existing data only (stats 0-20, tierFor ally/rival/mentor 0-3). Finale is episode 6 (engine currently ends episodes at SCENES_PER_EP=5 scenes and picks from FINALES; season ending replaces the last-scene template on ep%6==0). Claude mode: engine picks the ending and passes the id plus the reason facts into buildPrompt; Claude only writes it. Shelf lives in its own localStorage key (like META/PREFS), sanitised on load (L06-L08).


---

## 2026-11-30: Daily letter without streaks (P-004)

**Question.** How do games do a gentle "come back daily" feature with no streaks, FOMO or penalties (Animal Crossing letters, Neko Atsume, Kind Words, Stardew mail, Pokemon Sleep; Duolingo as the counter-example)? What makes a character letter feel personal?

**Method caveat.** 4 web searches, read as search summaries only (no full pages, no developer talks or postmortems). Stardew mail and Pokemon Sleep streak design were NOT confirmed; the Kind Words and Neko Atsume developer intent comes from interviews and critics. Nothing below is measured data except where noted.

**Findings**
1. Neko Atsume: producer Ryo Shintani says "healing" and relaxed play were the aim; a critic notes no timers, no juicy reward, and no push notifications; the game does not punish a long absence (critic argues a returning player should not find a mess). Hit-Point stating "no streaks" as a goal was NOT found. Source: [Ludus Novus](https://ludusnovus.net/2015/07/30/the-feline-grace-of-neko-atsume), [Meta interview](https://www.meta.com/blog/neko-atsume-interview/), [SoraNews24](https://soranews24.com/2015/11/13/smartphone-smash-neko-atsume-heads-west-we-talk-to-the-localization-team-behind-it%E3%80%90interview%E3%80%91/).
2. Kind Words: designer Ziba Scott says he deliberately put no scoring or competition into the original, so players "are just free to talk to people"; recipients can send a sticker (a decorative keepsake) as thanks. Source: [Inverse interview](https://inverse.com/gaming/kind-words-2-ziba-scott-interview), [Syfy Wire](https://www.syfy.com/syfy-wire/kind-words-offers-a-positive-space-to-send-supportive-letters-to-strangers).
3. Animal Crossing letters: villagers can reply and sometimes attach a small gift. Sources disagree on whether letters change friendship in New Horizons (guides and forum posts, anecdotal). Source: [Nookipedia](https://nookipedia.com/wiki/Letter), [Nintendo Life](https://www.nintendolife.com/news/2018/08/random_heres_how_animal_crossing_characters_read_your_lovingly-crafted_mail). The reply-plus-small-gift pattern is a keepsake, not a stat.
4. Duolingo as counter-example: an ACM IDC 2026 paper (Kuo, Zhao, Scott; interviews with parent-child pairs) frames retention gamification as "exit dark patterns" that raise the emotional cost of stopping. A UW paper argues teens have less inhibitory control and are more vulnerable to manipulative engagement design. Parent guides (commercial, anecdotal) describe kids doing the easiest lesson just to save a streak. A Mobbin blog (vendor, method not visible) says a lower daily bar kept more 7-day streaks; unverified. No rigorous study of streak anxiety in children was found. Source: [Deceptive Patterns](https://deceptive.design/articles/the-evil-bird-and-the-right-to-disconnect-children-s-vulnerability-to-exit-dark-patterns-in-gamified-educational-apps), [arXiv 2411.12083](https://arxiv.org/html/2411.12083), [ScreenWise](https://screenwiseapp.com/guides/duolingo-streaks-and-anxiety-in-kids), [Mobbin](https://mobbin.com/blog/streaks-are-about-losing-a-study-of-859-streak-designs).
5. Pokemon Sleep: official site says rewards depend on sleep quality, not when you sleep, and a developer said they did not design around rewarding specific schedules; a review says seasonal events still give reason to keep a streak, so it is not clearly streak-free. Source: [Pokemon corporate](https://corporate.pokemon.co.jp/en/topics/detail/t-9/), [games.gg](https://games.gg/pokemon-sleep/).

**Synthesis (mine, not quoted)**
- Gentle return = the thing waits for you, nothing expires, nothing counts days, no notification nagging (Neko Atsume). Warm and lightly rewarded by a keepsake, not currency (Kind Words sticker, AC gift).
- Avoid what the Duolingo critiques point at: counters of consecutive days, loss language ("you missed"), cost of stopping.
- Personal letters: the personal feel comes from specifics (a recent event, the player's name, the relationship stage), which is Stardew/Persona-style tier gating from the P-001 entry; I have no source measuring this.

**What it means for this game**
- One letter per calendar day (local date), from the highest-bond cast member (tie: ally). Show as a small unopened-letter card on the title/continue screen and in the Menu; no badge counter, no notification, no timer.
- Missed days: no backlog. Today's letter replaces any older unread one; never say "you missed". Optionally the letter may say it is glad to hear from you, never count days.
- Reply: one tap among 2 or 3 warm replies, cosmetic only, no wrong answer; reply text may be saved to the memory log.
- Reward: none to stats or bonds (avoids grinding and daily-farming). A keepsake (a small collectible line or card in the memory log) at most once per bond tier, not per day. Never a currency.
- References: closest ally's name and tier (3/6/9 vocabulary), last episode title, one memory-log line, the player's hero name. All via the engine's slots; in Claude mode the engine passes the facts and Claude only writes. Sanitise saved letter state (L06-L08), fence any player-supplied text.
- Date logic: store only last-read date string; validate on load; clock tampering or timezone change must not break the game (worst case: one extra letter).

---

## 2026-11-30: Arc chains (P-005): 12 world chains + 6 general chains

**Question.** What makes a strong 5-part single-episode anime arc, and which signature tropes fit each of our 12 worlds?

**Method caveat.** One web search, summaries only (Wikipedia, blogs, TV Tropes, a writing-magazine essay). No developer talks. Trope list below is genre knowledge, not sourced.

**Findings**
1. Kishotenketsu has four stages: introduction, development, twist, conclusion. Tension comes from contrast between sections, not a built-in conflict. The twist is held back to the third stage and can change the story's genre. Source: [Wikipedia](https://en.wikipedia.org/wiki/Kish%C5%8Dtenketsu), [No Film School](https://nofilmschool.com/what-is-kishotenketsu).
2. Three-act is driven by a conflict set up, turned and resolved. One blog says anime episodes can follow set-up, build-up, release. Source: [Story structure](https://en.wikipedia.org/wiki/Story_structure).
3. Not found: sourced evidence on cold opens or end-of-episode hooks. Treat as convention, not finding.

**Synthesis (mine)**
- 5 parts = ki (calm hook or cold open) / sho (build) / ten (twist at part 3, changes what the goal means) / ketsu (climax, part 4) / coda (resolve plus hook, part 5).
- Part 3 twist should recontextualise parts 1-2, not add a random enemy.

**What it means for this game.** One signature chain per world (below), plus 6 general chains. See Lead's brief for beats.
- World chains: neon "Last Job" heist-run; academy "Culture Festival Duel"; wardens "First Hunt"; sky "Wind Map" treasure race; isekai "Guild Rank-Up"; mecha "First Sortie"; train "Last Stop"; kitchen "Final Course" (shokugeki); ninja "Night Infiltration"; idol "Live Concert"; bloom "Transformation"; space "First Contact".
- General ideas: The Transfer Student, The Time Loop, The Body Swap Day, The Secret Club, The Lost Signal, The Last Day.

---

## 2026-11-30: Lasting choices (P-006): callbacks to stored climax choices

**Question.** How do Telltale, Mass Effect, Life is Strange, Undertale and 80 Days make choices feel like they last? How soon should a callback land, how explicit should it be, should the game announce that a choice will matter, and is a consequence log useful? Plan under test: store the climax choice of each 5-part storyline; 1-3 episodes later play a 2-line callback at scene start with a small "Your choice in <storyline> mattered" note; Menu gets a "Choices that mattered" list. Audience: kids and teens.

**Method caveat.** Three web searches, search summaries only (no full pages, no developer talks or postmortems read). Life is Strange was NOT covered by any result (one hit was Until Dawn). 80 Days was covered only thinly. Items marked (mine) are interpretation or genre knowledge, not sourced.

**Findings**
1. Telltale: commentary says the "will remember that" prompts often fail to pay off and earlier decisions are sometimes ignored later; critics call the choices "for the moment" with no real effect on story trajectory. Defenders say the effect on the player was real even if the branch was an illusion. Production cost of true branching grows exponentially, which is why the model stays linear. Source: [Game Informer](https://www.gameinformer.com/b/features/archive/2015/02/03/why-your-choices-dont-matter-in-telltale-games.aspx), [PC Gamer](https://pcgamer.com/im-over-the-fact-that-choices-dont-really-matter-in-telltale-games), [GamesBeat](https://gamesbeat.com/the-illusion-of-player-choice-in-the-walking-dead/), [Eludamos](https://septentrio.uit.no/index.php/eludamos/article/view/vol9no1-2). No Telltale developer source found.
2. Mass Effect: save import carries choices across games (Rachni Queen, who died on the ME2 suicide mission) and these change later missions and end conditions. One source notes a game that imports choices should let players set them by hand when no save exists. Source: [Gameranx](https://gameranx.com/updates/id/5429/article/mass-effect-3-the-choices-that-carry-over/), [Stum](https://www.stum.de/?p=1119) (title: "Be careful with choices that carry over multiple games"; its argument was not visible).
3. Undertale: consequences come from what you did inside one playthrough (spare or kill): enemies become friends or vanish, pacifist route unlocks scenes and an ending, genocide changes music and town behaviour. Source: [TheGamer](https://www.thegamer.com/video-games-choices-matter/) (summary level).
4. 80 Days / inkle: Jon Ingold's stated view is that choices matter because players allow them to, even when code or plot converges. Players repeatedly asked "do my choices really matter?". Designers quoted favour deferred consequences, and one devlog notes distant consequences discourage reloading. Source: [IF50 on 80 Days](https://if50.substack.com/p/2014-80-days), [inkle](https://www.inklestudios.com/2012/10/12/just-being-there.html), [itch devlog](https://bleese.itch.io/ashes-of-the-net/devlog/678280/ashes-of-the-net-designs-pt2-making-choices-matter). Secondhand summaries only.
5. Not found: Life is Strange (rewind, end-of-chapter choice stats), any data on consequence logs, any evidence on announcing consequences vs staying silent.

**Synthesis (mine)**
- Timing: playthrough episodes are short, so a callback must land before the player forgets (the playbook already says forgotten choices break trust). Aim for the NEXT episode as the default (1 episode), and at most 3; a second, smaller echo later is better than one distant one.
- Explicitness: a callback is real when it changes something concrete the player can see: who is in the scene, what a character says or offers, an option that is unlocked or missing. A line of acknowledgement alone is the "cosmetic" pattern critics describe. Name the specific thing the player did, not a generic "you chose well".
- Announcing: "X will remember that" created an expectation that was then broken. Announce only what the engine will actually pay off; promise is cheaper than delivery. Prefer announcing AFTER the callback fires ("Your choice in <storyline> mattered") over before the choice. Never announce a choice that has no stored callback.
- Log: a short list of choices that DID pay off is cheap and lets the player check the game remembered, which is the trust the playbook wants. Only list fired callbacks, not every stored choice, so it never lists a lie. No source supports it either way.
- Mass Effect lesson: carrying state far costs content; with AI/engine-written episodes a fallback is needed when the stored choice is missing or the world does not fit.

**What it means for this game.** The plan is sound. Changes: default delay 1 episode (max 3); callback must alter content (a character, line, or option), not only add a note; show the "mattered" note only when a callback actually fired; the Menu list shows fired callbacks only; any announcement before a choice is limited to storylines that have a coded payoff; kid-safe wording, no guilt framing for "bad" outcomes; stored choices are untrusted on load (lessons L06-L08).


---

## 2026-11-30: Battle "Clash!" timing mini-game (P-007)

**Question.** How do good games add a short timing mini-game to story fights without frustrating players (QTE criticism, Paper Mario action commands, Undertale attack bar, results grades, accessibility and assist options, phone tap targets and reaction time)? Plan under test: 3-round "Clash!" before battle choices, a moving marker you tap in a glowing zone, zone widens with stats, grade S/A/B/C with no fail state, S gives +1 to the next choice's stat, skippable, Menu toggle to turn off.

**Method caveat.** Two web searches, search summaries only (no full pages, no developer talks or postmortems). Persona/Fire Emblem grade systems were NOT searched (budget), and no source on reaction-time numbers was found. All numeric values in the synthesis are my proposals to be tuned in playtest, not sourced data.

**Findings**
1. QTE criticism (opinion pieces; Game Developer, CGMagazine, Wccftech, Kotaku, PC Gamer, Game Informer): complaints are prompts that clash with normal controls (feel arbitrary), QTEs used to mask thin gameplay, and single-button mashing. Consensus across summaries: they work when sparing and tied to the moment. Source: [Wccftech](https://wccftech.com/quick-time-event-wrong/), [CGMagazine](https://www.cgmagonline.com/articles/features/bad-quick-time-events/), [Game Developer](https://gamedeveloper.com/design/fixing-qte), [Game Informer](https://www.gameinformer.com/b/news/archive/2012/10/16/why-quick-time-events-work.aspx). Specific design numbers were not in the summaries.
2. Paper Mario action commands (wiki, Nintendo, GamesRadar; summary level): timed inputs boost damage or reduce incoming damage. Difficulty aids exist as in-game items: a badge that widens the input window, another that makes commands easier at the cost of star power gain, and Thousand-Year Door's Timing Tutor shows a prompt when the input is due. A speedrun report says the remake's windows differ from the original (a 7-frame window being "more generous" than an 8-frame one, per one comparison; I did not verify frame numbers). Source: [Mario Wiki](https://www.mariowiki.com/Action_Commands), [GamesRadar](https://gamesradar.com/games/super-mario/its-not-just-you-speedrunners-confirm-an-essential-paper-mario-the-thousand-year-door-move-is-way-harder-in-the-rpg-remake), [Nintendo](https://www.nintendo.com/en-ca/whatsnew/pack-a-papery-punch-with-these-tips/).
3. Undertale attack bar (wiki): a bar slides across a meter, confirm at the centre does most damage; pressing nothing means no attack. Deltarune uses a cursor and shows "MISS" for no input. The miss is a lower payoff, not a game over. Source: [Undertale Wiki](https://undertale.fandom.com/wiki/Encounter), [Deltarune Wiki](https://deltarune.fandom.com/wiki/Encounter).
4. Celeste assist mode (Game Accessibility Guidelines, Vice, Tampere PlayLab): optional assists for game speed, infinite stamina, air dashes, invincibility; developers reported an overwhelmingly positive response. Celeste has no QTEs, so it supports "make it optional and framed without shame", not a specific auto-succeed design. Source: [Game Accessibility Guidelines](https://gameaccessibilityguidelines.com/celeste-assist-mode), [Vice](https://www.vice.com/en/article/celeste-assist-mode-change-and-accessibility), [Tampere PlayLab](https://blogs.tuni.fi/playlab/features/too-steep-a-hill-to-die-on-celeste-assist-mode-and-accessibility/).
5. Tap targets: WCAG 2.2 enhanced target size 44x44 CSS px; Apple 44pt; Android 48dp; Shopify advises 48px. Source: [W3C WCAG 2.2](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced), [Shopify](https://shopify.dev/docs/storefronts/themes/best-practices/performance/increase-tap-target-size).
6. Not found: reaction-time thresholds for tap games, results-grade design (Persona, Fire Emblem), kid-specific timing data.

**Synthesis (mine, numbers are proposals to tune)**
- Tap target: the whole Clash panel is the tap target (full-width, at least 56px tall), not the small zone. Never require precision on the control itself.
- Marker: one pass left to right in 1.4 to 1.8 s per round (about 220 to 300 px/s on a 360px-wide track), ease-free constant speed, so it is predictable. Faster than about 1.2 s per pass risks frustration on touch latency (my judgement, unsourced).
- Zone: base 24% of track width at stat 0, +1.5% per stat point, capped at 50%; a smaller inner "perfect" band of one third the zone. On a 300px track the base zone is about 72px, above the 44px floor. Make the zone glow plus a text cue, not colour alone.
- Grade: points per round (perfect 2, zone 1, outside 0), total 0-6: S 6, A 4-5, B 2-3, C 0-1. A miss or no tap means 0 points for that round only, never fail or damage; story continues for every grade (Undertale and Paper Mario treat a miss as less payoff).
- Bonus: S gives +1 to the next choice's stat only; A/B/C give no penalty. Keep the bonus small so skipping is not punished heavily.
- Frequency: not every battle scene. Cap at one Clash per episode, only on battle scenes, and never in two consecutive episodes (sparing use is the QTE consensus). Pre-run a 1-round tutorial with a visible "Tutor" hint (as the Timing Tutor does).
- Skip: Skip button always visible; skipping and the Menu toggle both give a "B" equivalent with no bonus (never S, never worse than the base), with neutral wording ("Skipped"), not shame. Optionally a "Easy" setting that widens the zone (Paper Mario window badge, Celeste assists).
- Accessibility: also honour prefers-reduced-motion by switching to the auto "B" or a slow-moving marker; keyboard Space/Enter works as the tap.

**What it means for this game.** Zone width derives from the existing stat data (0-20). Claude mode: the engine owns the Clash and grade; the grade, if anything, is passed to buildPrompt as a fact, and Claude does not decide success. Store the Clash toggle in PREFS and sanitise it on load (L06-L08). Risks: frustration on slow phones (touch latency, frame drops, tab throttling; measure with performance.now() not setInterval), pay-to-win-like feel if the bonus is large, interrupting the story flow if too frequent, a seizure/flash risk from the glow (no flashing above 3 Hz), and no fail state/violence framing for kids.

## 2026-12-02: Dialogue tones (P-010): calm / fired up / joking, with no new choice content

**Question.** How do games use dialogue tone (Mass Effect, Dragon Age 2 and Inquisition, Fallout 4, Disco Elysium, Telltale, Persona, Undertale), and how can this game add personal tone choices without more taps, new choice text or clutter on 320px phones?

**Method caveat.** Four web searches, search summaries only (no full pages, no developer talks). Mostly fan wikis and press, so numbers are community-sourced. The Telltale search returned nothing usable. Disco Elysium and Persona results were thin. Every number in the synthesis is my proposal, not sourced data.

**Findings**
1. Dragon Age 2: wheel icons signal tone (olive branch = peaceful, hammer = aggressive). The hero has three personalities (diplomatic, humorous, aggressive) driven by which tone you favour; picks "stack", the stack is reduced at the start of each Act, and the hero's voice in unplayer-controlled moments follows the dominant personality. Inquisition keeps the layout (polite top, humorous/neutral middle, blunt bottom). Exact thresholds are not in an official source. [Dragon Age Wiki: Hawke](https://wikipedia.com/wiki/Hawke_(Dragon_Age)), [Dragon Age Wiki: Dialogue wheel (Inquisition)](https://dragonage.fandom.com/wiki/Dialogue_wheel_(Inquisition)), [PC Gamer DA2 preview](https://www.pcgamer.com/dragon-age-2-origins-through-mass-effect-specs), [Softpedia on the DA2 wheel](https://games.softpedia.com/blog/Dragon-Age-2-Diary-The-Confusing-Dialog-Wheel-Is-a-Step-Forward-189390.shtml).
2. Mass Effect: the wheel is built around tone (upper right kind, lower right nasty); one writer calls controlling tone the wheel's best strength. A critique of morality systems says they give the illusion of choice and lock you into two paths. [TechRaptor](https://techraptor.net/content/bullet-points-mass-effects-dialogue-wheel), [Disco Elysium review, PCWorld](https://www.pcworld.com/article/398219/disco-elysium-review-in-progress-this-deep-detective-rpg-bends-itself-around-your-choices.html).
3. Fallout 4: wheel labels of 1-4 words often did not match the line the hero then said ("Kill Him" could be many lines). Todd Howard: the dialogue system "really did not resonate"; the most popular mod restores full-text options. Lesson: never hide what will be said behind an icon. [PC Gamer](https://www.pcgamer.com/games/rpg/todd-howard-says-that-fallout-4s-cinematic-dialogue-system-really-did-not-resonate-with-players-even-though-bethesda-spent-forever-working-on-it), [TechRaptor](https://techraptor.net/content/fallout-4s-dialogue-wheel-short-answers-make-no-sense).
4. Disco Elysium: skills are voices, failure is built in and not punished. Some checks that block a quest with no alternative are criticised. Lesson: tone should colour, not gate. [PC Gamer](https://www.pcgamer.com/uk/why-i-love-failing-in-disco-elysium), [PCWorld](https://www.pcworld.com/article/398219/disco-elysium-review-in-progress-this-deep-detective-rpg-bends-itself-around-your-choices.html).
5. Persona: social stats (Kindness, Charm, Guts...) gate dialogue and links, and social-link guides list the "correct" answer per character. Lesson: per-character right answers turn tone into a walkthrough puzzle; avoid. [RPG Site P5R stats](https://www.rpgsite.net/feature/13328-persona-5-royal-stats-guide-increase-knowledge-guts-proficiency-kindness-and-charm-fast), [RPG Site P4G social links](https://www.rpgsite.net/feature/9850-persona-4-golden-social-link-guide-dialogue-options-love-interests-and-full-s-link-walkthroughs).
6. Undertale: each monster has its own ACT options (compliment, flirt, pet...) and reacts in its own way, and the game tracks outcomes across the playthrough. Lesson: a tone matters most as the other character's reaction. [Undertale Wiki ACT](https://undertale.wiki/w/ACT), [Undertale Wiki Encounter](https://undertale.fandom.com/wiki/Encounter).
7. Not found: Telltale "will remember that" design material, any kid-specific study of tone icons.

**Code facts (anime-arc.html).** Choices are `{text, tag}` (`normalizeScene`, ~line 1620); `choiceButton` (~3999) draws a tag chip plus text; `showChoices` (~4016) adds special and custom form. Engine `scene(s, action, tag)` (~3270) adds one `react` beat (`REACT[tag]`, narrator) after the player's action; beats are lines like `"A|text"` with speaker codes H/A/R/M/T/X/N; `fitBeats` trims to 10 by line kind (L24). `picks` counts tags per state. Prompt FORMAT is at ~1614; the PLAYER STYLE line (~1565) already feeds pick counts to Claude. Prefetch ("Instant choices") writes each choice's scene early.

**Recommendation (mine)**
- Where tone lives: ONE 44px segmented row of three chips above the choices, "how you say it". Tone is a delivery for whatever choice (or custom text) is tapped next. No chip selected = plain delivery, so zero extra taps are required. Selection is sticky across scenes (saved), tap again to clear. Hidden when the scene has one choice or is an episode end. Choice text stays fully visible (Fallout 4 lesson) and the stat tag chip is unchanged.
- Tone names: Calm, Fierce, Joking (not "angry"; kid-friendly). Icons are distinct shapes, not colour alone: ripple/leaf, flame, grinning star. Text label always shown.
- Cheap content: engine adds a "tone" beat pair after the react beat: one hero line (H|) in that tone, one reaction line from ally, rival or mentor (the reaction is the personal part, per Undertale). Generic with slots, so it works in all 12 worlds (L27). Claude mode: prompt gets `DELIVERY: calm|fierce|joking` (enum only, from a whitelist) plus the dominant style; the JSON format does not change.
- Mechanics: flavour only. Tone never changes stats, bond deltas, special unlocks or ending choice (no tone strictly best, no gating, no per-character right answers). The only memory is a count per tone (`state.tones`), which drives: the dominant style fed to Claude, a Menu line, three optional badges, and one epilogue line on the season card.

## 2026-12-02: Promises tracker (P-011): vows to ally, rival and mentor

**Question.** How do Persona confidants, Fire Emblem supports, Mass Effect loyalty, The Witcher, Life is Strange, Telltale, Stardew Valley requests and Kindred Spirits on the Roof handle promises to characters, and what makes one feel meaningful rather than a to-do list? How do we keep or break one fairly for kids (no guilt, no punishment spiral)? Master priority #7: "Promises tracker: ties choices to bonds; great for bond moments".

**Method caveat.** Seven web searches, search summaries only (no full pages, no developer talks). Telltale "will remember that" returned nothing new (see P-006 entry). Kindred Spirits returned only a Wikipedia/Steam summary. Fire Emblem returned a general overview with no Three Houses penalty facts. Every number in the synthesis is my proposal, not sourced.

**Findings**
1. Persona 5 Royal (Akechi confidant): guides say the line that keeps a promise before the Shido palace and a later line matter; one guide says the wording matters at a later date, another calls one promise line an optional extra with no ending effect, so guides conflict. Social links also have calendar deadlines (Rank 8 by 17 Nov for the full line). Lesson: a promise lands because it is tied to a specific later moment, but deadlines plus a hidden "correct" line turn it into a walkthrough chore. Source (fan guides): [RPG Site Akechi guide](https://www.rpgsite.net/feature/9601-persona-5-royal-akechi-confidant-guide-justice-choices-unlocks), [Digital Trends](https://www.digitaltrends.com/gaming/persona-5-romance-confidants-guide-tips/).
2. Mass Effect 2 loyalty missions: optional, character-specific, the main character development for most of the crew; loyalty can be lost (and a disloyal crew member may die in the finale) but is often won back in a private conversation. Reception is very positive (Kotaku calls them the highlight). Lesson: a personal task per character works; the recoverable "lost loyalty" is the part to copy, the death penalty is not. Source: [RPG Site loyalty guide](https://www.rpgsite.net/feature/11111-mass-effect-2-loyalty-missions--consequences-how-to-gain-loyalty--resolve-conflicts), [PopMatters](https://popmatters.com/122619-the-loyalty-missions-of-mass-effect-2-part-1-2496182041.html), [GamesRadar](https://www.gamesradar.com/au/mass-effect-2-loyalty-guide).
3. Witcher: the Law of Surprise is a promise made in an early moment that pays off much later (Ciri); one summary says Blood and Wine offers it as a choice with a unique reward. Lesson: the long delay is the power, but it works because the promise is named at the time and the payoff is a person, not a number. Low-quality sources; quest flags not verified. Source: [Witcher Wiki](https://witcher.fandom.com/wiki/Law_of_Surprise), [Sportskeeda](https://www.sportskeeda.com/pop-culture/what-is-the-law-of-surprise-in-the-witcher).
4. Life is Strange: designers said there is no right or wrong path and that if players felt one, they had misstepped; commentators note choices are meant to hurt someone. Source: GDC 2017 narrative review [Samson/Jinks PDF](https://media.gdcvault.com/gdc2017/GameNarrativeReview/GDCReview_SamsonJinks_LifeIsStrange.pdf) (title seen, text not read), [EGM](https://egmnow.com/in-narrative-adventure-games-even-false-choices-have-a-real-impact/). No Chloe-promise specifics found. Lesson for kids: keep the "no right answer" stance, drop the "meant to hurt".
5. Stardew Valley Help Wanted: a short 2-day window; abandoning a request costs nothing; story quests never expire; three completed requests give a Prize Ticket. Lesson: an expiring request with no penalty reads as an offer, not a debt. Source: [Stardew Valley Wiki: Help Wanted](https://stardewvalleywiki.com/Help_Wanted), [Quests](https://stardewvalleywiki.com/Quests).
6. Fire Emblem supports: ranks C/B/A (some games S), gated by not viewing conversations and by story progress, not by penalties; dialogue choices affect support only in Three Hopes (not Three Houses, per this source). Source: [Supercheats](https://www.supercheats.com/fire-emblem-three-houses/walkthrough/what-is-the-support-system), [RPG Site](https://www.rpgsite.net/feature/8759-fire-emblem-three-houses-dialogue-choices-consequences-and-support-guide-guide-walkthrough). Lesson: this game's bond tiers already are the supports ladder; do not add a second ladder.
7. Kindred Spirits on the Roof: mostly linear; some choices unlock extra scenes viewable later, not a score. Source: [Wikipedia](https://www.wikipedia.org/wiki/Kindred_Spirits_on_the_Roof), [Steam](https://store.steampowered.com/app/402620). Lesson: a bonus scene as the reward is enough; no penalty branch.
8. Not found: any study of how kids respond to broken in-game promises; Telltale material; Fire Emblem penalty facts.

**Code facts (anime-arc.html, this branch).** Choices are `{text, tag}` with tag in power/bond/resolve (`TAGS`, line ~884); `sc.mood` exists (battle, tense, ...). Bond moments: `bondDueFor` (~1451) gives `{role,name,tier}` for A, R, M at tiers 1-3, gap `BOND_GAP`=2; they are interludes that never end or clash. Echoes: `state.echoes`, `echoRecord`/`echoDue`/`echoEligible` (~3340-3390), toast kinds queue-protected (L30, L33). Letter: `sanitizeLetter`, `Engine.letter` (~3219), 1 per local day, no Claude call, `keeps` list (role+tier+text) and `LETTER_KEEPSAKES`. Menu has `echoWrap`, `toneStyle`. `buildPrompt` (~1690) already carries CALLBACK and DELIVERY lines. `commitScene` (~3730) is the only place state changes (L05).

**Recommendation (mine)**
- Make: ONE promise button, offered only inside a bond moment at tier 2 or 3 (not tier 1: too early), only when no promise is open, and only as an extra choice (styled like a special, chip "Promise"). Text is an imperative with the character's name, like other choices. It carries one of the three tags and counts as a normal choice of that tag (stat +1), so taking it costs nothing and skipping it costs nothing.
- Keep: while open, in a TENSE or BATTLE scene (a hard moment) that has a choice with the promised tag, that choice gets a small "Promise" mark. Picking it keeps the promise at once. Window: the rest of this episode plus the next 3. Typed actions and other tags never count against it.
- Break (gentle): there is no way to break one actively. If the window ends, status is "slipped": a warm line in a later letter, no bond or stat loss, no toast, no red. It clears the one-open gate, so the next bond moment can offer a new promise. If no qualifying scene ever appeared, the same gentle ending ("never came up").
- Pay off: (1) toast "Promise kept: <name>" (queue-protected kind, like echoes); (2) +1 bond to that character (cap 10, no other stat); (3) the character's next daily letter takes one extra line about it (kept or slipped) and the letter has priority sender; (4) kept promises add a keepsake to the letter's keeps shelf; (5) Menu list. No scene-start line, so no slot collision (L28). Claude mode only gets a prompt line.
- Not copied: deadlines (Persona), loyalty loss or character death (Mass Effect), "meant to hurt" (Life is Strange), a second score ladder (Fire Emblem).

## 2026-12-02: Rewind last choice (P-012): one take-back per episode

**Question.** How do Life is Strange, Detroit, Ren'Py rollback, Into the Breach and Prince of Persia handle undo and rewind, does undo kill tension, and how should this game offer "rewind the last choice, once per episode" for kids, given that a choice here touches stats, bonds, echoes, promises, tones, the prefetch cache, badges and the save? Master priority #9.

**Method caveat.** Six web searches, search summaries only (no full pages, no talks read). Ren'Py's current docs did not come back (only old 6.x copies), so its rollback details are unverified. No source on kids and undo specifically was found. Every number in the recommendation is my proposal, not sourced.

**Findings**
1. Life is Strange: rewind came first, the founders asked for "a game with rewind mechanics". Dontnod limited the power so only short-term consequences can be undone, to keep each decision meaningful; players get unlimited decision time and can redo a choice they dislike. A review argues rewind weakens the sense that choices matter; Life is Strange 2 dropped it ("commit to her choices"). One opinion piece says the first game's last act removes rewind so the player lives with the decisions (opinion, not developer). Sources: [Shacknews](https://shacknews.com/article/117561/from-chaos-the-aspirational-storytelling-of-life-is-strange?page=4), [DBK News review](https://dbknews.com/0999/12/31/arc-oyf5o4rbcnczxaphghkksgwhjy), [GamesRadar on LiS Double Exposure / LiS2](https://gamesradar.com/games/adventure/life-is-strange-double-exposure-wont-let-you-take-a-second-stab-at-tough-decisions-but-will-tease-you-with-what-couldve-been). Lesson: limit what can be rewound, and take it away at the biggest moments.
2. Detroit: Become Human: a flowchart at chapter end (or in the pause menu) shows your choices and the branches you did not take, and you can jump back to certain points and replay. A Steam thread (unverified user report) says replaying a chapter can overwrite later progress and carry choices over inconsistently. Sources: [GamesRadar](https://www.gamesradar.com/au/detroit-has-three-times-the-branches-of-heavy-rain-and-will-let-you-go-back-at-any-time-and-replay-from-a-specific-point), [GameZone](https://gamezone.com/?p=125117), [Steam discussion](https://steamcommunity.com/app/1222140/discussions/0/3726197825949247055). Lesson: a deep multi-step jump-back is where state goes inconsistent. One step, with a whole-state snapshot, is safe.
3. Ren'Py: rollback is a built-in, and "fixed rollback" (`fix_rollback`, `config.fix_rollback_without_choice`) exists to stop a player rolling back past a point. A forum user calls read-only rollback "fixed rollback". Rollback also had bugs when parts of game state (audio) were not part of what rolls back. Sources: [Ren'Py 6.17.6 doc copy: Saving, Loading, and Rollback](https://sources.debian.org/data/main/r/renpy/6.17.6-1.1/doc/save_load_rollback.html), [Lemma Soft forum](https://lemmasoft.renai.us/forums/viewtopic.php?p=562767), [Ren'Py 8.1.1 changelog entry via pkgsrc](https://mail-index.netbsd.org/pkgsrc-changes/2023/11/23/msg287545.html). Exact semantics not verified. Lesson: roll back EVERYTHING that a choice touched, and have a "point of no return" rule.
4. Into the Breach: free Undo Move before committing; Reset Turn (undo a whole turn) allowed once per battle (Kotaku says once a round, the other sources disagree). Game Informer says the single reset "encourage[s] experimentation". An unverified itch.io post says full undo of abilities was avoided because it would need recreating objects. Sources: [Game Informer review](https://gameinformer.com/games/into_the_breach/b/pc/archive/2018/02/26/game-informer-review-into-the-breach), [GamePressure interface page](https://gamepressure.com/into-the-breach/interface-battle-map/zcaa73), [GameSpot user review](https://gamespot.com/into-the-breach/user-reviews/2200-12834712/), [Kotaku](https://kotaku.com/into-the-breach-the-kotaku-review-1823365331). Lesson: a scarce whole-turn undo beats an unlimited one, and restoring a snapshot is simpler than reversing effects.
5. Prince of Persia: Sands of Time: rewind up to about 10 seconds reverses a fatal mistake, alongside normal save points; a reviewer says it means you return to the start of the tricky bit, not the last save. (A journalist's reading, not the designer's words.) Sources: [Wikipedia](https://en.wikipedia.org/wiki/Prince_of_Persia:_The_Sands_of_Time), [Epic Games Store news](https://store.epicgames.com/news/prince-of-persia-the-sands-of-time-will-rewind-20-years-from-your-life). Lesson: rewinding the short bad moment, not the whole level, is what feels good.
6. Does undo kill tension? A 2020 Drexel study of an interactive narrative game with restricted, unrestricted and no rewind reports that rewind did not hurt engagement as designers assumed (abstract only). Critics (Game Informer 2011 feature, a Game Developer column on irreversible events) argue undo undercuts the weight of a choice; a rhetoric blog says fixing a mistake is not escaping its consequences. Unsettled. Sources: [Drexel paper](https://researchdiscovery.drexel.edu/esploro/outputs/journalArticle/From-immersion-to-metagaming-Understanding-rewind/991019168052804721), [Game Developer: Irreversible Events](https://gamedeveloper.com/design/irreversible-events), [Game Informer 2011](https://www.gameinformer.com/b/features/archive/2011/10/11/managing-your-mistakes-rethinking-failure-in-video-games.aspx). Lesson: a limited rewind is low risk to engagement; keep it scarce and keep the end of a season permanent.
7. Not found: any study of kids and undo; Ren'Py current docs; Dontnod's own words on why only short-term effects rewind.

**Code facts (anime-arc.html, this branch).**
- `runScene` (~3925) calls `project()` for a deep copy, takes a prefetched scene or generates one, then `commitScene(sc, proj, action, tag, opts)` (~3994), the only place state changes (L05).
- `commitScene` mutates `state` IN PLACE across many fields: stats, ep, sceneInEp, epStart, memory, epChain, picks, tones, echoes (record and pay), cast bonds/status/new faces (via `applyScene`, which also writes bible, memory, recent), promises (keep/make, +1 bond), interlude tier and reveals, clash and `clashEp`, lastAction, scene, beatIdx, sceneNo, sinceBond, scenesWritten. Outside `state` it also calls `award()` and `recordEnding()` (permanent, in `meta`/localStorage), `meta.chars`, `save()`, `saveMeta()`, timed stat/bond pops and toasts.
- Reversing field by field would miss something, so the plan is a whole-state snapshot, restored through `sanitizeSave`.
- The built-in engine seeds a scene from `seriesSeed` and `sceneNo` (~3792), not from the pick. After a rewind the next scene is the same but for the reaction beat, tone pair, stats and echo/promise effects.
- `prefetch` is keyed by `id: state.sceneNo`, tone and promise key; `clearPrefetch()` aborts all but the picked one, so after a pick no spare scenes exist.
- Credits OP (ep 1 or season opener, `sceneInEp===1`) and ED (season finale) are state-driven; the finale also calls `recordEnding` and `award("season")`.
- The choice area builds the tone row, choices, special, promise offer, then the custom form (`showChoices` ~4580). `choose()` guards on busy, panel, letterCard, clash, credits (~4089).

**Recommendation (mine)**
- Rewound: the last choice and the scene it produced, whole. Snapshot = `JSON.stringify(state)` taken at the top of `commitScene`, before any mutation (so failed or stopped scenes never touch it, L05). One snapshot only, in memory, with the `sceneNo` it was taken at.
- Taken only for a plain commit: not a system action (first scene), not a season finale, not a change of episode. Otherwise the snapshot is cleared (no stale one).
- Restore: `sanitizeSave(JSON.parse(snap))` (L06), then carry live values over: tone, engine, textSpeed, prefetch, letter, credits, scenesWritten, edited; set `rewindEp = ep`; clear `echoNote`/`promiseNote`/`prefetch`/timers; `save()`.
- Limit: `state.rewindEp` (episode number it was used in, saved, 0 = never). Available when `rewindEp !== ep`. Refreshes by itself at the next episode.
- Badges and `meta` are kept (never take a badge away). Anything re-earnable is a no-op.
- UI: ONE quiet 44px button at the bottom of the choice area ("Take back my last choice"), inline two-step confirm so a fast tap does not waste the use; a Menu status line only. Hidden when no snapshot; disabled with a reason once used. No sound-alike or timer pressure.
- Claude mode: re-request on the next pick, restart the normal prefetch. No cached scene is kept (the other choices' scenes were already aborted at pick time).

## 2026-12-02: Content settings (P-013): "Story intensity", Gentle / Standard

**Question.** How do games and apps offer intensity or content settings, and how should this teen-safe game offer a gentler option for younger players (master priority #10, effort S)?

**Method caveat.** Nine web searches, search summaries only (no full pages, no talks read). Not found: any Last of Us Part II violence or gore toggle (its accessibility list is controls, vision, hearing and combat-difficulty only, per the search summary), PEGI definitions, any study of content settings for kids.

**Findings**
1. Last of Us Part II: 60+ accessibility settings and three presets; the summaries show no content or violence filter, so it is no model for a gore toggle. Source: https://blog.playstation.com/2020/06/09/the-last-of-us-part-ii-accessibility-features-detailed
2. Celeste Assist Mode and Hades God Mode: options are framed as "modify the rules to fit your needs", not "easy mode". Celeste's earlier wording ("intended" play) was criticised as othering, and the text went through many revisions. Maddy Thorson said difficulty tiers would need every level redesigned and retested, so granular options were cheaper. A designer argues assist options must not be hidden. Lesson: neutral name, not hidden, not shaming. Sources: https://www.vice.com/en/article/d3w887/celeste-difficulty-assist-mode ; https://inverse.com/gaming/hades-god-mode-interview
3. Pokémon: creatures faint instead of dying and nothing bleeds; a fan wiki says this is to keep the E rating (secondary, not an official statement). Mainline games are E with "mild cartoon violence"; Legends Z-A is E10+ with "fantasy violence". Lesson: tone is a design floor, set by wording and presentation. Source: https://www.gameslearningsociety.org/wiki/why-do-pokemon-not-bleed/ ; https://gamesradar.com/games/pokemon/pokemon-legends-z-a-is-breaking-years-of-tradition-to-get-10-age-rating-and-i-think-i-might-know-why
4. ESRB: E allows "minimal cartoon, fantasy or mild violence"; E10+ allows "more" of it. Fantasy violence = actions "easily distinguishable from real life". "Mild" = low frequency, intensity or severity. Source: https://www.esrb.org/ratings-guide/ (summary via search)
5. Common Sense Media: 8-9 flag first-person shooting and blood; 10-12 can feel "empathic fear" for a character, more so when content seems realistic; ratings ask "fantasy or realistic?" and "do characters get separated in scary or upsetting ways?"; caution with intense content before bedtime. No full under-13 games standard in the results. Source: https://www.commonsensemedia.org/about-us/our-mission/about-our-ratings/10-12
6. Content-warning research: mixed. Six experiments found little effect on distress; some studies found "forbidden fruit" and more anticipatory anxiety; a 2024 ACM piece says warnings show no predictable clinical effect and game-specific guidance is scarce, but frames them as a consent tool. Lesson: offer a setting before play, do not scatter scene warnings. Sources: https://games.acm.org/youve-not-been-warned ; https://www.psychologicalscience.org/news/releases/trigger-warnings-distress.html
7. AI Dungeon: three account-wide AI Safety Settings (Safe, Moderate, Mature); the old "Safe Mode" was dropped because players still hit uncomfortable content; Mature needs an 18+ confirmation and does not limit the AI. Source: https://help.aidungeon.com/faq/what-are-the-ai-safety-settings . Character.AI: from late 2024 under-18s get a narrower model that dials down violence and romance; in Oct 2025 it announced ending open-ended chat for under-18s. Not verified as current at 2026-12-02. Source: https://techcrunch.com/2025/10/29/character-ai-is-killing-the-chatbot-experience-for-minors/. Lesson: a prompt-level filter is a promise the AI can break; never call it "safe".
8. Netflix: Kids profile and maturity limits plus a separate PIN lock; critics call the kids profile a soft control (a kid can switch profile). Source: https://www.netflix.com/tudum/articles/guide-to-netflix-parental-controls . Lesson: a PIN here would be equally soft (localStorage) and is not worth building.
9. Flash and shake: Game Accessibility Guidelines say avoid flashing over 3 per second covering 25%+ of the screen; name settings by what they do ("screen flash effects"), never "epilepsy safe"; if flashing stays, offer a way to turn it off. Xbox guideline 118 prefers removing risky content over warnings. Sources: https://gameaccessibilityguidelines.com/avoid-flickering-images-and-repetitive-patterns/ ; https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/118

**Code facts (anime-arc.html, this branch).**
- Prompt: `buildPrompt` (~1964) has `TONE: ${v.line}. Keep everything suitable for teens.` and the Dark vibe says "no graphic gore". The prompt says "dead characters stay dead" and `STATUSES` includes "dead", so Claude may kill a character. `applyScene` (~2093) writes `statusChanges` unchecked. Only one call site (~3963). No output filter exists anywhere.
- Prefs (`prefs`, ~4331, localStorage, device-level, never in a save or export): sfx, music, clash, credits, emote. Each has a Menu `.toggle` and a pref helper.
- Setup screen has World, Protagonist, Story vibe chips, Look, Power. Vibe is saved in the story state.
- Moods: calm, tense, battle, romantic, mystery, sad, comedic. `impact(mood)` (~4648): battle = thump + whoosh sfx, 320 ms app shake and 240 ms white flash at .6; sad = 600 ms black flash. Reduced motion skips shake and flash but keeps sfx. Battle scene tint in `TINT` (~5545).
- Built-in engine text is already mild. A scan of the engine block found about 55 lines with words such as poison, hostage, "dies", burned, grave, wounded, and none with gore or weapons used on people. About 6 generic event cards carry the most peril: Poison, Hostage, Ultimatum ("the people you care about pay"), Countdown to dawn ("Or {L} burns"), Captured, Dead weight. A few world chains use poison or a burning festival.
- `eventCard` and the scene builder choose `pickR(r, EVENTS)` from a seeded rng, so filtering the pool is deterministic per series and scene number. Chains are picked per episode and stored in `epChain`, so skipping them is stateful and out of scope.
- Clash: once per episode in the first battle scene, toggle `prefs.clash`, grade C text is "a beating they survive" in the prompt.

**Recommendation (mine)**
- Two levels, one device pref `prefs.intensity`: "standard" (default, today's behaviour) and "gentle". No third level: Standard is already the teen-safe ceiling, the Dark vibe already covers "more", and each extra level is untested Claude behaviour. Name it "Story intensity", describe it by what it does, never "safe".
- Gentle, Claude mode: append a fixed paragraph to the prompt (never player text); no injuries described, villains menacing but never cruel, stakes are places, promises and contests, no character deaths (use missing, captured, changed sides, retired), fights are energy and spectacle, sad scenes end with someone there, cliffhangers lean to mystery. It overrides the Dark vibe where they conflict. Also in code: when gentle, `applyScene` turns a "dead" status into "missing", so the one hard rule does not depend on the model. Clash grade C wording becomes "a setback".
- Both levels: add one sentence to the floor: no gore, no sexual content, no self-harm, no real-world hate.
- Gentle, built-in: skip a short list of peril event cards by title in the event pool (and the same pool in `eventCard`); no word swapping (L13, L27).
- Gentle, presentation: no screen shake, no white or black flash, no thump sfx, red battle tint halved, clash miss without shake or red; music unchanged except as QA finds it too harsh (battle music mapped to the tense bed is an option to test, not a given).
- Clash stays on by default in both levels; it is a timing game and has its own toggle.
- Where: a two-button row in the Menu next to Battle clashes and one compact row on the setup screen under Story vibe. Device pref, so saves, exports and rewind are untouched. No parent lock.
- Toggling clears prefetched scenes (they were written under the old level).

## 2026-12-02: Duo attacks (P-014): a partner joins the battle clash (master priority #11)

**Question.** How do Persona 5 (Baton Pass), Fire Emblem (pair up, dual attacks, chain attacks), Chrono Trigger (dual techs), Xenoblade (chain attacks) and the anime "combination attack" trope reward bonds in battle, and how should a duo work in this game's Clash (P-007) with bond tiers and Gentle mode (P-013)?

**Method caveat.** Three web searches, search summaries only (no full pages, no developer talks or postmortems). Xenoblade and the anime trope were barely covered; nothing on the trope's name call-outs was found, so the call-out design below is mine, from general knowledge of anime, not sourced. Fire Emblem's dual-attack chance is from a single fan source. All numbers in the synthesis are proposals to tune.

**Findings**
1. Persona 5 Baton Pass: knocking an enemy down earns a "1 More", which can be passed to a teammate for a stronger attack; the bonus stacks only up to three times. The ability is unlocked per character through Confidant (bond) progress, around rank 1 or 2, so a bond gates the team-up early. Royal makes spells cost nothing after a pass. Persona 3 Reload's Shift does not scale with each pass. Tactica limits Baton Pass uses per battle. Lessons: the team-up is gated by the bond, capped, and the finisher gets a close-up. Sources: [twinfinite Baton Pass](https://twinfinite.net/guides/persona-5-baton-pass-how-to/), [Tactica Baton Pass](https://www.ginx.tv/en/tactica-can-you-baton-pass), [All-Out Attack, MegaTen wiki](https://megatenwiki.com/wiki/All-Out_Attack), [Persona 5 combat analysis](https://maimichael.github.io/files/Persona%205%20Turn%20Based%20Combat%20System%20-%20Mechanical%20Analysis.pdf) (title only seen).
2. Chrono Trigger dual techs: both characters must act in the same turn, know the component single techs, have enough MP and a full gauge. Each pair has its own named dual techs (one source says three per pair; another claims more, so the count is uncertain). Lesson: a team-up is a named, pair-specific move with a resource cost, not a generic bonus. Sources: [Thonky](https://thonky.com/chrono-trigger/techs), [Chrono Trigger systems](https://guides.gamercorner.net/ct/systems), [Combo techs list](https://guides.gamercorner.net/ct/combo-techs).
3. Fire Emblem Awakening: pairing up gives stat bonuses by class, stats and Support rank, and one fan write-up says two units at A support still trigger a dual attack only about half the time (single fan source, unverified). Engage's Lucina Synchro lets any unit chain-attack. Lesson: bond rank scales the benefit, a chance or limit keeps it from being automatic. Sources: [Gamer Guides, support and pairing up](https://gamerguides.com/fire-emblem-awakening/guide/intro-and-gameplay/gameplay/support-and-pairing-up), [Fire Emblem Wiki, Dual](https://www.fireemblemwiki.org/wiki/Dual), [Chain attack](https://www.fireemblemwiki.org/wiki/Chain_attack).
4. Xenoblade Chronicles 3 chain attack: a Chain Attack Gauge must be filled by tactical play, and starting one spends a third of it. Lesson: the big team move is a spent resource, earned and then used once. Source: [Xeno series wiki, Chain Attack (XC3)](https://xenoserieswiki.org/wiki/Chain_Attack_(XC3)).
5. From P-007 research (unchanged): sparing use is the QTE consensus; a miss is a lower payoff, never a fail; assists are framed as options without shame (Celeste); flashes stay under 3 per second (Game Accessibility Guidelines, see P-013 finding 9).
6. Not found: the anime combination-attack trope's call-out conventions, any teen-specific data on team-up moves, how often such moves should appear.

**Code facts (anime-arc.html, this branch).**
- Cast members have `bond` (-5..10) and `tier` (the last bond moment reached, 0-3). `tierFor(bond)`: Friend 3+, Confidant 6+, Soulbound 9+. Roles A (ally), R (rival), M (mentor) are the bond roles (`BOND_ROLES`).
- Clash: `runClash`/`openClash` (~5245); scene field `scene.clash = {grade, marks}`; sanitized in `sanitizeSave` (~1238); `clashEp` limits it to one per episode, first battle scene, no interlude; rules block `/* battle clash rules */` (~1306) is evaluated in node by R21a. S grants +1 stat in `project()` (~1525). Outcome line: `Engine.clashLine(state, grade, sceneNo)`, seeded `rng(seriesSeed ^ hash(grade+"|clash|"+n))`, from the writer's `CLASH_LINES` with `CLASH_FALLBACK`. Prompt line `clashL` in `buildPrompt` (~2040). `isGentle()` = `prefs.intensity === "gentle"`; gentle removes shake and flash and makes a miss lavender.
- Taps on `.clash-in` hit `inn.onclick`, which ignores `#clashSkip` only; a new button must be excluded there too.
- 12 worlds: neon, academy, wardens, sky, mecha, train, kitchen, ninja, idol, bloom, space, isekai.

**Design brief (recommendation; numbers are proposals)**

1. Offer rules.
   - Needs a living partner of role A, R or M with `tierFor(bond) >= 2` (Confidant, bond 6+) and status alive (not dead or missing). Soulbound (3) gets the same move, a different name pool and one extra after-line, no stronger mechanics.
   - Only inside a Clash (battle scenes), so it is already once per episode; once per clash. Never offered in the tutorial first clash (`!prefs.clashSeen`), so the basic timing is learned first.
   - Partner: the highest bond among eligible; ties broken A, R, M. One button, no choosing.
2. What the player sees.
   - Below the bar, above Skip: `button#clashDuo.clash-duo`, at least 48px high, text "Duo: {Name}". Hidden when not eligible, disabled after use. Key D works. Tapping it must not tap the bar (exclude `.clash-duo` in `inn.onclick`).
   - On use: banner `#duoCall.duo-call` over the bar: "{Hero} + {Partner}: {Attack Name}!"; two portraits side by side with a diagonal split (`.duo-split`, partner role colour), a 250 ms light flash and speed lines, and a new sting `sfx.play("duo")` (two rising notes plus a chord, using existing `synth`). The pip for that round gets class `duo`.
   - Reduced motion: no speed lines or flash, a static split card and banner for 1.2 s. Gentle: same card, no flash, no shake, warm pink/gold colour only. Flash below 3 per second in all cases.
3. Mechanical effect.
   - Pressing Duo during a round turns that round into an automatic hit (no timing needed). It cannot be used on a round already played. The grade for that clash is capped at A (so a duo never gives S and never gives the S stat bonus). A 3-hit clash with a duo is therefore A.
   - Trade-off for the player: S (+1 stat to the next choice) versus A plus a bond with a friend. Never mandatory; Skip and the Clash toggle are unchanged; skipping gives no duo.
   - Does not trivialize: the other two rounds are still played, only one duo per episode, and it never beats the best solo result.
4. Effect on the story.
   - Bond: +1 for that partner (cap 10), applied in `project()` next to `clashBonus` (L05: nothing changes until the scene commits), merged per target (L07).
   - Next scene: one after-line from the partner after the clash outcome line, via `Engine.duoLine(state, sceneNo)`, seeded with a separate key `hash("duo|"+role+"|"+n)`.
   - Claude prompt (`buildPrompt`): one fixed sentence built only from the whitelisted role and the engine's attack name, e.g. "{Name} joined {Hero} in a duo attack, '{Attack Name}'. Let their bond show in this scene's opening." Gentle wording is the same (team-up is spectacle); no player text enters it.
   - Built-in engine: all new code runs only when `scene.clash.duo` is set; `clashLine`, event picks and rng draws for scenes without a duo are untouched, so a game with no duo is byte-identical to today (checked by a seeded replay).
5. Content the writer makes (plain strings, no emoji, slots `{H}` and the role's own slot `{A}`, `{R}` or `{M}` only, each at most 200 characters, passing `clashOk`).
   - `DUO_NAMES = {neon:[...], ... isekai:[...]}`: 6 attack names per world (72), 2 to 4 words, title case, kid-safe (no kill, blood, death words); plus `DUO_NAMES_S`: 4 generic Soulbound finishers.
   - `DUO_CALLS = {A:[..], R:[..], M:[..]}`: 5 call-out shouts each (15): the partner's line as the move starts, coded "A|..." style.
   - `DUO_AFTER = {A:[..], R:[..], M:[..]}`: 4 after-lines each (12), plus `DUO_AFTER_S` 1 per role (3) for Soulbound; they refer to trust, not injuries. Rival lines stay competitive, not hostile.
   - Whole format: `N|`/`H|`/`A|`/`R|`/`M|` prefixes like `CLASH_LINES`; missing or malformed data falls back to a `DUO_FALLBACK` inside the engine.
6. Saves and checks.
   - Save field: `scene.clash.duo` = a role string "A", "R" or "M" or absent (sanitized: only on a clash whose scene is battle and not interlude, only those three values; the partner is looked up in the cast by role at use time, never stored by name; attack name never stored, recomputed from the seed). Marks in `clash.marks` may carry "d" for a duo round: `/^[hmd]{0,3}$/` (a "d" counts as a hit).
   - Sanitizing: the duo flag cannot exist without a graded or marked clash; tampered values are dropped; the +1 bond goes through the existing per-target clamp. Treat all writer data as untrusted (L06-L08).
   - R29a: node, rules block: eligibility (bond 5 no, 6 yes, dead/missing no, tutorial no), partner tie-break, cap-at-A grade function, `d` mark counted as a hit.
   - R29b: node, all 12 worlds x 6 names, calls, afters: filled, at most 200, no stray slot, no emoji, no banned words, deterministic for the same series and scene.
   - R29c: browser: open a clash at bond 6 and bond 5; button present or absent; use it; round auto-hits; grade never S; bond +1 only after the next scene commits; second press does nothing; triple tap of the button counts once.
   - R29d: tampered saves (role "Z", duo on a non-battle scene, `marks` "dd d", partner dead) load and play with no duo and no crash.
   - R29e: Gentle and reduced motion: no animation or flash on `#duoCall`, text still readable, nothing overlaps the HUD (L20: use the clash's own area, z-index 9) at 390 px wide; the 3 Hz limit.
   - R29f: byte-identical: a seeded run with no duo used gives the same scene text and save as before P-014 (compare the engine output hash).
   - R29g: prompt contains the duo sentence only when a duo was used, and has no player text; Gentle prompt unchanged apart from the sentence.
7. Work split and interface.
   - Writer: `DUO_NAMES`, `DUO_NAMES_S`, `DUO_CALLS`, `DUO_AFTER`, `DUO_AFTER_S` in the content area next to `CLASH_LINES` (~3299).
   - Engineer: `duoEligible(cast, clashDone)` and the grade cap in the pure rules block; `Engine.duoName(s,n)`, `Engine.duoCall(s,n)`, `Engine.duoLine(s,n)` with fallback; `sanitizeSave` duo and "d" marks; `openClash` hook (`useDuo()` in `clashRun`, exposed in `info()` for tests); `project()` bond; `buildPrompt` sentence; the `sfx` "duo" sting; keyboard D; checks R29a-g and a lesson if anything breaks.
   - Artist: CSS only, using the ids and classes `#clashDuo`, `.clash-duo`, `#duoCall`, `.duo-call`, `.duo-split`, `.duo-pip` (`.pip.duo`), `.duo-lines` (speed lines), a `#app.gentle` and a reduced-motion variant of each, and a portrait pair drawn with the existing `animeSVG` (the engineer places it, the artist styles it).
   - Order: writer and artist in parallel; engineer wires after both; the Lead merges, QA tests.

**Risks.** Kid safety: attack names and lines must not mention death, blood, weapons aimed at people; keep spectacle. Gentle: the move is allowed and the text stays friendly. Playbook red lines: no pay-to-win or timers pressure, no fail state, no flash above 3 Hz, no shame wording for skipping. Complexity: it must stay one button and one rule (a free hit, capped at A). Possible confusion with the S bonus, so the button should show "Counts as A" in small text. Overlap of the call-out banner with the result stamp: show the banner at the moment of use only.

## Save slots (P-015)

Date: 2026-12-03. Question: how should "multiple series without wiping" (IDEAS #12) work in this one-file game, for kids and teens? Method note: I could read only web-search summaries, not full pages. Developer talks on slot design were not found; the sources below are docs, forum posts, a QA blog and wikis. Treat every external finding as supporting evidence, not proof.

### Findings
1. Ren'Py (the most common VN engine) models slots as a configurable count (`config.load_save_slots`) on paged grids, with a thumbnail per slot, a timestamp (`config.time_format`), a custom entry text (`config.file_entry_format`), and a placeholder thumbnail for empty slots (`config.load_save_empty_thumbnail`). Source: Ren'Py 6.x docs mirrored at https://sources.debian.org/data/main/r/renpy/6.17.6-1.1/doc/save_load_rollback.html and https://sources.debian.org/src/renpy/6.10.2.dfsg1-1/doc/reference/Layouts.html (old versions; names may differ in 7/8). A community delete-button write-up exists at https://itch.io/devlog/372990/renpy-delete-button-for-save-slot-implementation.amp (not read in full). Meaning: card = thumbnail + text + date, and an explicit empty state, are the norm.
2. Pokemon keeps one save per cartridge/profile. The official reason is not stated; fan sources say it began as a hardware constraint (battery SRAM, then flash) and is also read as "one personal journey". The overwrite prompt gets a second confirmation if a new game starts over an existing save. Switch-era games allow one save per user profile and no longer one per cartridge. Sources: https://bulbapedia.bulbagarden.net/wiki/Save, https://cyberpost.co/why-cant-you-have-multiple-save-files-in-pokemon/ (speculation, flagged as such). Meaning: single-save is a hardware-era choice; our "New Story wipes your series" is the part kids dislike, and a second confirmation on overwrite is established practice.
3. Genshin Impact and similar live-service games have no player slots: progress is autosaved server-side per account, and cross-save follows the account. Source: https://www.gamerevolution.com/guides/663518-does-genshin-impact-have-autosave and https://www.androidcentral.com/does-genshin-impact-have-cross-save. Meaning: no-slot works only with an account; this game has no account, so slots are the local stand-in.
4. Ace Attorney: I could not confirm the original DS slot count. The 2019 Switch Trilogy is reported with up to 10 saves per language (https://nintendosoup.com/phoenix-wright-ace-attorney-trilogy-supports-10-save-files-for-each-language/amp, secondhand) while a community save-format gist describes 7 (https://gist.github.com/emiyl/1435ce18a6b1e0a5c2a74e15c19f4884). Sources conflict; not used for the count.
5. "Mobile VNs with 3 slots + autosave": my search did not verify this. Not claimed as a finding.
6. Kids' profile pickers (Kahoot! Kids, Sign Pals, ABCmouse): a grid of profile cards, avatar plus name, a "+" on empty slots, separate progress per profile; Piknik keeps progress per device. Sources: https://support.kahoot.com/hc/articles/15265266752659, https://signpalsdevelopment.blogspot.com/2025/05/managing-player-profiles.html, https://support.abcmouse.com/hc/en-us/articles/34386606287511-How-to-Create-and-Change-an-Avatar-in-ABCmouse-2. Vendor help pages, not UX research. Meaning: avatar + name card, "+" on empty, matches the plan.
7. Delete and overwrite UX (QA blog, player complaints): confirm every overwrite and delete and name what is lost (playtime or progress); keep Delete physically apart from Load; red only on the destructive confirm button; confirm only destructive actions; a delete should leave no orphaned backups. Sources: https://bugnet.io/blog/qa-testing-for-save-slot-management, https://bitbucket.org/bbucklew/cavesofqud-public-issue-tracker/issues/7774/bugs-the-delete-save-button-absolutely, https://developer.blender.org/T87265, https://www.gamedeveloper.com/design/watch-your-game-prompts- (titles only).
8. localStorage limits: about 5 MB, string-only (https://web.dev/articles/storage-for-the-web). Chrome throws QuotaExceededError at the limit and the value is not changed (https://dev.to/tommykw/testing-storage-limits-of-localstorage-and-sessionstorage-in-chrome-21ab). WebKit stores UTF-16, so 5 MB holds about 2.5 million characters (https://bugs.webkit.org/show_bug.cgi?id=245479); the same report says Chrome gives 10 MB, which conflicts with the DEV test. Plan on the worst case: 2.5M characters.

### Measured in this repo
Worst-case save (every cap in `sanitizeSave` and `normalizeScene` filled: memory 120x300, backlog 60x440, 30 cast, 10 beats, bible, 12 echoes, 50 promises, letter) is 114,370 characters of JSON, about 229 KB in UTF-16. A typical save was not measured; it is far smaller. Three slots plus three backups at worst case is 686K characters (27% of 2.5M). Five would be 46%. Export code for the worst case is 152,496 characters (CODE_MAX is 12,000 for the share code, so only normal saves fit; unchanged by slots).

### What it means for this game
- 3 slots ("Story 1-3"). Slot 1 keeps the legacy keys, so migration copies nothing and old keys stay readable by any build. Slots 2 and 3 use `-s2`/`-s3` suffixes. A small pointer key stores the last-played slot.
- META, endings shelf, badges, characters met and prefs stay global. The daily letter, rewind use, SUM and BACKUP are per slot because they live in the save or beside it.
- New Story never wipes; a full shelf asks which story to replace, then confirms by name.
- localStorage `setItem` is atomic per key (a throw leaves the old value), so "write new, then swap" means: never remove the old value first, write the new story, read it back through sanitizeSave, and only then switch the active slot.

## Catch me up (P-016)

Date: 2026-12-03. Question: how should a returning player be caught up (master priority #13)? Method note: web-search summaries only, no full pages read. No developer talk or measured study on recap length was found. The Telltale, Persona, Kingdom Hearts, Ace Attorney and Mass Effect comparisons were NOT verified by search (Kingdom Hearts and Xenoblade returned only fan guides); I do not claim them. Treat all findings as supporting evidence.

### Findings
1. Giant Bomb's concept page lists two standard fixes: a browsable log or encyclopedia read at the player's own pace, and a short text or video recap shown when a session resumes. https://giantbomb.com/wiki/Concepts/Story_Recap
2. Game Developer's "catch-up systems" article says the classic problem after a long break is that players have forgotten characters, motivations and goals (summary only). https://gamedeveloper.com/design/catch-up-systems-and-what-the-heck-are-those-
3. A returning player needs three things: where they were, what they were doing, what to do next (a low-authority blog). https://bugnet.io/blog/how-to-design-a-games-onboarding-for-returning-players
4. Xbox Accessibility Guideline 109 and Game Accessibility Guidelines both advise a "story so far" or progress summary for long narratives, reachable on demand. https://devdocs.xbox.com/gaming/accessibility/xbox-accessibility-guidelines/109 , https://gameaccessibilityguidelines.com/?p=3358
5. Death Stranding 2 added a menu "Story So Far" over the first game's logs and cutscene replay (Sportskeeda summary). https://www.sportskeeda.com/esports/how-check-story-so-far-death-stranding-2
6. A cluttered, unclear quest log costs a returning Destiny player their first hour (Vice). https://www.vice.com/en/article/after-one-year-away-ive-forgotten-what-is-happening-in-destiny/ Meaning: keep the card to a few lines.
7. Telltale: Giant Bomb's "Previously On" pieces opened with the prior save choice, so recapping choices is the form players know. Telltale also shipped a separate choices-recap video before a finale. The "recaps don't show your choices because of load cost" claim is a forum guess. https://www.giantbomb.com/articles/previously-on-the-walking-dead-a-house-divided/1100-4875/ , https://wegotthiscovered.com/gaming/walking-dead-frontier-video-recaps-events-season-finale/
8. Welcome-back gifts are the most common re-engagement tool on mobile (Gamerefinery). Not recommended here: it is a pressure/reward hook the playbook avoids. https://gamerefinery.com/four-ways-how-mobile-games-re-engage-lapsed-players
9. Playbook: no hits for recap. Its red lines (no fail state, no shame for skipping, no timers) bind this feature. No Kingdom Hearts source found.

### Repo facts (anime-arc.html)
- `previouslyOn()` (~5678): last 3 memory lines, always the same, on resume if away >10 min (~6453). Uses `overlayCard()` (focus on first button, returns focus to `#dlg`).
- Memory lines are "E<n>: sentence" (the "E3: " prefix is stripped). Skips "—" (episode heads), "✉", "⚔".
- Fields available: `state.memory`, `state.bible.{summary,facts,threads}` (Claude only), `state.cast[{name,role,color,bond,tier,status}]`, `state.promises[{role,name,tag,ep,st}]` (open/kept/slipped), `state.scene.{episodeEnd,nextEpisodeTitle,location}`, `state.ep`, `state.tones`, `state.lastPlayed`, `state.series`. Menu log (~7032) shows 40 memory lines and the bible summary but no bonds or goal.
- Built-in mode has no bible, so memory lines, cast and promises are the only inputs. Note `state.lastPlayed` is set on every save (1321), so slot switching (P-015) must not reset it on load.

### Recommendation
One recap card, two entry points. Auto on resume, and "Catch me up" in the Menu any time (a button above the story log). Same card, same builder. No audio, no narration (L12).

Tiers by time away (`Date.now()-lastPlayed`), tunable constants:
- under 10 min: none (unchanged).
- 10 min to 2 days ("short"): 1 line, the last memory line, plus "Where you left off". Skippable, tap anywhere outside the button also closes.
- 2 to 14 days ("medium"): up to 3 memory lines, 1 open promise, closest ally.
- over 14 days or after a switch to a slot unplayed 14+ days ("long"): up to 4 memory lines, who's who (up to 3 portraits with role and a heart count), open promise, series so far (Claude: bible.summary trimmed to 240 chars; built-in: first memory line of each of the last 2 episodes).
These cut-offs are my judgement; no source gives numbers. The Menu button always shows the "long" layout. Card never longer than one phone screen; no scrolling.
Reading level: lines of 12 words or fewer, present-tense where possible. Built-in memory lines are already engine-written; Claude lines are capped by `clean`.

Mode difference: built-in builds everything from memory, cast, promises. Claude mode may add `bible.summary` and `bible.threads` ("Still open"). No new Claude call (cost, latency, safety); do not add recap to prompts.

### Data contract
`Engine.catchUp(state, nowMs) -> {tier:"short|medium|long|none", series, ep, where, lines:[str<=140], allies:[{name,role,color,bond}] (<=3, by bond), promise:{name,text}|null, threads:[str] (<=2, Claude only), summary:str|"" , next:str|""}`. Pure function, no DOM. All strings come out of `clean()`; sort/filters are deterministic. `where` = `state.scene.location` or "". `next` only if `scene.episodeEnd && nextEpisodeTitle`. Reads only the fields above; writes nothing (no state change, no save).

### DOM contract (rendered by the engineer via overlayCard, textContent only)
`.endcard.catchup[data-tier]` containing `.in`: `.sub` series and episode, `.big#cuTitle`, `ul.cu-lines>li`, `.cu-where`, `.cu-cast>.cu-ally` (portrait via existing `portrait`/`animeSVG`, `.cu-name`, `.cu-role`, `.cu-hearts`), `.cu-promise`, `.cu-threads`, `.cu-next`, `button#cuGo.btn` ("Continue the story" on resume, "Close" from Menu), `button#cuSkip.btn.ghost` ("Skip"). Menu button `#catchUpBtn`. Artist: tier-based density, large tap targets, `#app.gentle` and reduced-motion variants, calm fade only (no flash).

### Text keys (writer; placeholders in braces)
`cu.title.resume` "Previously on…", `cu.title.menu` "Your story so far", `cu.where` "You left off at {WHERE}.", `cu.where.none` "You left off in {SERIES}.", `cu.allies` "Who's with you", `cu.promise` "You promised {NAME} you would choose {TAG} when it counts.", `cu.threads` "Still open", `cu.next` "Up next: {TITLE}", `cu.empty` "Your story is just starting.", `cu.go`, `cu.skip`, `cu.menu`. The promise text must not copy player-written text.

### Risks
Kid safety: all lines come from memory (already vetted/clamped); no new free text. Red lines: Skip is neutral wording, no guilt, no streak or "you were away N days" shaming, no reward for returning. Spoilers: a recap must not reveal the next scene. Slot switching (P-015): recap on load of any slot, uses that slot's own `lastPlayed`. Empty `state.memory`: show `cu.empty` or skip. Do not duplicate with the tip line at ~5572, which already reuses "Previously:".

### Check ideas (R31a-)
a. `Engine.catchUp` tier boundaries (9 min none, 11 min short, 3 d medium, 15 d long) with a fixed `nowMs`.
b. Built-in save with no bible produces lines, never empty strings or "undefined".
c. Claude save with bible: summary appears only in long tier and is <=240 chars.
d. Hostile strings (`<img onerror>`, 2028 char via fromCharCode) in memory/cast/promise render as text, no new elements (L02, L06).
e. Menu `#catchUpBtn` opens the card, Escape and `#cuSkip` close it, focus returns to `#dlg` (L10).
f. Card fits 390x700 with no scroll and no horizontal overflow, in every tier (L04).
g. Resume does not mutate or save state (`JSON.stringify(state)` equal before and after).
h. No `speechSynthesis`/audio added (L08/L12); no `animation` over 3 Hz; `reduceMotion` honoured.
i. Slot switch shows recap from that slot's data only.
j. Skip works by one tap; the story is playable with the card ignored (fake-player: kid persona).


## Speed-line battle scenes (researched ahead for P-017, not built yet)

# Research: P-017 Speed-line battle scenes (master #14) - 2026-12-03
Sources are web SEARCH SUMMARIES only (WebFetch hosts blocked: w3.org, gameaccessibilityguidelines.com need allowing for full reads). Not an RESEARCH.md entry yet (Lead said scratch only).

## Findings
- Speed lines = shorthand for velocity; they appear/vanish in 1-3 frames; impact frames are sparse, key moments only, not every hit (tutorial sources: alibaba product-insights "dynamic action scenes", Wikipedia "Limited animation"; low authority, synthesis).
- Impact is built from timing and sound more than detail (same sources).
- Hit-stop ~60-120 ms; squared "trauma" shake so small hits barely move (Godot dev.to tutorial; eastondev game-feel post). Restraint warning: gamedeveloper.com "6 mistakes that drain the juice".
- WCAG 2.3.1 (w3.org Understanding): <=3 flashes/s OR below general/red flash thresholds; area limit 341x256 CSS px (G176: one area under ~21,824 px2 passes). Xbox guideline 118 (learn.microsoft.com): test every game, remove risk rather than warn; never call anything "epilepsy safe". Harding/PEAT are video tools; PEAT is NOT for games.
- Not found: prefers-reduced-motion specifics (WCAG 2.3.3 page unread).

## Recommendation
A CSS-only speed-line/focus-line overlay for battle scenes. No new impact frame or inversion flash; reuse the existing impact() shake/flash.
**Trigger:** (1) scene.mood==="battle" on a fresh scene, lines fade in for ~900 ms then hold at low opacity (focus-line vignette) while battle beats show; (2) clash round start; (3) hit beats only (react beat after a clash win). Never on every line. Max one burst per beat.
**Draw:** CSS. Reuse the proven `repeating-linear-gradient` pattern of `.duo-call::after` and `.op::before` (translateX loop, GPU-composited). Radial focus lines = `repeating-conic-gradient` masked with a radial mask (clear centre so face/text stay readable). No canvas: the `#bg` canvas already redraws via rAF; a second rAF layer costs battery. Animate only transform/opacity; `will-change:transform` only while shown.
**Gentle / reduced motion:** Gentle and RM: no movement, no burst; a single static faint focus-vignette (opacity<=.25) or nothing. No inversion/white flash at all anywhere new. Standard: max 1 luminance change per burst; keep luminance delta small (lines at alpha<=.2 over dark); avoid red-saturated pulses. Existing impact() flash (0.6 white, 240 ms) already fires once per scene; don't stack a second flash within 1 s. Reject colour-inversion flashes entirely (fails general-flash risk, kids).
**Low-end phones:** one element, no filter/backdrop-filter/blur, no per-frame JS, pause (animation-play-state) when `document.hidden` or when a card/clash is open; remove node after use.
**Collisions (z-order):** z-index 5 (above #bg and portraits, below the dialogue box 6 and #flash 7) so text stays crisp. Hidden while #clash, duo call-out, endcard, title card, rewind are showing (L20, L32); never covers HUD(10), Menu(11), toasts(12). Duo call-out keeps its own lines; do not run both. Gate on `#app.choosing` (L35-style rule).
**Contract:** `<div id="speedLines" aria-hidden="true" hidden></div>` inside #app after #flash. `#app[data-fx="battle"]` set by showScene when mood is battle and not interlude; `#speedLines.burst` for 900 ms; classes `.sl-radial`/`.sl-side`. Data: none new in saves (derived from scene.mood). Test hook: `__arcTest.speedLines()` returns {shown, hits, gentle}.
**Writer:** none. Optional: 1-2 onomatopoeia words (DON, ZAN) as `fx` tags for later, not required.
**Artist/Engineer:** artist CSS + gentle/RM variants; engineer toggles in showScene/clear on overlay open, test hook.
**R32 ideas:** (a) gentle and RM: computed animation-name none and no transform change; (b) element has pointer-events none, hidden while #clash/#duoCall/endcard visible; (c) z-index below HUD/menu/toast; (d) no CSS keyframe toggles opacity >3 times/s (parse keyframes + duration); (e) not present for non-battle moods; (f) no listener or rAF leak after 20 scene changes; (g) elementFromPoint at choice buttons still hits choices.
**Risks:** photosensitivity (keep flashes at existing level), clutter hiding the portrait/text, battery on old phones, double effects with clash/duo. No playbook red-line conflict (cosmetic, no monetization, no narration).
