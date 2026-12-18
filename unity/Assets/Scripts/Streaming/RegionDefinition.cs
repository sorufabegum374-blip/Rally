using System;
using UnityEngine;

namespace EarthHorizon.Streaming
{
    public enum RegionBiomeType
    {
        TropicalDelta,
        AlpineMountain,
        RedRockCanyon,
        DesertDunes,
        SubpolarGranite,
        VolcanicHighland,
        SandstoneValley,
        OutbackPlains,
        ArcticFjord
    }

    [Serializable]
    public struct RegionLandmarkMeta
    {
        public string landmarkId;
        public string displayName;
        public Vector3 localPosition;
    }

    [CreateAssetMenu(fileName = "Region_New", menuName = "Earth Horizon/Region Definition")]
    public sealed class RegionDefinition : ScriptableObject
    {
        [Header("Identity")]
        public string regionId = "bangladesh";
        public string displayName = "Bengal Delta & Highlands";
        public string country = "Bangladesh";
        public RegionBiomeType biomeType = RegionBiomeType.TropicalDelta;

        [Header("Real-World GPS Anchor")]
        public double anchorLatitude = 22.3569;
        public double anchorLongitude = 91.7832;

        [Header("World Tile Grid & Streaming")]
        [Tooltip("Width and depth of each Addressable terrain/prop tile in meters.")]
        public float tileSizeMeters = 512f;
        public int minTileX = -4;
        public int maxTileX = 4;
        public int minTileZ = -4;
        public int maxTileZ = 4;
        [Tooltip("Extra ring beyond load radius before a tile is evicted (prevents border thrashing).")]
        public int unloadHysteresisTiles = 1;

        [Header("Addressables Keys")]
        [Tooltip("Format string receiving {0}=regionId, {1}=gridX, {2}=gridZ.")]
        public string tileAddressFormat = "regions/{0}/tiles/tile_{1}_{2}";
        public string addressableGroupName = "Region_Bangladesh";

        [Header("Environment Defaults")]
        public float waterLevelMeters = -0.4f;
        public bool hasWaterPlane = true;
        public float defaultTimeOfDay = 15.8f;
        public string defaultWeather = "clear";

        [Header("Landmarks")]
        public RegionLandmarkMeta[] landmarks;

        public string GetTileAddress(int gridX, int gridZ)
        {
            return string.Format(tileAddressFormat, regionId, gridX, gridZ);
        }

        public bool IsWithinBounds(int gridX, int gridZ)
        {
            return gridX >= minTileX && gridX <= maxTileX && gridZ >= minTileZ && gridZ <= maxTileZ;
        }
    }
}
