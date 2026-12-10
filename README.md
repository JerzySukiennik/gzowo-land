# Gzowo Land

A cozy, realistic decorating sandbox in the browser. Start in an empty void, drop in rooms, apartments or houses that snap together, then furnish and decorate them with per-part colours, stacking, procedural furniture, cabinet runs drawn along walls and your own pictures. Set the time of day and the weather, take photos, walk through your rooms in first person, and share them on Explore, where others can look around, leave a heart, sign the guestbook and remix them.

Live: https://land.gzowo.fun

## Run locally

```bash
python3 Niepotrzebne/devserver.py
```

Then open http://localhost:8742. No build step: three.js, N8AO and postprocessing load as ES modules from a CDN.

## Versions

The root is the live build. Every deploy freezes a copy in `vX.Y/`, reachable at `https://land.gzowo.fun/vX.Y/`.

## Credits

- 3D models and PBR textures: [Poly Haven](https://polyhaven.com), CC0.
- Fonts: Fraunces and Figtree via Google Fonts, SIL Open Font License.
- Music on the Nocturnes station: Chopin, Nocturne in C minor B. 108, Nocturne in F minor Op. 55 no. 1 and Mazurka Op. 24 no. 4, recordings released as CC0 on the [Internet Archive](https://archive.org).
- Sounds and the Lo-fi and Lounge stations: recordings from [Freesound](https://freesound.org), all CC0, cut and levelled with `Niepotrzebne/tools/build_audio.py`:
  - placing furniture, room landing: [R26-06-Large Wood Object Put onto Wood Floor.wav](https://freesound.org/people/craigsmith/sounds/481903/) by craigsmith, CC0
  - light switch on, rotate tick: [Light Switch on](https://freesound.org/people/Philip_Berger/sounds/788643/) by Philip_Berger, CC0
  - light switch off: [Light Switch Turn Off Sound](https://freesound.org/people/ChrisTutorials/sounds/440499/) by ChrisTutorials, CC0
  - camera shutter: [Camera Shutter Click](https://freesound.org/people/Kodack/sounds/271010/) by Kodack, CC0
  - footsteps indoors: [Footsteps on wooden flooring.wav](https://freesound.org/people/Rickmk2/sounds/164315/) by Rickmk2, CC0
  - footsteps on grass: [Hiking Boot Footsteps on Grass](https://freesound.org/people/Fission9/sounds/521587/) by Fission9, CC0
  - radio tuning: [Vintage Radio Tuning 5.WAV](https://freesound.org/people/exsil/sounds/652596/) by exsil, CC0
  - birds by day: [Garden Sunny Day.wav](https://freesound.org/people/Modding/sounds/574108/) by Modding, CC0
  - crickets at night: [Crickets At Night - Raw sound](https://freesound.org/people/Defelozedd94/sounds/522299/) by Defelozedd94, CC0
  - rain: [Silencyo_CC_Rain on Window_Reverberant room_Medium Perspective .aif](https://freesound.org/people/silencyo/sounds/81819/) by silencyo, CC0
  - winter wind: [Winter wind.wav](https://freesound.org/people/Elanor1995/sounds/688841/) by Elanor1995, CC0
  - Lo-fi station: [85 BPM Lofi Vibes Melody.wav](https://freesound.org/people/holizna/sounds/621183/) by holizna, CC0
  - Lo-fi station: [Zambian ( Lo-fi Loop ) C#maj 70 BPM](https://freesound.org/people/holizna/sounds/852235/) by holizna, CC0
  - Lo-fi station: [Lofi Organ Loop 88 BPM.wav](https://freesound.org/people/holizna/sounds/629165/) by holizna, CC0
  - Lo-fi station: [Lofi Hip Hop Loop](https://freesound.org/people/TheWandermiles/sounds/708776/) by TheWandermiles, CC0
  - Lounge station: [Acoustic Jazz Loop.wav](https://freesound.org/people/BaDoink/sounds/548171/) by BaDoink, CC0
  - Lounge station: [Lobby Bossa – Elevator Jazz Music (Loop)](https://freesound.org/people/caboodle.tools/sounds/883494/) by caboodle.tools, CC0
  - Lounge station: [Sierra Serenade](https://freesound.org/people/city11/sounds/735624/) by city11, CC0
