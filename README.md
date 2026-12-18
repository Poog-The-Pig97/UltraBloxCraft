# UltraBloxCraft

An original browser voxel sandbox with survival and creative worlds.

## Run locally

```sh
npm ci
npm run dev
```

Worlds are stored in the browser with IndexedDB. Create a world from the home screen and choose Survival or Creative. Survival mode includes hearts, hunger, finite block stacks, mining drops, and berries.

The separate Client Patcher accepts the standalone game HTML, customizes its HUD, and embeds enabled JavaScript scripts into a newly downloaded client. Patched scripts execute as unrestricted JavaScript when entering a world; the game asks for confirmation first. Only include code you trust.

## Build and offline download

```sh
npm run build
```

The build produces `dist/ultrabloxcraft-offline.html` and `dist/client-workshop-offline.html`, standalone HTML files with their CSS and JavaScript embedded. Both run offline in a modern browser. Download the [game client](https://github.com/Poog-The-Pig97/UltraBloxCraft/releases/latest/download/ultrabloxcraft-offline.html) and [Client Patcher](https://github.com/Poog-The-Pig97/UltraBloxCraft/releases/latest/download/client-workshop-offline.html) from the latest GitHub release.

GitHub Pages is configured to publish the repository root from `main`. Run
`npm run build` before pushing changes; it refreshes the root website assets.
