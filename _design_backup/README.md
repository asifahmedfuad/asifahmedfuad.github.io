# Saved background designs

This folder starts with `_`, so Jekyll never publishes it. Each subfolder is a
complete, restorable background design.

| Name | What it is | Files |
|------|------------|-------|
| **Constellation** | The original particles.js network: 130 navy-teal dots, slow drift, links between nearby dots, hover "grab". Dark mode brightens the dots. | `constellation/` — `particles.html`, `particles-config.json` |
| **Constellation + Light Shoots** | Constellation plus a transparent overlay that sends bursts of light hopping node-to-node along the links, with a ripple where each hop lands. | `constellation-light-shoots/` — `particles.html`, `particles-config.json`, `lightshoots.js` |
| **Latent World** (experiment) | Custom canvas: drifting latent-state graph with token pulses and ripple rings. | `latent-world/` — `particles.html`, `worldbg.js` |
| **Event Horizon** (previous live design, saved) | Constellation + Light Shoots + click-triggered Incidents (described below). | `event-horizon/` — `particles.html`, `particles-config.json`, `lightshoots.js`, `incidents.js` |
| **Deep Space v1** (local, saved) | Black starfield remade from the 2026-10-12 screen recording: mostly white stars with soft glows, some cyan/blue and orange, twinkling, drifting slowly outward from the centre as if flying forward. Black in both light and dark mode; header/footer text kept light. No text or interaction. Independent of particles.js. | `deep-space-v1/` — `particles.html`, `deepspace.js` |
| **Deep Space v2** (local, saved) | Deep Space v1 starfield plus a procedural Sun (top-right, glow and slow rays), a rotating Earth (bottom-left: oceans, continents, ice caps, moving clouds, night-side city lights, atmosphere glow), a cratered Moon and two small satellites orbiting it, a space station drifting across the upper sky, and a spaceship that crosses every ~20 s with an exhaust trail. Text panels are dark translucent "spacecraft glass" with the site's dark text colours; the light/dark toggle is hidden (one look). | `deep-space-v2/` — `particles.html`, `deepspace.js`, `deepspace-objects.js` |
| **Deep Space v3** (LIVE on the site) | Same as v2, but the Sun, Earth and Moon use real NASA imagery wrapped onto lit, rotating spheres: Earth = Blue Marble: Next Generation day map + Blue Marble cloud composite + Black Marble city lights (night side), with ocean glint, warm terminator and atmosphere; Moon = LRO colour map (CGI Moon Kit); Sun = SDO/AIA 304 Å photo with a soft glow. Satellites, station and spaceship are still drawn in code. | `deep-space-v3/` — `particles.html`, `deepspace.js`, `deepspace-objects.js`, `images-space/` (copy to `assets/images/space/`) |

## Event Horizon details

Constellation + Light Shoots, plus `assets/js/incidents.js`: clicking the empty background
(outside the content card, menu and links) triggers a random incident:

- **Neural Avalanche** — light cascades outward through the network from the nearest node
- **Singularity** — nearby nodes spiral into a small black hole, then burst out
- **Shockwave** — a ring of force scatters nodes and fires rays
- **Oracle** — a cryptic line generates token by token where you clicked
- **Dimension Shift** (every 7th click) — the network glitches into another palette, then snaps back

## How to switch

Copy the files from a design's folder back to their live locations:

| File in backup folder | Live location |
|---|---|
| `particles.html` | `_includes/particles.html` |
| `particles-config.json` | `assets/js/particles-config.json` |
| `lightshoots.js` | `assets/js/lightshoots.js` |
| `worldbg.js` | `assets/js/worldbg.js` |
| `deepspace.js` | `assets/js/deepspace.js` |
| `deepspace-objects.js` | `assets/js/deepspace-objects.js` |
| `images-space/*` | `assets/images/space/*` |

Scripts that the restored `particles.html` no longer references (for example
`incidents.js` when going back to Light Shoots) can be left in place or deleted.

## Image credits (Deep Space v3)

NASA imagery, public domain (NASA does not endorse this site):

- Earth day map: *Blue Marble: Next Generation*, NASA Earth Observatory (Reto Stöckli, NASA GSFC)
- Clouds: *Blue Marble* cloud composite (2002), NASA Earth Observatory
- City lights: *Black Marble* (2016), NASA Earth Observatory
- Moon: CGI Moon Kit, NASA Scientific Visualization Studio / Lunar Reconnaissance Orbiter
- Sun: SDO/AIA 304 Å, NASA Solar Dynamics Observatory
