# UltraBloxCraft

An original browser voxel sandbox with survival and creative worlds.

## Run locally

```sh
npm ci
npm run dev
```

Worlds are stored in the browser with IndexedDB. Create a world from the home screen and choose Survival or Creative. Survival mode includes hearts, hunger, finite block stacks, mining drops, and berries.

The Client Workshop changes the HUD accent, scale, and visibility, and stores custom scripts locally. Scripts execute as unrestricted JavaScript in the game page; run only scripts you trust.

## Build and offline download

```sh
npm run build
```

The build produces `dist/ultrabloxcraft-offline.html`, a standalone downloadable HTML game with JavaScript and CSS embedded. It runs offline in a modern browser; browser storage remains local to that browser/profile.
The [latest standalone download](https://github.com/Poog-The-Pig97/UltraBloxCraft/releases/latest/download/ultrabloxcraft-offline.html) is also attached to the GitHub release.

The GitHub Pages workflow deploys the built site when changes are pushed to `main`.
If the workflow cannot initialize Pages because repository settings are restricted,
open **Settings → Pages**, choose **GitHub Actions** as the build and deployment
source, then rerun the workflow.
