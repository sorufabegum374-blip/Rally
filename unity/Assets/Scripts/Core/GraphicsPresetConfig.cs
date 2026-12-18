using System;
using UnityEngine;

namespace EarthHorizon.Core
{
    public enum GraphicsTier
    {
        Low = 0,
        Medium = 1,
        High = 2,
        Ultra = 3
    }

    public enum FrameRateTarget
    {
        Fps30 = 30,
        Fps60 = 60
    }

    [Serializable]
    public struct GraphicsPresetProfile
    {
        public GraphicsTier tier;
        public string displayName;
        public FrameRateTarget targetFps;
        [Range(0.55f, 1.0f)] public float renderScale;
        [Range(0.50f, 1.0f)] public float minDynamicRenderScale;
        public int msaaSampleCount;
        public int mainLightShadowResolution;
        public int shadowCascadeCount;
        public float shadowDistance;
        public float drawDistance;
        [Range(0.35f, 1.5f)] public float foliageDensityMultiplier;
        public int maxWeatherParticles;
        public int globalTextureMipmapLimit;
        public float lodBias;
        public int streamingTileRadius;
        public int maxConcurrentTileLoads;
        public int maxLoadedTiles;
        public bool enableHdr;
        public bool enablePostProcessing;
        public bool enableOpaqueTexture;
        public bool enableDepthTexture;

        public static GraphicsPresetProfile[] CreateDefaultAndroidProfiles()
        {
            return new[]
            {
                new GraphicsPresetProfile
                {
                    tier = GraphicsTier.Low,
                    displayName = "Low (Battery Saver · 30 FPS)",
                    targetFps = FrameRateTarget.Fps30,
                    renderScale = 0.72f,
                    minDynamicRenderScale = 0.58f,
                    msaaSampleCount = 1,
                    mainLightShadowResolution = 512,
                    shadowCascadeCount = 1,
                    shadowDistance = 55f,
                    drawDistance = 900f,
                    foliageDensityMultiplier = 0.50f,
                    maxWeatherParticles = 500,
                    globalTextureMipmapLimit = 1,
                    lodBias = 0.7f,
                    streamingTileRadius = 1,
                    maxConcurrentTileLoads = 1,
                    maxLoadedTiles = 9,
                    enableHdr = false,
                    enablePostProcessing = false,
                    enableOpaqueTexture = false,
                    enableDepthTexture = false
                },
                new GraphicsPresetProfile
                {
                    tier = GraphicsTier.Medium,
                    displayName = "Medium (Balanced · 30/60 FPS)",
                    targetFps = FrameRateTarget.Fps30,
                    renderScale = 0.85f,
                    minDynamicRenderScale = 0.68f,
                    msaaSampleCount = 2,
                    mainLightShadowResolution = 1024,
                    shadowCascadeCount = 2,
                    shadowDistance = 95f,
                    drawDistance = 1350f,
                    foliageDensityMultiplier = 0.78f,
                    maxWeatherParticles = 1000,
                    globalTextureMipmapLimit = 0,
                    lodBias = 1.0f,
                    streamingTileRadius = 1,
                    maxConcurrentTileLoads = 2,
                    maxLoadedTiles = 12,
                    enableHdr = false,
                    enablePostProcessing = true,
                    enableOpaqueTexture = false,
                    enableDepthTexture = true
                },
                new GraphicsPresetProfile
                {
                    tier = GraphicsTier.High,
                    displayName = "High (Performance · 60 FPS)",
                    targetFps = FrameRateTarget.Fps60,
                    renderScale = 0.95f,
                    minDynamicRenderScale = 0.76f,
                    msaaSampleCount = 2,
                    mainLightShadowResolution = 2048,
                    shadowCascadeCount = 2,
                    shadowDistance = 140f,
                    drawDistance = 1850f,
                    foliageDensityMultiplier = 1.0f,
                    maxWeatherParticles = 1600,
                    globalTextureMipmapLimit = 0,
                    lodBias = 1.35f,
                    streamingTileRadius = 2,
                    maxConcurrentTileLoads = 2,
                    maxLoadedTiles = 25,
                    enableHdr = true,
                    enablePostProcessing = true,
                    enableOpaqueTexture = true,
                    enableDepthTexture = true
                },
                new GraphicsPresetProfile
                {
                    tier = GraphicsTier.Ultra,
                    displayName = "Ultra (Flagship · 60 FPS)",
                    targetFps = FrameRateTarget.Fps60,
                    renderScale = 1.0f,
                    minDynamicRenderScale = 0.82f,
                    msaaSampleCount = 4,
                    mainLightShadowResolution = 2048,
                    shadowCascadeCount = 4,
                    shadowDistance = 210f,
                    drawDistance = 2500f,
                    foliageDensityMultiplier = 1.25f,
                    maxWeatherParticles = 2400,
                    globalTextureMipmapLimit = 0,
                    lodBias = 1.75f,
                    streamingTileRadius = 2,
                    maxConcurrentTileLoads = 3,
                    maxLoadedTiles = 29,
                    enableHdr = true,
                    enablePostProcessing = true,
                    enableOpaqueTexture = true,
                    enableDepthTexture = true
                }
            };
        }
    }
}
