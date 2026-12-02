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
