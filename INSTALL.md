# How to install and run San Aurelio — Outbreak

There are three ways to get the game running. Pick the one that fits:

| Option | What you need | Best for |
|---|---|---|
| [1. Play in the browser](#1-play-in-the-browser-no-install) | A web browser | Just playing |
| [2. Download and play offline](#2-download-and-play-offline) | A web browser | Playing without internet, keeping your own copy |
| [3. Build it from the source code](#3-build-it-from-the-source-code) | Node.js | Changing the game |

The game is a **single file**, `index.html`. Three.js (the 3D engine), every character
animation and every sound effect are packed inside it. Nothing is downloaded while you play,
and it needs no server, no account, and no internet once you have the file.

---

## System requirements

- **Browser:** a recent version of Chrome, Edge, Firefox, Brave, Opera or Safari.
  Chrome and Edge give the best performance.
- **Graphics:** any computer that can run WebGL 2 (practically every PC or Mac from the last
  ~8 years). Check yours at <https://get.webgl.org/webgl2/>: you should see a spinning cube.
- **Memory:** about 1 GB of free RAM. The city simulates tens of thousands of people.
- **Screen:** 1280×720 or larger. Phones and tablets are not supported (no mouse wheel, too small).
- **Sound:** optional. Headphones are recommended; sounds are positional.

---

## 1. Play in the browser (no install)

1. Open **<https://easypeazy2play-design.github.io/outbreak-city/>**.
2. The page is about 17 MB, so give it a few seconds on a slow connection.
3. Read who it begins with, then click anywhere to begin. (Browsers only allow sound after you click something on the page.)

That's it. To play an updated version later, reload the page with **Ctrl + F5** (Windows/Linux)
or **Cmd + Shift + R** (Mac) so the browser doesn't use an old cached copy.

If it feels slow, click **More**, then **Settings**, and set **Graphics quality**. On **auto** the game lowers the sharpness by itself, a little at a time,
to stay smooth; **medium** or **low** keeps it there.

---

## 2. Download and play offline

### Windows

1. On the repository page (<https://github.com/easypeazy2play-design/outbreak-city>),
   click the file **`index.html`**.
2. Click the **Download raw file** button (the ⤓ icon at the top right of the file view).
3. Your browser saves it to your **Downloads** folder. Move it anywhere you like.
   Renaming it to `Outbreak City.html` is fine.
4. **Double-click the file.** It opens in your default browser.
   - If it opens in a browser you don't want, right-click the file, choose
     **Open with**, then pick Chrome or Edge.
5. Click anywhere to begin.

> **Windows SmartScreen / "this file can't be opened safely"**: you may see a warning because the
> file came from the internet. It's a plain web page with no executable code outside the browser.
> Click **Keep** in the download bar if your browser asks.

### macOS

1. Download `index.html` the same way (steps 1–3 above). It lands in **Downloads**.
2. Double-click it, or right-click it and choose **Open With → Google Chrome** (or Safari).
3. Click anywhere to begin.

> Safari works, but Chrome is noticeably faster with this many characters on screen.

### Linux

1. Download `index.html`, or from a terminal:
   ```bash
   curl -L -o outbreak-city.html https://raw.githubusercontent.com/easypeazy2play-design/outbreak-city/main/index.html
   ```
2. Open it: `xdg-open outbreak-city.html`, or drag it into a browser window.

### Download the whole project instead

On the repository page click the green **Code** button, then **Download ZIP**.
Unzip it and double-click `index.html` inside the folder.

---

## 3. Build it from the source code

You only need this if you want to change the game. The game is written in plain JavaScript in
`src/`, and a build step bundles it, together with Three.js, into `index.html`.

### Step 1: Install Node.js

- Download the **LTS** version from <https://nodejs.org> (version 18 or newer) and run the installer.
  Keep the default options.
- Open a **new** terminal and check it worked:
  ```bash
  node --version
  npm --version
  ```
  Both should print a version number.

Where's the terminal?
- **Windows:** press Start, type **PowerShell**, press Enter. (Command Prompt works too.)
- **macOS:** press Cmd + Space, type **Terminal**, press Enter.
- **Linux:** your distribution's terminal app.

### Step 2: Get the code

**With Git** (recommended, makes updating easy). Install Git from <https://git-scm.com>
if `git --version` doesn't work, then:
```bash
git clone https://github.com/easypeazy2play-design/outbreak-city.git
cd outbreak-city
```

**Without Git:** download the ZIP (green **Code** button → **Download ZIP**), unzip it, and in
your terminal `cd` into the unzipped folder. For example, on Windows:
```powershell
cd $HOME\Downloads\outbreak-city-main
```

### Step 3: Install the dependencies

```bash
npm install
```
This downloads Three.js, esbuild (the bundler) and one helper library into a `node_modules`
folder (about 40 MB). You only do this once.

### Step 4: Build

```bash
npm run build
```
You should see something like `index.html written (16.6 MB) in 0.5 s`. Open `index.html` in your
browser to play your build. Run `npm run build` again after every change you make in `src/`.

(On macOS/Linux, `./build.sh` does the same thing.)

### Optional: run it on a local web server

Opening the file directly works fine. If you prefer a local address (handy when testing on another
device on your network):
```bash
npm start
```
then open the address it prints (usually <http://localhost:3000>).

### Where things are in the code

| File | What it does |
|---|---|
| `src/main.js` | Startup, camera controls, main loop, HUD, tools, settings |
| `src/sim.js` | People, zombies, police and vehicles: the core simulation |
| `src/response.js` | Police, SWAT and National Guard tactics, phases, evacuation, airstrikes |
| `src/city.js` | City generation: roads, buildings, the river, bridges |
| `src/persons.js` | Every resident's identity, home, family, job and stats |
| `src/brain.js` | The dice-roll decisions for the people you watch |
| `src/story.js` | Story log, thoughts, trust and family relations |
| `src/life.js` | Clicking people, the follow camera, the dossier, the ★ People list |
| `src/hordes.js`, `src/hunt.js` | Hordes that form, follow noise, gather and march; how they pick the buildings they go for |
| `src/director.js`, `src/moments.js` | The pace of a whole game, the big moments, nights and mornings, and the endings |
| `src/events_ui.js` | The Events panel: what is going on now, and things to set off |
| `src/bridges.js` | The battles for the bridges, and the bitten who slip across |
| `src/push.js` | The army coming back to retake a few streets |
| `src/trek.js`, `src/escape.js` | Every group on foot (food runs, moving house, walking to safety), convoys, boats, and strongholds helping each other |
| `src/stadium.js` | Arroyo Stadium as the city's big shelter |
| `src/paths.js` | Finding a way round when the straight line is blocked |
| `src/strongholds.js`, `src/fort.js`, `src/fortcard.js` | Survivor strongholds: their story, the walls, gate and yard they build, and the card with the help buttons |
| `src/quarantine.js` | The quarantine wall and its gates |
| `src/broadcast.js` | News ticker stages and radio chatter |
| `src/audio.js` | Positional sound |
| `src/opening.js` | The opening card: who the outbreak begins with, their family and the countdown |
| `src/stations.js`, `src/airlift.js` | Police stations (and where the other special buildings go), and troops and Humvees arriving by helicopter |
| `src/places.js`, `src/marks.js` | Fire stations, gun shops and supermarkets, and the signs over every special building |
| `src/decay.js`, `src/ruin.js`, `src/scenery.js` | How far gone each spot is, the wrecks, broken windows and doors that follow, and the stage every tree, car, lamp and bench is at |
| `src/floorplan.js`, `src/interiors.js` | Floor plans for every kind of building, and drawing them |
| `src/doors.js` | Doors between rooms: opening, shutting, holding them, breaking them down |
| `src/indoor.js`, `src/routine.js`, `src/looks.js` | Everyone inside buildings: coming and going, hiding, being caught; what they do all day; what each person looks like |
| `src/moves.js`, `src/chars.js` | Which animation each person uses for what they're doing, and the animations themselves |
| `src/around.js` | Walking around vehicles and getting out of their way |
| `src/bodies.js` | Collisions between people: crowds, bodies on the ground, shoves and knocks |
| `src/view.js`, `src/post.js` | The angled camera, buildings opening up, outlines and picture grading |
| `src/smooth.js`, `src/trim.js` | Keeping it fast: smooth movement between the simulation's steps, and sending the graphics chip only what changed |
| `src/lights.js` | Which spots are lit at night, and lighting the people and cars that stand there |
| `src/render.js`, `src/draw.js`, `src/people.js` | Graphics: city, vehicles, characters and animation |
| `src/state.js` | Shared state and the default **settings** (`CFG`) |
| `template.html` | The page layout and styling the bundle is inserted into |
| `src/char_data.js`, `src/ual_data.js`, `src/cmu_data.js`, `src/sound_data.js` | Generated data (character, animations, sounds); don't edit by hand |
| `src/model_data.js` | Every model, exported from Blender; don't edit by hand |
| `tools/blender/` | The Blender scripts that build the models. `python make_models.py --blend models.blend` (needs `pip install bpy`) rewrites `src/model_data.js` and saves a Blender file you can open. Add `-- --add name1,name2` to re-make only some models |
| `tools/` | One-off scripts that generated that data from the original asset downloads (kept for reference; they won't run without those downloads) |

**A good first change:** open `src/state.js` and change a default, e.g. `brutal: 1.7` (zombie
strength) or `pop` (people on the street at start), then `npm run build`.

### Updating to the latest version

With Git:
```bash
git pull
npm install
npm run build
```
Without Git, download the ZIP again.

---

## Publishing your own copy online (GitHub Pages)

1. Create your own GitHub repository and upload the project files (or at least `index.html`).
2. In the repository go to **Settings → Pages**.
3. Under **Build and deployment** set **Source** to **Deploy from a branch**, **Branch** to
   `main`, folder **/ (root)**, then click **Save**.
4. After a minute or two the game is live at `https://<your-username>.github.io/<repository-name>/`.

After you rebuild, commit and push the new `index.html`; Pages updates automatically.

---

## Troubleshooting

**Black screen, or "WebGL not supported"**
- Check <https://get.webgl.org/webgl2/>.
- Turn on hardware acceleration: in Chrome/Edge go to **Settings → System** and enable
  **Use graphics acceleration when available**, then restart the browser.
- Update your graphics drivers (Windows: through Windows Update or your GPU maker's app).

**It runs slowly / low FPS**
- The game lowers its own graphics quality automatically after a few seconds of low frame rate.
  You can also choose a lower **Graphics quality** in **Settings**.
- Lower **Street population at start** in **Settings**, then click **Restart with these settings**.
- Use Chrome or Edge, close other heavy tabs, and on laptops plug in the charger (battery saver
  slows the GPU down).
- Zooming out to the whole-city "dots" view is the cheapest view to draw.

**No sound**
- Click **More**, then the **Sound** button in the toolbar.
- Check the tab isn't muted (right-click the tab → **Unmute site**) and the volume in **Settings**.
- Zoom in: many sounds are positional and only audible near the camera.

**The page is blank or only half loads**
- The file must be complete (about 17 MB). If you copied it out of an email or chat app, it may
  have been cut off; download it again from GitHub.

**"npm is not recognized" / "node: command not found"**
- Node.js isn't installed, or the terminal was opened before installing it. Install Node.js LTS,
  then open a **new** terminal window.

**`npm install` fails behind a company or school network**
- That network may block the npm registry. Try another network, or skip building and just play
  the prebuilt `index.html`.

**The online version looks out of date**
- Hard-reload with **Ctrl + F5** / **Cmd + Shift + R**. GitHub Pages can take a couple of
  minutes to publish a new version.

**Something broke while playing**
- The game recovers from most errors on its own and shows a small "Recovered from an error"
  note. If it keeps happening, open the browser console (**F12 → Console**), copy the red error
  text, and open an issue on the repository with it and what you were doing.
