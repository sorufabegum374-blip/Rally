#if UNITY_EDITOR
using EarthHorizon.Core;
using EarthHorizon.Streaming;
using UnityEditor;
using UnityEditor.AddressableAssets;
using UnityEditor.AddressableAssets.Settings;
using UnityEditor.AddressableAssets.Settings.GroupSchemas;
using UnityEditor.Build;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace EarthHorizon.Editor
{
    /// <summary>
    /// One-click Unity 6 Editor initializer:
    /// 1. Generates Low, Medium, High, and Ultra URP pipeline assets for Android 30/60 FPS.
    /// 2. Configures Android IL2CPP / ARM64 / Vulkan + OpenGLES3 / Landscape PlayerSettings.
    /// 3. Initializes Addressables settings & creates all 9 regional streaming asset groups (LZ4).
    /// 4. Generates all 9 Earth Horizon RegionDefinition ScriptableObjects.
    /// 5. Creates and saves Assets/Scenes/Bootstrap.unity ready to run or build to APK/AAB.
    /// </summary>
    public static class EarthHorizonProjectInitializer
    {
        private const string UrpDir = "Assets/Settings/URP";
        private const string RegionsDir = "Assets/Data/Regions";
        private const string ScenePath = "Assets/Scenes/Bootstrap.unity";

        private struct RegionSeed
        {
            public string id;
            public string name;
            public string country;
            public string group;
            public RegionBiomeType biome;
            public double lat;
            public double lon;
            public float waterLevel;
            public bool hasWater;
            public string weather;
        }

        private static readonly RegionSeed[] RegionSeeds =
        {
            new RegionSeed { id = "bangladesh", name = "Bengal Delta & Highlands", country = "Bangladesh", group = "Region_Bangladesh", biome = RegionBiomeType.TropicalDelta, lat = 22.3569, lon = 91.7832, waterLevel = -0.4f, hasWater = true, weather = "clear" },
            new RegionSeed { id = "swiss_alps", name = "Swiss Alps & Dolomites", country = "Switzerland / Italy", group = "Region_SwissAlps", biome = RegionBiomeType.AlpineMountain, lat = 46.5422, lon = 7.9821, waterLevel = -1.5f, hasWater = true, weather = "clear" },
            new RegionSeed { id = "grand_canyon", name = "Grand Canyon & Monument Valley", country = "United States", group = "Region_GrandCanyon", biome = RegionBiomeType.RedRockCanyon, lat = 36.1069, lon = -112.1129, waterLevel = -18f, hasWater = false, weather = "clear" },
            new RegionSeed { id = "sahara", name = "Sahara Dunes & Oasis", country = "Morocco", group = "Region_Sahara", biome = RegionBiomeType.DesertDunes, lat = 31.0802, lon = -4.0134, waterLevel = -0.5f, hasWater = true, weather = "dust" },
            new RegionSeed { id = "patagonia", name = "Patagonia & Salar Flats", country = "Chile / Argentina", group = "Region_Patagonia", biome = RegionBiomeType.SubpolarGranite, lat = -50.9423, lon = -73.4068, waterLevel = -0.8f, hasWater = true, weather = "mist" },
            new RegionSeed { id = "japan_hakone", name = "Hakone Pass & Mount Fuji", country = "Japan", group = "Region_JapanHakone", biome = RegionBiomeType.VolcanicHighland, lat = 35.2324, lon = 139.1069, waterLevel = -0.6f, hasWater = true, weather = "clear" },
            new RegionSeed { id = "wadi_rum", name = "Wadi Rum Sandstone Valley", country = "Jordan", group = "Region_WadiRum", biome = RegionBiomeType.SandstoneValley, lat = 29.5765, lon = 35.4194, waterLevel = -20f, hasWater = false, weather = "clear" },
            new RegionSeed { id = "outback", name = "Australian Outback Highway", country = "Australia", group = "Region_Outback", biome = RegionBiomeType.OutbackPlains, lat = -25.3444, lon = 131.0369, waterLevel = -20f, hasWater = false, weather = "clear" },
            new RegionSeed { id = "arctic", name = "Arctic Fjord & Northern Lights", country = "Norway / Iceland", group = "Region_Arctic", biome = RegionBiomeType.ArcticFjord, lat = 69.6492, lon = 18.9553, waterLevel = -0.9f, hasWater = true, weather = "snow" },
        };

        [MenuItem("Earth Horizon/Initialize URP & Addressables")]
        public static void InitializeProject()
        {
            EnsureFolder(UrpDir);
            EnsureFolder(RegionsDir);
            EnsureFolder("Assets/Scenes");
            EnsureFolder("Assets/Prefabs/Tiles");

            ConfigureAndroidPlayerSettings();
            UniversalRenderPipelineAsset[] urpAssets = CreateUrpPresetAssets();
            RegionDefinition[] catalog = CreateRegionAssets();
            SetupAddressablesGroups();
            CreateBootstrapScene(urpAssets, catalog);

            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            Debug.Log("[EarthHorizon] Unity 6 URP, 4 Android presets (Low/Medium/High/Ultra), 9 Addressables regional groups, and Bootstrap.unity initialized.");
        }

        private static void ConfigureAndroidPlayerSettings()
        {
            PlayerSettings.companyName = "Earth Horizon Studio";
            PlayerSettings.productName = "Earth Horizon";
            PlayerSettings.defaultInterfaceOrientation = UIOrientation.LandscapeLeft;
            PlayerSettings.allowedAutorotateToPortrait = false;
            PlayerSettings.allowedAutorotateToPortraitUpsideDown = false;
            PlayerSettings.allowedAutorotateToLandscapeLeft = true;
            PlayerSettings.allowedAutorotateToLandscapeRight = true;

            PlayerSettings.SetScriptingBackend(NamedBuildTarget.Android, ScriptingImplementation.IL2CPP);
            PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARM64;
            PlayerSettings.Android.minSdkVersion = AndroidSdkVersions.AndroidApiLevel26;
            PlayerSettings.SetGraphicsAPIs(BuildTarget.Android, new[] { GraphicsDeviceType.Vulkan, GraphicsDeviceType.OpenGLES3 });
        }

        private static UniversalRenderPipelineAsset[] CreateUrpPresetAssets()
        {
            GraphicsPresetProfile[] profiles = GraphicsPresetProfile.CreateDefaultAndroidProfiles();
            var assets = new UniversalRenderPipelineAsset[profiles.Length];

            string rendererPath = $"{UrpDir}/EarthHorizon_UniversalRenderer.asset";
            var rendererData = AssetDatabase.LoadAssetAtPath<UniversalRendererData>(rendererPath);
            if (rendererData == null)
            {
                rendererData = ScriptableObject.CreateInstance<UniversalRendererData>();
                AssetDatabase.CreateAsset(rendererData, rendererPath);
            }

            for (int i = 0; i < profiles.Length; i++)
            {
                GraphicsPresetProfile p = profiles[i];
                string assetPath = $"{UrpDir}/URP_{p.tier}.asset";
                var urp = AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(assetPath);
                if (urp == null)
                {
                    urp = UniversalRenderPipelineAsset.Create(rendererData);
                    AssetDatabase.CreateAsset(urp, assetPath);
                }

                urp.renderScale = p.renderScale;
                urp.msaaSampleCount = p.msaaSampleCount;
                urp.shadowDistance = p.shadowDistance;
                urp.shadowCascadeCount = p.shadowCascadeCount;
                urp.mainLightShadowmapResolution = p.mainLightShadowResolution;
                urp.supportsHDR = p.enableHdr;
                urp.supportsCameraOpaqueTexture = p.enableOpaqueTexture;
                urp.supportsCameraDepthTexture = p.enableDepthTexture;
                urp.useSRPBatcher = true;

                EditorUtility.SetDirty(urp);
                assets[i] = urp;
            }

            // Default active pipeline to Medium (balanced Android 30/60 FPS)
            GraphicsSettings.defaultRenderPipeline = assets[1];
            QualitySettings.renderPipeline = assets[1];
            return assets;
        }

        private static RegionDefinition[] CreateRegionAssets()
        {
            var result = new RegionDefinition[RegionSeeds.Length];
            for (int i = 0; i < RegionSeeds.Length; i++)
            {
                RegionSeed seed = RegionSeeds[i];
                string path = $"{RegionsDir}/Region_{seed.id}.asset";
                var def = AssetDatabase.LoadAssetAtPath<RegionDefinition>(path);
                if (def == null)
                {
                    def = ScriptableObject.CreateInstance<RegionDefinition>();
                    AssetDatabase.CreateAsset(def, path);
                }

                def.regionId = seed.id;
                def.displayName = seed.name;
                def.country = seed.country;
                def.biomeType = seed.biome;
                def.anchorLatitude = seed.lat;
                def.anchorLongitude = seed.lon;
                def.waterLevelMeters = seed.waterLevel;
                def.hasWaterPlane = seed.hasWater;
                def.defaultWeather = seed.weather;
                def.addressableGroupName = seed.group;
                def.tileSizeMeters = 512f;
                def.unloadHysteresisTiles = 1;

                EditorUtility.SetDirty(def);
                result[i] = def;
            }
            return result;
        }

        private static void SetupAddressablesGroups()
        {
            AddressableAssetSettings settings = AddressableAssetSettingsDefaultObject.GetSettings(createIfMissing: true);
            if (settings == null)
            {
                Debug.LogWarning("[EarthHorizon] Could not initialize AddressableAssetSettings automatically.");
                return;
            }

            foreach (RegionSeed seed in RegionSeeds)
            {
                AddressableAssetGroup group = settings.FindGroup(seed.group);
                if (group == null)
                {
                    group = settings.CreateGroup(
                        seed.group,
                        setAsDefaultGroup: false,
                        readOnly: false,
                        postEvent: false,
                        schemasToCopy: null,
                        typeof(BundledAssetGroupSchema),
                        typeof(ContentUpdateGroupSchema)
                    );
                }

                var bundled = group.GetSchema<BundledAssetGroupSchema>();
                if (bundled != null)
                {
                    // LZ4 chunk-based compression yields fast random access & low stutter on Android flash storage
                    bundled.Compression = BundledAssetGroupSchema.BundleCompressionMode.LZ4;
                    bundled.BundleMode = BundledAssetGroupSchema.BundlePackingMode.PackSeparately;
                    bundled.IncludeAddressInCatalog = true;
                }
            }

            EditorUtility.SetDirty(settings);
        }

        private static void CreateBootstrapScene(UniversalRenderPipelineAsset[] urpAssets, RegionDefinition[] catalog)
        {
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);

            var camGo = new GameObject("Main Camera");
            camGo.tag = "MainCamera";
            var cam = camGo.AddComponent<Camera>();
            cam.farClipPlane = 1350f;
            cam.transform.position = new Vector3(0f, 3.2f, 8f);
            camGo.AddComponent<UniversalAdditionalCameraData>();

            var sunGo = new GameObject("Directional Sun Light");
            var sun = sunGo.AddComponent<Light>();
            sun.type = LightType.Directional;
            sun.intensity = 2.1f;
            sun.shadows = LightShadows.Soft;
            sunGo.transform.rotation = Quaternion.Euler(42f, -35f, 0f);

            var playerGo = new GameObject("PlayerVehicleAnchor");
            var tilesRoot = new GameObject("WorldTilesRoot");

            var sysGo = new GameObject("[EarthHorizon Systems]");
            var quality = sysGo.AddComponent<QualityPresetManager>();
            var fpsMonitor = sysGo.AddComponent<AdaptiveFpsMonitor>();
            var origin = sysGo.AddComponent<FloatingOriginController>();
            var streamer = sysGo.AddComponent<RegionalWorldStreamer>();
            sysGo.AddComponent<EarthHorizonBootstrap>();

            quality.EditorAssignPipelineAssets(urpAssets);
            streamer.EditorAssignRegionCatalog(catalog);

            // Wire serialized references via SerializedObject so Inspector shows exact links immediately
            var fpsSo = new SerializedObject(fpsMonitor);
            fpsSo.FindProperty("presetManager").objectReferenceValue = quality;
            fpsSo.ApplyModifiedPropertiesWithoutUndo();

            var originSo = new SerializedObject(origin);
            originSo.FindProperty("playerTransform").objectReferenceValue = playerGo.transform;
            var rootsProp = originSo.FindProperty("shiftedRoots");
            rootsProp.arraySize = 1;
            rootsProp.GetArrayElementAtIndex(0).objectReferenceValue = tilesRoot.transform;
            originSo.ApplyModifiedPropertiesWithoutUndo();

            var streamerSo = new SerializedObject(streamer);
            streamerSo.FindProperty("presetManager").objectReferenceValue = quality;
            streamerSo.FindProperty("floatingOrigin").objectReferenceValue = origin;
            streamerSo.FindProperty("playerTransform").objectReferenceValue = playerGo.transform;
            streamerSo.FindProperty("worldTilesRoot").objectReferenceValue = tilesRoot.transform;
            streamerSo.ApplyModifiedPropertiesWithoutUndo();

            EditorSceneManager.SaveScene(scene, ScenePath);
        }

        private static void EnsureFolder(string assetPath)
        {
            if (AssetDatabase.IsValidFolder(assetPath)) return;
            string[] parts = assetPath.Split('/');
            string current = parts[0];
            for (int i = 1; i < parts.Length; i++)
            {
                string next = $"{current}/{parts[i]}";
                if (!AssetDatabase.IsValidFolder(next))
                {
                    AssetDatabase.CreateFolder(current, parts[i]);
                }
                current = next;
            }
        }
    }
}
#endif
