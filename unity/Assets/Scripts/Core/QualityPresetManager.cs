using System;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace EarthHorizon.Core
{
    /// <summary>
    /// Manages runtime switching between Low, Medium, High, and Ultra URP pipeline assets
    /// and enforces Android 30/60 FPS pacing, LOD bias, texture limits, and camera clip distance.
    /// </summary>
    public sealed class QualityPresetManager : MonoBehaviour
    {
        private const string PrefTierKey = "eh_graphics_tier_v1";
        private const string PrefFpsKey = "eh_target_fps_v1";

        [Header("URP Pipeline Assets (Assign via Earth Horizon Editor Setup)")]
        [SerializeField] private UniversalRenderPipelineAsset[] pipelineAssets = new UniversalRenderPipelineAsset[4];

        [Header("Preset Profiles")]
        [SerializeField] private GraphicsPresetProfile[] profiles = GraphicsPresetProfile.CreateDefaultAndroidProfiles();

        [Header("Optional Scene Hooks")]
        [SerializeField] private Camera mainCamera;

        public GraphicsTier CurrentTier { get; private set; } = GraphicsTier.Medium;
        public FrameRateTarget CurrentTargetFps { get; private set; } = FrameRateTarget.Fps30;
        public GraphicsPresetProfile ActiveProfile => GetProfile(CurrentTier);

        public event Action<GraphicsPresetProfile, FrameRateTarget> OnPresetChanged;

        private void Awake()
        {
            if (mainCamera == null) mainCamera = Camera.main;

            // Load persisted preset or auto-detect device hardware capability on first launch
            if (PlayerPrefs.HasKey(PrefTierKey))
            {
                CurrentTier = (GraphicsTier)Mathf.Clamp(PlayerPrefs.GetInt(PrefTierKey), 0, 3);
            }
            else
            {
                CurrentTier = DetectRecommendedAndroidTier();
            }

            if (PlayerPrefs.HasKey(PrefFpsKey))
            {
                int fps = PlayerPrefs.GetInt(PrefFpsKey);
                CurrentTargetFps = fps >= 55 ? FrameRateTarget.Fps60 : FrameRateTarget.Fps30;
            }
            else
            {
                CurrentTargetFps = ActiveProfile.targetFps;
            }

            ApplyPreset(CurrentTier, CurrentTargetFps, persist: false);
        }

        public GraphicsPresetProfile GetProfile(GraphicsTier tier)
        {
            int idx = Mathf.Clamp((int)tier, 0, profiles.Length - 1);
            return profiles[idx];
        }

        public void SetTier(GraphicsTier tier)
        {
            GraphicsPresetProfile p = GetProfile(tier);
            ApplyPreset(tier, p.targetFps, persist: true);
        }

        public void SetTargetFps(FrameRateTarget fps)
        {
            ApplyPreset(CurrentTier, fps, persist: true);
        }

        public void ApplyDynamicRenderScale(float scale)
        {
            var urp = GraphicsSettings.currentRenderPipeline as UniversalRenderPipelineAsset;
            if (urp != null)
            {
                urp.renderScale = Mathf.Clamp(scale, 0.55f, 1.0f);
            }
        }

        public void ApplyPreset(GraphicsTier tier, FrameRateTarget targetFps, bool persist = true)
        {
            CurrentTier = tier;
            CurrentTargetFps = targetFps;
            GraphicsPresetProfile profile = GetProfile(tier);

            int idx = (int)tier;
            QualitySettings.SetQualityLevel(Mathf.Min(idx, QualitySettings.names.Length - 1), applyExpensiveChanges: true);

            if (pipelineAssets != null && idx < pipelineAssets.Length && pipelineAssets[idx] != null)
            {
                UniversalRenderPipelineAsset asset = pipelineAssets[idx];
                asset.renderScale = profile.renderScale;
                asset.msaaSampleCount = profile.msaaSampleCount;
                asset.shadowDistance = profile.shadowDistance;
                asset.shadowCascadeCount = profile.shadowCascadeCount;
                asset.supportsHDR = profile.enableHdr;
                asset.supportsCameraOpaqueTexture = profile.enableOpaqueTexture;
                asset.supportsCameraDepthTexture = profile.enableDepthTexture;

                GraphicsSettings.defaultRenderPipeline = asset;
                QualitySettings.renderPipeline = asset;
            }

            QualitySettings.globalTextureMipmapLimit = profile.globalTextureMipmapLimit;
            QualitySettings.lodBias = profile.lodBias;
            QualitySettings.vSyncCount = 0; // Required on Android so targetFrameRate is respected
            Application.targetFrameRate = (int)targetFps;
            Screen.sleepTimeout = SleepTimeout.NeverSleep;

            if (mainCamera != null)
            {
                mainCamera.farClipPlane = profile.drawDistance;
                var camData = mainCamera.GetUniversalAdditionalCameraData();
                if (camData != null)
                {
                    camData.renderPostProcessing = profile.enablePostProcessing;
                }
            }

            if (persist)
            {
                PlayerPrefs.SetInt(PrefTierKey, (int)tier);
                PlayerPrefs.SetInt(PrefFpsKey, (int)targetFps);
                PlayerPrefs.Save();
            }

            OnPresetChanged?.Invoke(profile, targetFps);
        }

        /// <summary>
        /// Selects a safe default Android preset based on system memory, GPU VRAM, and CPU cores.
        /// </summary>
        public static GraphicsTier DetectRecommendedAndroidTier()
        {
            int ramMb = SystemInfo.systemMemorySize;
            int vramMb = SystemInfo.graphicsMemorySize;
            int cores = SystemInfo.processorCount;

            if (ramMb <= 3500 || vramMb <= 1024 || cores <= 4)
                return GraphicsTier.Low;

            if (ramMb <= 5500 || vramMb <= 2048)
                return GraphicsTier.Medium;

            if (ramMb <= 9000)
                return GraphicsTier.High;

            return GraphicsTier.Ultra;
        }

#if UNITY_EDITOR
        public void EditorAssignPipelineAssets(UniversalRenderPipelineAsset[] assets)
        {
            pipelineAssets = assets;
        }
#endif
    }
}
