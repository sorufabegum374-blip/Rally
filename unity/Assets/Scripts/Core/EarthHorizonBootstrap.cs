using EarthHorizon.Streaming;
using UnityEngine;

namespace EarthHorizon.Core
{
    /// <summary>
    /// Root scene bootstrap coordinating graphics presets, adaptive FPS pacing,
    /// floating-origin precision, and Addressables regional world streaming.
    /// </summary>
    public sealed class EarthHorizonBootstrap : MonoBehaviour
    {
        [SerializeField] private QualityPresetManager qualityManager;
        [SerializeField] private AdaptiveFpsMonitor fpsMonitor;
        [SerializeField] private RegionalWorldStreamer worldStreamer;
        [SerializeField] private FloatingOriginController floatingOrigin;

        public QualityPresetManager QualityManager => qualityManager;
        public AdaptiveFpsMonitor FpsMonitor => fpsMonitor;
        public RegionalWorldStreamer WorldStreamer => worldStreamer;
        public FloatingOriginController FloatingOrigin => floatingOrigin;

        private void Awake()
        {
            DontDestroyOnLoad(gameObject);
            if (qualityManager == null) qualityManager = GetComponent<QualityPresetManager>();
            if (fpsMonitor == null) fpsMonitor = GetComponent<AdaptiveFpsMonitor>();
            if (worldStreamer == null) worldStreamer = GetComponent<RegionalWorldStreamer>();
            if (floatingOrigin == null) floatingOrigin = GetComponent<FloatingOriginController>();
        }

        public async void FastTravelToRegion(string regionId)
        {
            if (worldStreamer != null)
            {
                await worldStreamer.SwitchRegionAsync(regionId);
            }
        }
    }
}
