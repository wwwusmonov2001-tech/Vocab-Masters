# Vocab Masters

One site, three parts (plain HTML/JS on Vercel, data and login on Supabase):

| Path | What it is |
| --- | --- |
| `/` | Student app: flashcards, spaced repetition, typed revision test, study heatmap |
| `/teacher/` | Teacher dashboard: vocabulary sets, students, groups, homework |
| `/worksheets/` | Worksheet Studio: crosswords, matching, word search, fill-in-the-blanks |

`supabase-config.js` holds the public Supabase URL and publishable key (safe in the browser; Row Level Security protects the data).
