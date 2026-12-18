using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using EarthHorizon.Core;
using UnityEngine;
using UnityEngine.AddressableAssets;
using UnityEngine.ResourceManagement.AsyncOperations;

namespace EarthHorizon.Streaming
{
    /// <summary>
    /// Asynchronous Addressables-backed regional world tile streamer for Android open-world driving.
    /// Streams tiles inside loadRadius, retains a hysteresis ring before unloading, caps concurrent
    /// loads per frame budget, and supports seamless region switching with memory cleanup.
    /// </summary>
    public sealed class RegionalWorldStreamer : MonoBehaviour
    {
        private sealed class LoadedTileRecord
        {
            public WorldTileKey Key;
            public AsyncOperationHandle<GameObject> Handle;
            public GameObject Instance;
            public float LastTouchedTime;
        }

        [Header("Core References")]
        [SerializeField] private QualityPresetManager presetManager;
        [SerializeField] private FloatingOriginController floatingOrigin;
        [SerializeField] private Transform playerTransform;
        [SerializeField] private Transform worldTilesRoot;

        [Header("Region Catalog")]
        [SerializeField] private RegionDefinition[] regions;
        [SerializeField] private string initialRegionId = "bangladesh";

        [Header("Streaming Cadence")]
        [SerializeField] private float evaluationIntervalSeconds = 0.25f;

        public RegionDefinition ActiveRegion { get; private set; }
        public int LoadedTileCount => _loadedTiles.Count;
        public int InFlightLoadCount => _inFlightLoads.Count;

        public event Action<RegionDefinition> OnRegionTransitionStarted;
        public event Action<RegionDefinition> OnRegionTransitionCompleted;

        private readonly Dictionary<WorldTileKey, LoadedTileRecord> _loadedTiles = new();
        private readonly HashSet<WorldTileKey> _inFlightLoads = new();
        private readonly HashSet<WorldTileKey> _missingAddresses = new();
        private readonly List<WorldTileKey> _pendingQueue = new();
        private readonly List<WorldTileKey> _unloadScratch = new();

        private WorldTileKey _lastPlayerTile;
        private float _evalTimer;
        private bool _isSwitchingRegion;

        private void Awake()
        {
            if (worldTilesRoot == null)
            {
                var rootGo = new GameObject("WorldTilesRoot");
                worldTilesRoot = rootGo.transform;
            }
        }

        private async void Start()
        {
            await Addressables.InitializeAsync().Task;
            RegionDefinition startRegion = FindRegion(initialRegionId) ?? (regions != null && regions.Length > 0 ? regions[0] : null);
            if (startRegion != null)
            {
                await SwitchRegionAsync(startRegion.regionId);
            }
        }

        private void Update()
        {
            if (ActiveRegion == null || playerTransform == null || _isSwitchingRegion) return;

            _evalTimer -= Time.unscaledDeltaTime;
            if (_evalTimer <= 0f)
            {
                _evalTimer = evaluationIntervalSeconds;
                EvaluateStreamingRings();
            }

            ProcessLoadQueue();
        }

        public RegionDefinition FindRegion(string regionId)
        {
            if (regions == null) return null;
            for (int i = 0; i < regions.Length; i++)
            {
                if (regions[i] != null && string.Equals(regions[i].regionId, regionId, StringComparison.OrdinalIgnoreCase))
                    return regions[i];
            }
            return null;
        }

        public async Task SwitchRegionAsync(string regionId)
        {
            RegionDefinition next = FindRegion(regionId);
            if (next == null || _isSwitchingRegion) return;

            _isSwitchingRegion = true;
            OnRegionTransitionStarted?.Invoke(next);

            await UnloadAllTilesAsync();

            ActiveRegion = next;
            _missingAddresses.Clear();
            _pendingQueue.Clear();
            _lastPlayerTile = new WorldTileKey(next.regionId, int.MinValue, int.MinValue);

            if (floatingOrigin != null)
            {
                floatingOrigin.ResetOrigin();
            }

            EvaluateStreamingRings();
            ProcessLoadQueue();

            // Wait briefly for the center tile to mount so players spawn on solid ground
            WorldTileKey centerKey = ComputePlayerTile();
            int safetyTicks = 0;
            while (_inFlightLoads.Contains(centerKey) && safetyTicks < 180)
            {
                await Task.Yield();
                safetyTicks++;
            }

            _isSwitchingRegion = false;
            OnRegionTransitionCompleted?.Invoke(next);
        }

        private WorldTileKey ComputePlayerTile()
        {
            Vector3 absPos = floatingOrigin != null
                ? floatingOrigin.ToAbsolutePosition(playerTransform.position)
                : playerTransform.position;

            float size = Mathf.Max(64f, ActiveRegion.tileSizeMeters);
            int gx = Mathf.FloorToInt((absPos.x + size * 0.5f) / size);
            int gz = Mathf.FloorToInt((absPos.z + size * 0.5f) / size);
            return new WorldTileKey(ActiveRegion.regionId, gx, gz);
        }

        private void EvaluateStreamingRings()
        {
            GraphicsPresetProfile profile = presetManager != null
                ? presetManager.ActiveProfile
                : GraphicsPresetProfile.CreateDefaultAndroidProfiles()[1];

            WorldTileKey center = ComputePlayerTile();
            _lastPlayerTile = center;

            int loadRadius = Mathf.Max(1, profile.streamingTileRadius);
            int unloadRadius = loadRadius + Mathf.Max(1, ActiveRegion.unloadHysteresisTiles);
            float now = Time.unscaledTime;

            // 1. Mark desired tiles inside the load radius
            _pendingQueue.Clear();
            for (int dx = -loadRadius; dx <= loadRadius; dx++)
            {
                for (int dz = -loadRadius; dz <= loadRadius; dz++)
                {
                    int tx = center.GridX + dx;
                    int tz = center.GridZ + dz;
                    if (!ActiveRegion.IsWithinBounds(tx, tz)) continue;

                    var key = new WorldTileKey(ActiveRegion.regionId, tx, tz);
                    if (_loadedTiles.TryGetValue(key, out LoadedTileRecord existing))
                    {
                        existing.LastTouchedTime = now;
                        continue;
                    }
                    if (_inFlightLoads.Contains(key) || _missingAddresses.Contains(key)) continue;

                    _pendingQueue.Add(key);
                }
            }

            // Sort nearest-first so road ahead loads before peripheral tiles
            _pendingQueue.Sort((a, b) => a.ChebyshevDistanceTo(center).CompareTo(b.ChebyshevDistanceTo(center)));

            // 2. Unload tiles outside the hysteresis ring
            _unloadScratch.Clear();
            foreach (var kvp in _loadedTiles)
            {
                if (kvp.Key.ChebyshevDistanceTo(center) > unloadRadius)
                {
                    _unloadScratch.Add(kvp.Key);
                }
            }

            for (int i = 0; i < _unloadScratch.Count; i++)
            {
                UnloadTile(_unloadScratch[i]);
            }

            // 3. Enforce strict Android memory budget via LRU eviction
            while (_loadedTiles.Count > profile.maxLoadedTiles)
            {
                WorldTileKey oldestKey = default;
                float oldestTime = float.MaxValue;
                bool found = false;

                foreach (var kvp in _loadedTiles)
                {
                    if (kvp.Key.Equals(center)) continue;
                    if (kvp.Value.LastTouchedTime < oldestTime)
                    {
                        oldestTime = kvp.Value.LastTouchedTime;
                        oldestKey = kvp.Key;
                        found = true;
                    }
                }

                if (!found) break;
                UnloadTile(oldestKey);
            }
        }

        private void ProcessLoadQueue()
        {
            GraphicsPresetProfile profile = presetManager != null
                ? presetManager.ActiveProfile
                : GraphicsPresetProfile.CreateDefaultAndroidProfiles()[1];

            int maxConcurrent = Mathf.Max(1, profile.maxConcurrentTileLoads);
            while (_inFlightLoads.Count < maxConcurrent && _pendingQueue.Count > 0)
            {
                WorldTileKey key = _pendingQueue[0];
                _pendingQueue.RemoveAt(0);
                if (_loadedTiles.ContainsKey(key) || _inFlightLoads.Contains(key) || _missingAddresses.Contains(key))
                    continue;

                _ = LoadTileAsync(key, ActiveRegion);
            }
        }

        private async Task LoadTileAsync(WorldTileKey key, RegionDefinition region)
        {
            _inFlightLoads.Add(key);
            string address = region.GetTileAddress(key.GridX, key.GridZ);

            try
            {
                // Verify key exists in Addressables catalog before instantiating
                var locHandle = Addressables.LoadResourceLocationsAsync(address, typeof(GameObject));
                await locHandle.Task;
                bool exists = locHandle.Status == AsyncOperationStatus.Succeeded && locHandle.Result != null && locHandle.Result.Count > 0;
                Addressables.Release(locHandle);

                if (!exists)
                {
                    _missingAddresses.Add(key);
                    return;
                }

                Vector3 absPos = new Vector3(key.GridX * region.tileSizeMeters, 0f, key.GridZ * region.tileSizeMeters);
                Vector3 localPos = floatingOrigin != null ? floatingOrigin.ToLocalPosition(absPos) : absPos;

                AsyncOperationHandle<GameObject> handle = Addressables.InstantiateAsync(address, localPos, Quaternion.identity, worldTilesRoot);
                GameObject instance = await handle.Task;

                // Region may have switched while loading — clean up cleanly if stale
                if (this == null || ActiveRegion == null || !string.Equals(region.regionId, ActiveRegion.regionId, StringComparison.Ordinal))
                {
                    if (handle.IsValid()) Addressables.ReleaseInstance(handle);
                    return;
                }

                if (handle.Status == AsyncOperationStatus.Succeeded && instance != null)
                {
                    instance.name = $"Tile_{key.RegionId}_{key.GridX}_{key.GridZ}";
                    _loadedTiles[key] = new LoadedTileRecord
                    {
                        Key = key,
                        Handle = handle,
                        Instance = instance,
                        LastTouchedTime = Time.unscaledTime
                    };
                }
                else
                {
                    if (handle.IsValid()) Addressables.ReleaseInstance(handle);
                    _missingAddresses.Add(key);
                }
            }
            catch (Exception ex)
            {
                Debug.LogWarning($"[EarthHorizon] Addressable tile load skipped for '{address}': {ex.Message}");
                _missingAddresses.Add(key);
            }
            finally
            {
                _inFlightLoads.Remove(key);
            }
        }

        private void UnloadTile(WorldTileKey key)
        {
            if (!_loadedTiles.TryGetValue(key, out LoadedTileRecord rec)) return;
            _loadedTiles.Remove(key);

            if (rec.Handle.IsValid())
            {
                Addressables.ReleaseInstance(rec.Handle);
            }
            else if (rec.Instance != null)
            {
                Destroy(rec.Instance);
            }
        }

        public async Task UnloadAllTilesAsync()
        {
            _unloadScratch.Clear();
            foreach (var k in _loadedTiles.Keys) _unloadScratch.Add(k);
            for (int i = 0; i < _unloadScratch.Count; i++) UnloadTile(_unloadScratch[i]);
            _loadedTiles.Clear();

            var op = Resources.UnloadUnusedAssets();
            while (!op.isDone) await Task.Yield();
        }

        private void OnDestroy()
        {
            foreach (var rec in _loadedTiles.Values)
            {
                if (rec.Handle.IsValid()) Addressables.ReleaseInstance(rec.Handle);
            }
            _loadedTiles.Clear();
        }

#if UNITY_EDITOR
        public void EditorAssignRegionCatalog(RegionDefinition[] catalog)
        {
            regions = catalog;
        }
#endif
    }
}
