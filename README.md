# San Aurelio — Outbreak

A city-scale zombie outbreak sandbox that runs in your browser. Police first treat it as a riot,
then the dead start getting back up; the National Guard walls off the infected zone, hordes follow
the noise, and every resident is a real person with a name, a family, and dice-roll decisions.

**Play online:** https://easypeazy2play-design.github.io/outbreak-city/

**Install / play offline / build from source:** see **[INSTALL.md](INSTALL.md)** for step-by-step instructions for Windows, macOS and Linux.

Or just open `index.html`. It is one self-contained file:
Three.js, the character animations and all sound effects are built in — no downloads, no internet needed.

## Controls
| Key | Action |
|---|---|
| Click | Select a person (civilian, officer, soldier, zombie) and follow them |
| Esc | Stop following / close their dossier |
| [ and ] | Cycle through featured people (★ People menu) |
| Drag / WASD | Pan the camera |
| Wheel / Q E | Zoom |
| X | X-ray: see inside buildings |
| F | Director camera |
| O | Zoom out to the whole city |
| Space | Pause · 1–4 speed |

## Building from source
Source is in `src/`, the page template is `template.html`.

```bash
npm install
npm run build     # bundles src/ with esbuild and writes index.html
```

Full walkthrough, code map and troubleshooting: [INSTALL.md](INSTALL.md).

`tools/` holds the one-off scripts that generated `src/char_data.js`, `src/ual_data.js` and
`src/sound_data.js` (they expect the original asset downloads and are kept for reference).

## Credits
- [three.js](https://threejs.org) (MIT)
- Animations: Quaternius Universal Animation Library 1 & 2 (CC0); character rig: three.js examples "Xbot" (Mixamo)
- Sound effects (from the CDDA "CC-Sounds" soundpack, freesound.org authors):
- Sound effects from the CDDA "CC-Sounds" soundpack (github.com/Fris0uman/CDDA-Soundpacks), recordings via freesound.org / soundbible:
- GoodSoundForYou (9mm, CC-BY 3.0) · DoctorBoomstick (5.56 rifle, rifle reload, CC-BY 4.0) · FST180081 (brass, CC-BY 4.0)
- bmlake (explosions, CC-BY 3.0) · unfa (huge explosion, CC0) · j1987 (small explosion, CC0) · Glaneur de sons (ignition, CC-BY 3.0)
- MrPokephile (bites, CC0) · missozzy, LittleRobotSoundFactory (zombie deaths, CC-BY) · FuzzyTuesday, mazlyn (groans, CC0) · -sihiL (groans, CC-BY 3.0)
- tim.kahn (screams, CC-BY 4.0) · Legnalegna55, Reitanna, micahlg (hurt, CC0) · Soundscape_Leuphana (CC0), dheming (CC-BY 4.0) (metal impacts)
- SilverIllusionist, original_sound (bash, CC-BY 3.0) · Danjocross (swings, CC0) · Halleck (car impacts, CC-BY) · InspectorJ (glass, car alarm, CC-BY)
- qubodup (door smash, CC0) · magnuswaker (concrete, CC0) · kwahmah_02 (radio chatter, CC-BY 3.0) · digifishmusic (static, CC-BY 4.0)
- Legnalegna55 (horn, CC0) · conleec (police siren, CC0) · kyles (alarm, CC0) · Frederik_Sunne (engine, CC-BY) · klankbeeld (city day, CC-BY 3.0) · rsn267 (night, CC0)
- MATRIXXX_ (shotgun, CC-BY) · WEL (machine gun, CC-BY 3.0) · Slave2theLight (claws, CC-BY 3.0) · BOBtheROSS (bite miss, CC0) · PaulMorek (CC0), Audionautics (CC-BY) (gibs)
- FlatHill, eardeer (door hits, CC0) · Peter Havran (door open, CC-BY 3.0) · kyles (door close, CC0) · cmusounddesign (window, CC-BY) · egomassive (wood, CC0) · MWsfx (drag, CC0)
- monotraum, j1987 (car doors, CC0) · Breviceps (chain link, CC0) · oscaraudiogeek (concrete, CC0) · EminYILDIRIM, Aris621 (flesh, CC-BY 3.0) · Nox_Sound (bells, breathing, CC0) · dmoran87 (breathing, CC0) · SilentStrikeZ (mumbling, CC0)
- Air-raid siren, jets, bomb whistles, tire screeches and the emergency alert tone are synthesized in the browser.
- Character: "Xbot" from the three.js examples (Mixamo rig), animations partly from Mixamo via three.js examples.
