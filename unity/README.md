# Earth Horizon — Unity 6 URP Android Project Scaffold

This folder (`/unity`) contains a ready-to-open **Unity 6 (`6000.0.32f1`)** project scaffold configured for **Universal Render Pipeline (URP 17)**, **Addressables 2.3**, **Floating Origin**, and **four scalable Android graphics presets (Low / Medium / High / Ultra)** targeting stable **30 / 60 FPS**.

> **Note:** The live browser preview in this workspace runs the **Earth Horizon** WebGL2/PWA app (`src/`). Unity 6 compiles natively inside Unity Hub / Unity Editor to produce Android `.apk` / `.aab` builds.

## Project Structure

- `ProjectSettings/ProjectVersion.txt` — Pinned to Unity 6 (`6000.0.32f1`).
- `Packages/manifest.json` — URP `17.0.3`, Addressables `2.3.1`, Input System `1.11.2`, Cinemachine `3.1.2`, Burst, Mathematics, Android JNI.
- `Assets/Scripts/Core/`
  - `GraphicsPresetConfig.cs` — `Low`, `Medium`, `High`, `Ultra` profiles with FPS target (`30`/`60`), render scale, dynamic min scale, MSAA, shadows, draw distance, foliage density, weather particle cap, texture mipmap limit, and tile streaming budgets.
  - `QualityPresetManager.cs` — Runtime URP pipeline asset switcher, Android RAM/VRAM/core auto-detection, `Application.targetFrameRate` pacing (`vSyncCount = 0`), and `PlayerPrefs` persistence.
  - `AdaptiveFpsMonitor.cs` — Rolling frame-time scaler that smoothly adjusts URP `renderScale` inside safe bounds to lock 30 or 60 FPS without thermal spikes.
  - `EarthHorizonBootstrap.cs` — Persistent root coordinator wiring quality, FPS monitoring, floating origin, and regional streaming.
- `Assets/Scripts/Streaming/`
  - `RegionDefinition.cs` — `ScriptableObject` for GPS anchors, tile size (`512m`), bounds, hysteresis ring, and Addressables keys.
  - `WorldTileKey.cs` — Value-type `(regionId, gridX, gridZ)` tile key with Chebyshev distance math.
  - `RegionalWorldStreamer.cs` — Async Addressables world tile loader/unloader with hysteresis, concurrency caps, LRU memory eviction, and clean region switching.
  - `FloatingOriginController.cs` — Double-precision origin recentering (`2000m` threshold) to eliminate jitter across Earth-scale regions.
- `Assets/Scripts/Editor/EarthHorizonProjectInitializer.cs` — One-click Editor generator.

## Android Graphics Presets (30 / 60 FPS)

| Tier | Target FPS | Render Scale | Dynamic Floor | MSAA | Shadow Map / Cascades / Dist | Draw Dist | Tile Radius / Max Loaded |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Low** | 30 FPS | 0.72× | 0.58× | Off (1×) | 512 / 1 / 55 m | 900 m | 1 / 9 tiles |
| **Medium** | 30 FPS | 0.85× | 0.68× | 2× | 1024 / 2 / 95 m | 1350 m | 1 / 12 tiles |
| **High** | 60 FPS | 0.95× | 0.76× | 2× | 2048 / 2 / 140 m | 1850 m | 2 / 25 tiles |
| **Ultra** | 60 FPS | 1.00× | 0.82× | 4× | 2048 / 4 / 210 m | 2500 m | 2 / 29 tiles |

## How to Open & Build Android APK / AAB

1. Export/download the repository and open the `unity/` folder in **Unity Hub** using **Unity `6000.0.32f1`** (with **Android Build Support**, **OpenJDK**, and **Android SDK & NDK Tools** installed).
2. Let Unity resolve packages from `Packages/manifest.json`.
3. Run the top menu command: **`Earth Horizon → Initialize URP & Addressables`**. This automatically creates:
   - `Assets/Settings/URP/URP_Low.asset`, `URP_Medium.asset`, `URP_High.asset`, `URP_Ultra.asset`
   - All 9 `RegionDefinition` assets in `Assets/Data/Regions/` (`bangladesh`, `swiss_alps`, `grand_canyon`, `sahara`, `patagonia`, `japan_hakone`, `wadi_rum`, `outback`, `arctic`)
   - All 9 Addressables groups (`Region_Bangladesh` … `Region_Arctic`) configured with **LZ4** compression & **Pack Separately**
   - `Assets/Scenes/Bootstrap.unity` with all runtime systems wired
   - Android PlayerSettings: **IL2CPP**, **ARM64**, **API 26+**, **Vulkan + OpenGL ES 3**, Landscape-only
4. Add your regional tile prefabs to their Addressables group using key format:
   `regions/{regionId}/tiles/tile_{gridX}_{gridZ}` (e.g., `regions/bangladesh/tiles/tile_0_0`).
5. Open **`Window → Asset Management → Addressables → Groups`**, run **`Build → New Build → Default Build Script`**.
6. Open **`File → Build Profiles → Android`**, add `Assets/Scenes/Bootstrap.unity`, and click **Build** to produce your `.apk` or `.aab`.
