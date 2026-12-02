# AnkiDroid-inspired student reviewer

This project implements an independent web reviewer inspired by study workflows visible in the open-source AnkiDroid application.

## Upstream references reviewed

- Repository: https://github.com/ankidroid/Anki-Android
- Scheduler queue and current-card state: `libanki/src/main/java/com/ichi2/anki/libanki/sched/Scheduler.kt`
- Deck hierarchy/count model: `libanki/src/main/java/com/ichi2/anki/libanki/sched/DeckNode.kt`
- Reviewer answer flow and rating actions: `AnkiDroid/src/main/java/com/ichi2/anki/Reviewer.kt`
- Reviewer state, answer previews, and next-time labels: `AnkiDroid/src/main/java/com/ichi2/anki/ui/windows/reviewer/ReviewerViewModel.kt` and `AnswerButtonsNextTime.kt`
- Deck picker tree and counts: `AnkiDroid/src/main/java/com/ichi2/anki/deckpicker/DeckPickerViewModel.kt`

The upstream repository is licensed under GNU GPL v3 or later (see its `COPYING` file). This project does not copy or vendor AnkiDroid source files. The web implementation independently reproduces selected user-facing behaviours and uses the separately licensed/published `ts-fsrs` package for FSRS scheduling.

## Behaviours adapted

- Deck-picker style counts for New, Learn, and Due cards.
- Nested deck display using the `Parent::Child` naming convention and searchable deck list.
- Reviewer question/answer reveal flow with previewed intervals on the rating buttons.
- Learning/relearning cards are kept in the session queue and become available when their next step is due.
- Learning cards receive queue priority over review cards, and new cards follow due learning/review cards.
- Keyboard rating shortcuts (Space to reveal; 1 Again, 2 Hard, 3 Good) and touch swipe gestures.
- Three answer choices are intentional product behaviour; Easy is not shown.

## Deliberate differences

- FSRS-6 remains the scheduling engine. The platform does not port Anki's Rust scheduler or legacy interval scheduler.
- Student reviews are authenticated and persisted by the existing Supabase Edge Function.
- Teacher assignments, groups, vocabulary-set boundaries, and server-side review history remain authoritative.
- This is a web adaptation, not a full AnkiDroid clone. Media/template rendering, offline collection sync, bury/suspend, undo history, filtered decks, and the complete deck-options surface are not included in this change.
