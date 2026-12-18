# UltraBloxCraft

An original browser voxel sandbox with survival and creative worlds.

## Run locally

```sh
npm ci
npm run dev
```

Worlds are stored in the browser with IndexedDB. Create a world from the home screen and choose Survival or Creative. Survival mode includes hearts, hunger, finite block stacks, mining drops, and berries.

## Build and offline download

```sh
npm run build
```

The build produces `dist/ultrabloxcraft-offline.html`, a standalone downloadable HTML game with JavaScript and CSS embedded. It runs offline in a modern browser; browser storage remains local to that browser/profile.

The GitHub Pages workflow deploys the built site when changes are pushed to `main`.
If the workflow cannot initialize Pages because repository settings are restricted,
open **Settings → Pages**, choose **GitHub Actions** as the build and deployment
source, then rerun the workflow.
