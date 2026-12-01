# Apollo Guitar

Practice studio for guitar students. Static site (GitHub Pages) + Supabase project "Apollo Guitar" (`uribrxfyriycdzglzqyy`).

## First run
1. Open the site. The first screen creates the **teacher** account (username + 8+ char password).
2. Add a student → share the link, username and PIN shown.
3. Add tracks (YouTube/Spotify links), upload materials, assign homework, set rewards.

## How practice is measured
- **True practice**: seconds the mic hears guitar being played (level above the room's noise floor + pick attacks). Audio is analysed in the browser; nothing is recorded or uploaded.
- **With track**: playing while the YouTube/Spotify embed is playing (double XP).
- **Listening**: track playing. **Idle**: session open, nothing heard. Auto-pause after 5 idle minutes.
- Sessions with the mic off count at half value and are flagged "mic off".
- **Logins**: every sign-in or app open.

Headphones or a guitar audio interface (selectable as the input device) give the cleanest count; speakers playing the backing track can bleed into the mic.
